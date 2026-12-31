// Engine logos.
//
// A logo is either chosen by hand in the engine's settings (Coliseum keeps its own copy, so the
// logo survives the original file moving), found by name in the engine-logos folder of the user
// data ("Patricia 5.1.png", or "Patricia.png" for every version), or found next to the engine: many
// engines ship one, Arena style, as "logo.jpg" or "<engine name>.bmp" beside the executable. The
// page gets them as data URLs, scaled down to what the interface shows.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let nativeImage = null;
try {
    ({ nativeImage } = require('electron'));
} catch (e) {
    nativeImage = null; // outside Electron (tests): images are passed through as they are
}

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.bmp', '.gif', '.webp', '.svg'];
const MIME = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.bmp': 'image/bmp',
    '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
};
const MAX_FILE = 5 * 1024 * 1024; // a logo bigger than this is not a logo
const MAX_HEIGHT = 128; // the interface never shows a logo taller than this (2x for sharp screens)
const MAX_WIDTH = 384;

// copies of logos chosen by hand are named "<hash>-<time>.<image>": not logos by name
const OWN_COPY = /^[0-9a-f]{16}-[0-9a-z]+\.[a-z]+$/;
const stemOf = (f) => String(f).split(/[\\/]/).pop().replace(/\.(exe|bat|cmd|sh|jar)$/i, '');
// "Patricia 5.1", "patricia_5.1" and "Patricia-5.1" are the same name
const plain = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
// without a version: "Stockfish 19" -> "Stockfish"
const family = (s) => String(s || '').replace(/[\s_-]*\bv?\d.*$/i, '').replace(/_v?\d.*$/i, '');

class EngineLogos {
    constructor() {
        this.store = null;
        this.dir = null;
        this.cache = new Map(); // file -> { mtime, url }
        this.namesOf = () => []; // path -> names the engine is known by
    }

    init(store, userDataDir, namesOf) {
        this.store = store;
        this.dir = path.join(userDataDir, 'engine-logos');
        if (namesOf) this.namesOf = namesOf;
    }

    /** The folder for logos by name (made when it isn't there yet). */
    folder() {
        fs.mkdirSync(this.dir, { recursive: true });
        return this.dir;
    }

    /** The logos in the folder that go by a name: Map(plain name -> file). */
    byName() {
        const out = new Map();
        try {
            for (const f of fs.readdirSync(this.dir).sort()) {
                const ext = path.extname(f).toLowerCase();
                if (!IMAGE_EXTS.includes(ext) || OWN_COPY.test(f)) continue;
                const k = plain(f.slice(0, f.length - ext.length));
                if (k && !out.has(k)) out.set(k, path.join(this.dir, f));
            }
        } catch (e) { /* no folder yet */ }
        return out;
    }

    /** The logo in the folder for this engine: by its full name first, then without the version. */
    findNamed(enginePath, index = this.byName()) {
        if (!index.size) return null;
        const names = [...this.namesOf(enginePath), stemOf(enginePath)].filter(Boolean);
        for (const n of [...names, ...names.map(family)]) {
            const f = plain(n) && index.get(plain(n));
            if (f) return f;
        }
        return null;
    }

    /**
     * A logo someone put next to an engine that comes with Coliseum is copied to the folder,
     * because an update replaces the engine's own folder. It gets the name without the version, so it
     * fits the next one too.
     */
    keep(enginePath) {
        try {
            if ((this.settings()[enginePath] || {}).file) return false;
            const beside = this.findBeside(enginePath);
            if (!beside || this.findNamed(enginePath)) return false;
            fs.copyFileSync(beside, path.join(this.folder(), (family(stemOf(enginePath)) || stemOf(enginePath)) + path.extname(beside).toLowerCase()));
            return true;
        } catch (e) {
            return false;
        }
    }

    settings() {
        return (this.store && this.store.get('engineLogos')) || {};
    }

    saveSettings(s) {
        if (this.store) this.store.set('engineLogos', s);
    }

    /** An image file as a data URL, scaled down if it is large (null if it can't be read). */
    toDataUrl(file) {
        try {
            const st = fs.statSync(file);
            if (!st.isFile() || st.size > MAX_FILE) return null;
            const hit = this.cache.get(file);
            if (hit && hit.mtime === st.mtimeMs) return hit.url;
            const ext = path.extname(file).toLowerCase();
            let url = null;
            // PNG, JPEG (and BMP on Windows) go through Electron's image decoder, which can scale them
            if (nativeImage && ['.png', '.jpg', '.jpeg', '.bmp'].includes(ext)) {
                let img = nativeImage.createFromPath(file);
                if (!img.isEmpty()) {
                    const { width, height } = img.getSize();
                    const k = Math.min(1, MAX_HEIGHT / height, MAX_WIDTH / width);
                    if (k < 1) img = img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'best' });
                    url = img.toDataURL();
                }
            }
            if (!url) {
                const mime = MIME[ext];
                if (!mime) return null;
                url = `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
            }
            this.cache.set(file, { mtime: st.mtimeMs, url });
            return url;
        } catch (e) {
            return null;
        }
    }

    /**
     * A logo shipped beside the engine: "<engine file name>.<image>" or "logo.<image>". A
     * "logo.*" only counts when the engine is the only program in its folder, so engines that
     * share a folder don't all get the same picture.
     */
    findBeside(enginePath) {
        try {
            const dir = path.dirname(enginePath);
            const base = path.basename(enginePath).replace(/\.(exe|bat|cmd|sh|jar)$/i, '').toLowerCase();
            const names = fs.readdirSync(dir);
            const images = names.filter((n) => IMAGE_EXTS.includes(path.extname(n).toLowerCase()));
            const stem = (n) => n.slice(0, n.length - path.extname(n).length).toLowerCase();
            const own = images.find((n) => stem(n) === base);
            if (own) return path.join(dir, own);
            const logo = images.find((n) => stem(n) === 'logo');
            if (logo) {
                const programs = names.filter((n) => /\.exe$/i.test(n));
                if (programs.length <= 1) return path.join(dir, logo);
            }
        } catch (e) {
            // folder gone or unreadable: no logo
        }
        return null;
    }

    /** What the engine's settings window shows: { url, source: 'manual'|'folder'|'auto'|null, autoAvailable } */
    info(enginePath, index) {
        const s = this.settings()[enginePath];
        const named = this.dir ? this.findNamed(enginePath, index) : null;
        const beside = this.findBeside(enginePath);
        const autoAvailable = !!(named || beside);
        if (s && s.file && this.dir) {
            const url = this.toDataUrl(path.join(this.dir, s.file));
            if (url) return { url, source: 'manual', autoAvailable };
        }
        if (named && !(s && s.hidden)) {
            const url = this.toDataUrl(named);
            if (url) return { url, source: 'folder', autoAvailable };
        }
        if (beside && !(s && s.hidden)) {
            const url = this.toDataUrl(beside);
            if (url) return { url, source: 'auto', autoAvailable: true };
        }
        return { url: null, source: null, autoAvailable };
    }

    /** { path: url } for the engines asked about (engines without a logo are left out). */
    getMany(paths) {
        const out = {};
        const index = this.dir ? this.byName() : undefined;
        (Array.isArray(paths) ? paths : []).forEach((p) => {
            if (typeof p !== 'string' || !p) return;
            const i = this.info(p, index);
            if (i.url) out[p] = i.url;
        });
        return out;
    }

    /** Use an image the user picked: Coliseum keeps a copy of it. */
    setFromFile(enginePath, file) {
        const ext = path.extname(file || '').toLowerCase();
        if (!IMAGE_EXTS.includes(ext)) throw new Error('Choose a PNG, JPG, BMP, GIF, WebP or SVG image.');
        const st = fs.statSync(file);
        if (st.size > MAX_FILE) throw new Error('That image is too big for a logo (5 MB at most).');
        fs.mkdirSync(this.dir, { recursive: true });
        const id = crypto.createHash('sha1').update(enginePath).digest('hex').slice(0, 16);
        const name = `${id}-${Date.now().toString(36)}${ext}`;
        fs.copyFileSync(file, path.join(this.dir, name));
        if (!this.toDataUrl(path.join(this.dir, name))) {
            try { fs.unlinkSync(path.join(this.dir, name)); } catch (e) { /* ignore */ }
            throw new Error('That image could not be read.');
        }
        const s = this.settings();
        this.removeCopy(s[enginePath]);
        s[enginePath] = { file: name };
        this.saveSettings(s);
        return this.info(enginePath);
    }

    /** No logo for this engine (also hides one found beside it). */
    remove(enginePath) {
        const s = this.settings();
        this.removeCopy(s[enginePath]);
        s[enginePath] = { hidden: true };
        this.saveSettings(s);
        return this.info(enginePath);
    }

    /** Back to the logo found by name or beside the engine. */
    useBeside(enginePath) {
        const s = this.settings();
        this.removeCopy(s[enginePath]);
        delete s[enginePath];
        this.saveSettings(s);
        return this.info(enginePath);
    }

    removeCopy(entry) {
        if (entry && entry.file && this.dir) {
            try { fs.unlinkSync(path.join(this.dir, entry.file)); } catch (e) { /* already gone */ }
        }
    }

    /** A linked engine moved to a new file: its logo goes with it. */
    renameEngine(oldPath, newPath) {
        const s = this.settings();
        if (s[oldPath] && !s[newPath]) {
            s[newPath] = s[oldPath];
            delete s[oldPath];
            this.saveSettings(s);
        }
    }
}

module.exports = { EngineLogos, IMAGE_EXTS };

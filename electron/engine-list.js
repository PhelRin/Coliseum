// What the user decided about the engines in the list: a name of their own for an engine, and
// engines that are not to be shown. Also knows which engines came with Coliseum, and keeps the
// ones people add out of the program folder, which an update on Windows replaces as a whole.

const fs = require('fs');
const path = require('path');

const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const fold = (p) => (process.platform === 'win32' ? String(p).toLowerCase() : String(p));

class EngineList {
    constructor() {
        this.store = null;
    }

    init(store) {
        this.store = store;
    }

    names() {
        return (this.store && this.store.get('engineAliases')) || {};
    }

    hidden() {
        return (this.store && this.store.get('hiddenEngines')) || [];
    }

    /** The name the user gave this engine, or null. */
    aliasOf(p) {
        return this.names()[p] || null;
    }

    /** An empty name goes back to the one the engine gives itself. */
    setAlias(p, name) {
        if (!this.store || !p) return null;
        const all = { ...this.names() };
        const n = tidy(name);
        if (n) all[p] = n;
        else delete all[p];
        this.store.set('engineAliases', all);
        return n || null;
    }

    isHidden(p) {
        return this.hidden().includes(p);
    }

    setHidden(p, on) {
        if (!this.store || !p) return false;
        const rest = this.hidden().filter((x) => x !== p);
        this.store.set('hiddenEngines', on ? [...rest, p] : rest);
        return !!on;
    }

    /** The engine file moved: what was decided about it goes with it. */
    renameEngine(oldPath, newPath) {
        if (!this.store || oldPath === newPath) return;
        const all = this.names();
        if (all[oldPath] && !all[newPath]) this.setAlias(newPath, all[oldPath]);
        if (all[oldPath]) this.setAlias(oldPath, '');
        if (this.isHidden(oldPath)) {
            this.setHidden(oldPath, false);
            this.setHidden(newPath, true);
        }
    }
}

/** The files that came with this version (written when it was packaged), or null from source. */
function readManifest(resourcesPath) {
    try {
        const m = JSON.parse(fs.readFileSync(path.join(resourcesPath, 'bundled-files.json'), 'utf8'));
        return { engines: new Set((m.engines || []).map(fold)), books: new Set((m.books || []).map(fold)) };
    } catch (e) {
        return null;
    }
}

/** Is this one of the files that came with Coliseum? `dirs` are the folders they can be in. */
function isBundled(file, dirs, names) {
    if (!names) return false;
    return dirs.some((d) => {
        const rel = path.relative(d, file);
        return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && names.has(fold(rel.split(path.sep).join('/')));
    });
}

/**
 * Windows: engines and books someone put in the program folder would be deleted by the next
 * update, so they are moved to the user's own folder. Only whole folders and loose files that
 * did not come with Coliseum are moved. Returns [[old path, new path], ...] for what was moved.
 */
function moveStrays(from, to, names, isProgram) {
    const moved = [];
    if (!names || !names.size || !from || !to || path.resolve(from) === path.resolve(to)) return moved;
    let entries = [];
    try {
        entries = fs.readdirSync(from, { withFileTypes: true });
    } catch (e) {
        return moved;
    }
    const known = new Set([...names].map((n) => n.split('/')[0]));
    const strays = entries.filter((e) => !known.has(fold(e.name)));
    // loose files that belong to no engine (a log, say) are left alone
    const loose = strays.some((e) => e.isFile() && isProgram(path.join(from, e.name)));
    for (const e of strays) {
        if (!e.isDirectory() && !(e.isFile() && loose)) continue;
        const a = path.join(from, e.name);
        const b = path.join(to, e.name);
        if (fs.existsSync(b)) continue;
        try {
            fs.mkdirSync(to, { recursive: true });
            fs.renameSync(a, b);
            moved.push([a, b]);
        } catch (err) {
            console.error('[Engines] Could not move', a, err.message); // in use: next start
        }
    }
    return moved;
}

module.exports = { EngineList, readManifest, isBundled, moveStrays };

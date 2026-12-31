// What each engine calls itself ("id name AggroChess 5.2"; myname="..." for WinBoard engines).
//
// Finding out means starting the engine once, so the answer is remembered per engine file until
// the file changes (an update puts a new build in the same place). An engine that gives no name
// is remembered as such and shown under its file name.

const fs = require('fs');
const path = require('path');

let file = null;
let cache = {}; // enginePath -> { sig, name }
const failed = new Map(); // enginePath -> sig that could not be asked (not tried again until restart)

function init(userDataPath) {
    file = path.join(userDataPath, 'engine_names.json');
    failed.clear();
    try {
        cache = (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'))) || {};
    } catch (e) {
        cache = {};
    }
}

function save() {
    if (!file) return;
    try {
        fs.writeFileSync(file, JSON.stringify(cache, null, 2));
    } catch (e) { /* only a cache */ }
}

function signature(p) {
    try {
        const st = fs.statSync(p);
        return `${Math.round(st.mtimeMs)}-${st.size}`;
    } catch (e) {
        return null;
    }
}

const tidy = (name) => String(name || '').replace(/\s+/g, ' ').trim();

/** The name of the build that is there now, or null when it isn't known (or the engine has none). */
function nameOf(enginePath) {
    const hit = cache[enginePath];
    return hit && hit.name && hit.sig === signature(enginePath) ? hit.name : null;
}

/** Does this engine still have to be asked? */
function unknown(enginePath) {
    const sig = signature(enginePath);
    if (!sig || failed.get(enginePath) === sig) return false;
    return !cache[enginePath] || cache[enginePath].sig !== sig;
}

/**
 * Asks the engine for its name. Returns { name, previous }, where previous is the name of the
 * build that was there before (null if it wasn't known), or null if the engine gave no answer.
 */
async function ask(enginePath, configManager) {
    const sig = signature(enginePath);
    if (!sig) return null;
    try {
        const info = await configManager.fetchEngineOptions(enginePath);
        const name = info.protocol === 'xboard' && info.engineName === 'Options' ? '' : tidy(info.engineName);
        const previous = (cache[enginePath] && cache[enginePath].name) || null;
        cache[enginePath] = { sig, name };
        save();
        return { name: name || null, previous };
    } catch (e) {
        failed.set(enginePath, sig);
        return null;
    }
}

const stem = (p) => String(p).split(/[\\/]/).pop().replace(/\.exe$/i, '');

const folder = (p) => String(p).split(/[\\/]/).slice(-2, -1)[0] || '';

/**
 * Gives every engine in the list the name it is shown under: the user's own name for it, or what
 * it calls itself. Engines that would show the same name are told apart: the one that came with
 * Coliseum says so, and the others show their file name, or their folder if that is the same too.
 */
function label(list, aliasOf = () => null) {
    const out = list.map((e) => {
        const alias = aliasOf(e.path);
        return { ...e, alias: alias || undefined, name: alias || nameOf(e.path) || String(e.name).replace(/\.exe$/i, '') };
    });
    const groups = new Map();
    out.forEach((e) => {
        const k = e.name.toLowerCase();
        groups.set(k, [...(groups.get(k) || []), e]);
    });
    for (const same of groups.values()) {
        if (same.length < 2) continue;
        const bundled = same.filter((e) => e.builtin);
        const own = same.filter((e) => !e.builtin);
        const apart = (es, of) => new Set(es.map((e) => of(e.path).toLowerCase())).size === es.length;
        // several with the same name: by file name, by folder, or by both
        const tell = (es) => (apart(es, stem) ? stem : apart(es, folder) ? folder : (p) => `${folder(p)}/${stem(p)}`);
        if (bundled.length > 1) { const t = tell(bundled); bundled.forEach((e) => (e.name = `${e.name} (${t(e.path)})`)); }
        else if (bundled.length === 1) bundled[0].name = `${bundled[0].name} (built-in)`;
        if (own.length > 1) { const t = tell(own); own.forEach((e) => (e.name = `${e.name} (${t(e.path)})`)); }
    }
    return out;
}

module.exports = { init, nameOf, unknown, ask, label, tidy, stem };

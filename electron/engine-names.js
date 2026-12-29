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

/**
 * Gives every engine in the list the name it is shown under. Two engines with the same name (two
 * builds of one version, say) also show their file name, so they can be told apart.
 */
function label(list) {
    const out = list.map((e) => ({ ...e, name: nameOf(e.path) || String(e.name).replace(/\.exe$/i, '') }));
    const count = {};
    out.forEach((e) => (count[e.name.toLowerCase()] = (count[e.name.toLowerCase()] || 0) + 1));
    out.forEach((e) => {
        if (count[e.name.toLowerCase()] > 1 && stem(e.path) !== e.name) e.name = `${e.name} (${stem(e.path)})`;
    });
    return out;
}

module.exports = { init, nameOf, unknown, ask, label, tidy, stem };

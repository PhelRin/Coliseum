// Which variants each engine can play (Chess960, Crazyhouse, Atomic, ...).
//
// A UCI engine says so in its option list ("UCI_Chess960", and the choices of "UCI_Variant"); a
// WinBoard engine in feature variants="...". Finding out means starting the engine once, so the
// answer is remembered per engine file until the file changes (a new build).

const fs = require('fs');
const path = require('path');
const { uciVariantSupport, xboardVariantSupport, VARIANTS } = require('./rules.cjs');

let file = null;
let cache = {}; // enginePath -> { sig, variants: ['chess', 'chess960', ...] }
const inFlight = new Map();

function init(userDataPath) {
    file = path.join(userDataPath, 'engine_variants.json');
    try {
        if (fs.existsSync(file)) cache = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch (e) {
        cache = {};
    }
}

function save() {
    if (!file) return;
    try {
        fs.writeFileSync(file, JSON.stringify(cache));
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

const ORDER = VARIANTS.map((v) => v.id);

function fromOptions(info) {
    const support = info.protocol === 'xboard' ? xboardVariantSupport(info.variants) : uciVariantSupport((info.available || []).map((o) => ({ name: o.name, vars: o.options || [] })));
    return ORDER.filter((id) => support[id]);
}

// The variants this engine plays, e.g. ['chess', 'chess960', 'atomic']. An engine that can't be
// asked right now (it won't start) is taken to play standard chess only, and isn't remembered.
async function variantsOf(enginePath, configManager) {
    const sig = signature(enginePath);
    const hit = cache[enginePath];
    if (hit && sig && hit.sig === sig) return hit.variants;
    if (!inFlight.has(enginePath)) {
        inFlight.set(enginePath, (async () => {
            try {
                const variants = fromOptions(await configManager.fetchEngineOptions(enginePath));
                if (sig) {
                    cache[enginePath] = { sig, variants };
                    save();
                }
                return variants;
            } catch (e) {
                return ['chess'];
            } finally {
                inFlight.delete(enginePath);
            }
        })());
    }
    return inFlight.get(enginePath);
}

// { path: [variant ids] } for several engines, asked one after another (starting many engines
// at once is hard on slow machines)
async function variantsOfAll(paths, configManager) {
    const out = {};
    for (const p of paths || []) out[p] = await variantsOf(p, configManager);
    return out;
}

function forget(enginePath) {
    delete cache[enginePath];
    save();
}

module.exports = { init, variantsOf, variantsOfAll, forget };

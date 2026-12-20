// Built-in openings for the variants, the counterpart of openings.js for standard chess.
//
//   Chess960        the 960 start positions, in an order shuffled by the tournament's seed
//   other variants  50 positions each (variant-openings.json): a few quiet random moves from the
//                   start, kept only when Fairy-Stockfish, used as a referee at depth 14, scored
//                   them close to the variant's own starting score. Every opening is played
//                   twice, once with each engine as White.
//
// A variant without a stored set gets quiet random openings made on the spot.

const { Game, chess960Fen, variantInfo } = require('./rules.cjs');

let SETS = {};
try {
    SETS = require('./variant-openings.json');
} catch (e) {
    SETS = {};
}

function mulberry(seed) {
    let s = seed >>> 0 || 1;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffled(n, seed) {
    const a = Array.from({ length: n }, (_, i) => i);
    const next = mulberry(seed);
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// a few quiet random moves from the start: no captures, no checks, and nobody can win at once
function randomOpening(variant, seed, plies = 4) {
    const next = mulberry(seed);
    for (let attempt = 0; attempt < 20; attempt++) {
        const g = new Game(variant);
        let ok = true;
        for (let i = 0; i < plies && ok; i++) {
            const quiet = g.moves().filter((m) => {
                const t = new Game(variant, g.fen());
                const r = t.move(m.uci);
                return r && !r.captured && !t.isCheck() && !t.result();
            });
            if (!quiet.length) ok = false;
            else g.move(quiet[Math.floor(next() * quiet.length)].uci);
        }
        if (!ok || g.result()) continue;
        const winsAtOnce = g.moves().some((m) => {
            const t = new Game(variant, g.fen());
            t.move(m.uci);
            const r = t.result();
            return r && r.winner !== 'draw';
        });
        if (!winsAtOnce) return g.fen();
    }
    return new Game(variant).fen();
}

// The opening for pairing number `index` (0-based) of a tournament with this seed.
function variantOpeningFor(variant, index, seed = 1) {
    const v = variantInfo(variant).id;
    if (v === 'chess960') return chess960Fen(shuffled(960, seed)[index % 960]);
    const set = SETS[v];
    if (Array.isArray(set) && set.length) return set[shuffled(set.length, seed)[index % set.length]];
    return randomOpening(v, (seed >>> 0) * 31 + index + 1);
}

module.exports = { variantOpeningFor, randomOpening };

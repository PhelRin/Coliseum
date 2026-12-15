// Engine career stats and ratings.
//
// Every finished engine-vs-engine game (Quick Match, tournaments, Elo estimation) is recorded
// once here. Ratings are then re-fitted to all recorded results (see ratings.js), so they no
// longer depend on the order games were played in, and every rating comes with an error bar.
// Games involving a human player are not rated.

const { computeRatings } = require('./ratings');

const MAX_RESULTS = 20000; // keep the store small; very old games drop off first
const MAX_HISTORY = 100;
const MIN_BASE = 0;
const MAX_BASE = 4000;

function emptyStats() {
    return {
        wins: 0, losses: 0, draws: 0,
        asWhite: { wins: 0, losses: 0, draws: 0 },
        asBlack: { wins: 0, losses: 0, draws: 0 },
        totalMoves: 0, gameCount: 0,
    };
}

class Career {
    constructor() {
        this.store = null;
    }

    setStore(store) {
        this.store = store;
    }

    getAnchor() {
        return (this.store && this.store.get('ratingAnchor')) || null;
    }

    setAnchor(anchor) {
        if (!this.store) return null;
        if (anchor && anchor.path && Number.isFinite(Number(anchor.rating))) this.store.set('ratingAnchor', { path: anchor.path, rating: Math.round(Number(anchor.rating)) });
        else this.store.delete('ratingAnchor');
        return this.recompute();
    }

    /**
     * Starting ratings set by hand ({ path: { rating, name } }). They are a setting, not part of
     * the record: resetting an engine's stats keeps its starting rating.
     */
    getBaseRatings() {
        return (this.store && this.store.get('engineBaseRatings')) || {};
    }

    getBaseRating(path) {
        const b = this.getBaseRatings()[path];
        return b && Number.isFinite(Number(b.rating)) ? Math.round(Number(b.rating)) : null;
    }

    /**
     * Where an engine's rating starts (null = the usual 1500). Unlike an anchor it is not fixed:
     * it is the centre the engine's rating fit starts from, and its games move it from there.
     */
    setBaseRating(path, name, rating) {
        if (!this.store || !path) return null;
        const all = this.store.get('engineCareerStats') || {};
        const bases = { ...this.getBaseRatings() };
        const r = rating === null || rating === undefined || rating === '' ? NaN : Number(rating);
        if (Number.isFinite(r)) {
            bases[path] = { rating: Math.max(MIN_BASE, Math.min(MAX_BASE, Math.round(r))), name: name || (all[path] && all[path].name) || path };
        } else {
            delete bases[path];
            if (all[path]) all[path].baseRating = 1500;
        }
        this.store.set('engineBaseRatings', bases);
        this.store.set('engineCareerStats', all);
        this.recompute();
        return this.getBaseRating(path);
    }

    ensureEngine(all, path, name) {
        const set = this.getBaseRating(path);
        if (!all[path]) {
            const start = set === null ? 1500 : set;
            all[path] = {
                name: name || path,
                path,
                rating: start,
                baseRating: start,
                ratingHistory: [{ timestamp: Date.now(), rating: start, opponent: 'Initial Setup', result: 'none' }],
                stats: emptyStats(),
            };
        }
        const e = all[path];
        if (name) e.name = name;
        if (set !== null) {
            e.baseRating = set;
            // an engine without games yet starts its rating chart at the new starting rating
            if (!(e.stats && e.stats.gameCount) && Array.isArray(e.ratingHistory) && e.ratingHistory.length === 1) e.ratingHistory[0].rating = set;
        }
        // engines rated by an older version of Coliseum keep their rating as their starting point
        if (typeof e.baseRating !== 'number') e.baseRating = typeof e.rating === 'number' ? e.rating : 1500;
        if (!e.stats) e.stats = emptyStats();
        if (!e.ratingHistory) e.ratingHistory = [];
        return e;
    }

    /**
     * data: { white: { path, name }, black: { path, name }, winner: 'white'|'black'|'draw', pgn, plies }
     */
    recordGame(data) {
        try {
            if (!this.store || !data || !data.white || !data.black) return null;
            const wPath = data.white.path;
            const bPath = data.black.path;
            if (!wPath || !bPath || wPath === 'manual' || bPath === 'manual') return null;
            if (!['white', 'black', 'draw'].includes(data.winner)) return null;

            const all = this.store.get('engineCareerStats') || {};
            const w = this.ensureEngine(all, wPath, data.white.name);
            const b = this.ensureEngine(all, bPath, data.black.name);

            const sW = data.winner === 'white' ? 1 : data.winner === 'black' ? 0 : 0.5;
            const moves = Math.ceil((data.plies || 0) / 2);
            const tally = (e, side, s) => {
                e.stats.gameCount += 1;
                e.stats.totalMoves += moves;
                const key = s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws';
                e.stats[key] += 1;
                e.stats[side][key] += 1;
            };
            tally(w, 'asWhite', sW);
            tally(b, 'asBlack', 1 - sW);

            const results = this.store.get('gameResults') || [];
            results.push({ w: wPath, b: bPath, s: sW, t: Date.now() });
            if (results.length > MAX_RESULTS) results.splice(0, results.length - MAX_RESULTS);
            this.store.set('gameResults', results);

            const ratings = this.fit(all, results);
            const now = Date.now();
            for (const [e, opp, s] of [[w, b, sW], [b, w, 1 - sW]]) {
                e.ratingHistory.push({
                    timestamp: now,
                    rating: ratings[e.path] ? ratings[e.path].rating : e.rating,
                    opponent: opp.name,
                    result: s === 1 ? 'win' : s === 0 ? 'loss' : 'draw',
                });
                if (e.ratingHistory.length > MAX_HISTORY) e.ratingHistory = [e.ratingHistory[0], ...e.ratingHistory.slice(-(MAX_HISTORY - 1))];
            }
            this.apply(all, ratings);
            this.store.set('engineCareerStats', all);
            return ratings;
        } catch (e) {
            console.error('[Career] Failed to record game:', e);
            return null;
        }
    }

    fit(all, results) {
        const base = {};
        Object.values(all).forEach((e) => (base[e.path] = typeof e.baseRating === 'number' ? e.baseRating : 1500));
        const anchor = this.getAnchor();
        return computeRatings(
            results.map((r) => ({ white: r.w, black: r.b, score: r.s })),
            { base, anchor: anchor && all[anchor.path] ? { id: anchor.path, rating: anchor.rating } : null }
        );
    }

    apply(all, ratings) {
        for (const [p, r] of Object.entries(ratings)) {
            if (!all[p]) continue;
            all[p].rating = r.rating;
            all[p].ratingError = r.error;
        }
    }

    /** Re-fit all ratings (e.g. after the anchor changed). Returns the career stats. */
    recompute() {
        if (!this.store) return {};
        const all = this.store.get('engineCareerStats') || {};
        Object.values(all).forEach((e) => this.ensureEngine(all, e.path, e.name));
        // engines given a starting rating show it before their first game (and after a reset)
        Object.entries(this.getBaseRatings()).forEach(([p, b]) => this.ensureEngine(all, p, all[p] ? all[p].name : b && b.name));
        const ratings = this.fit(all, this.store.get('gameResults') || []);
        this.apply(all, ratings);
        this.store.set('engineCareerStats', all);
        return all;
    }

    /** Forget everything (used by "Reset all engine Elos"). */
    resetAll() {
        if (!this.store) return;
        this.store.set('engineCareerStats', {});
        this.store.set('gameResults', []);
        this.recompute(); // engines with a starting rating set by hand start from it again
    }

    /** A linked engine moved to a new file: its record, games and anchor go with it. */
    renameEngine(oldPath, newPath) {
        if (!this.store || !oldPath || !newPath || oldPath === newPath) return;
        const all = this.store.get('engineCareerStats') || {};
        if (all[oldPath] && !all[newPath]) {
            all[newPath] = { ...all[oldPath], path: newPath };
            delete all[oldPath];
            this.store.set('engineCareerStats', all);
            const results = (this.store.get('gameResults') || []).map((r) => ({
                ...r,
                w: r.w === oldPath ? newPath : r.w,
                b: r.b === oldPath ? newPath : r.b,
            }));
            this.store.set('gameResults', results);
        }
        const anchor = this.getAnchor();
        if (anchor && anchor.path === oldPath) this.store.set('ratingAnchor', { ...anchor, path: newPath });
        const bases = this.getBaseRatings();
        if (bases[oldPath] && !bases[newPath]) {
            const moved = { ...bases, [newPath]: bases[oldPath] };
            delete moved[oldPath];
            this.store.set('engineBaseRatings', moved);
        }
        this.recompute();
    }

    /** Forget one engine's games and stats. */
    resetEngine(path) {
        if (!this.store) return;
        const all = this.store.get('engineCareerStats') || {};
        delete all[path];
        const results = (this.store.get('gameResults') || []).filter((r) => r.w !== path && r.b !== path);
        this.store.set('gameResults', results);
        this.store.set('engineCareerStats', all);
        this.recompute();
    }
}

module.exports = { Career };

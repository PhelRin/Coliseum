import React, { useEffect, useMemo, useState } from 'react';
import { Shapes, AlertTriangle, Loader2 } from 'lucide-react';
import { VARIANTS, variantInfo } from '../rules/variants';

// Practically every engine plays standard chess, so for that only the ones that say "variant" in
// their name are asked (AggroChess Variants does not play it).
const mustAsk = (path, variant) => variant !== 'chess' || /variant/i.test(String(path).split(/[\\/]/).slice(-2).join('/'));

// Which variants the given engines play: { [path]: ['chess', 'chess960', ...] }. Engines are only
// asked when a variant other than standard chess is chosen (asking means starting each engine
// once; the answer is remembered per engine build).
export function useEngineVariants(paths, variant) {
    const [support, setSupport] = useState({});
    const [loading, setLoading] = useState(false);
    const key = useMemo(() => [...new Set((paths || []).filter((p) => p && p !== 'manual'))].sort().join('\n'), [paths]);
    useEffect(() => {
        if (!key || !window.electronAPI || !window.electronAPI.engineVariants) return undefined;
        const want = key.split('\n').filter((p) => mustAsk(p, variant) && !support[p]);
        if (!want.length) return undefined;
        let alive = true;
        setLoading(true);
        window.electronAPI.engineVariants(want)
            .then((r) => alive && setSupport((s) => ({ ...s, ...(r || {}) })))
            .catch(() => {})
            .finally(() => alive && setLoading(false));
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, variant]);
    return { support, loading };
}

// the engines (from [{ name, path }]) known not to play the variant
export function cannotPlay(engines, support, variant) {
    const seen = new Set(); // the same engine on both sides of a Quick Match is named once
    return (engines || []).filter((e) => {
        if (!e || !e.path || e.path === 'manual' || seen.has(e.path)) return false;
        seen.add(e.path);
        return support[e.path] && !support[e.path].includes(variant);
    });
}

/** The game to play: standard chess, Chess960 or one of the variants. */
export function VariantPicker({ value, onChange, compact = false }) {
    const v = variantInfo(value);
    return (
        <div className={compact ? '' : 'bg-card border border-white/5 rounded-2xl p-6'}>
            <div className="flex items-center gap-3 mb-3">
                <Shapes className="text-primary" size={compact ? 16 : 22} />
                <h3 className={`${compact ? 'text-xs font-bold uppercase tracking-wider text-muted-foreground' : 'text-xl font-bold text-foreground'}`}>Game type</h3>
            </div>
            <div className="flex flex-wrap gap-2">
                {VARIANTS.map((x) => (
                    <button
                        key={x.id}
                        type="button"
                        onClick={() => onChange(x.id)}
                        className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${x.id === v.id ? 'bg-primary/20 border-primary text-primary' : 'bg-black/20 border-white/5 text-muted-foreground hover:bg-white/5 hover:text-foreground'}`}
                    >
                        {x.name}
                    </button>
                ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                {v.blurb}
                {v.id !== 'chess' && <span>{' '}</span>}
                {v.id !== 'chess' && <span>Engines need to support it: Coliseum checks each engine before the first game.</span>}
            </p>
        </div>
    );
}

/** Says which chosen engines can't play the chosen variant (nothing when all can). */
export function VariantSupportNote({ engines, support, loading, variant }) {
    const bad = cannotPlay(engines, support, variant);
    const name = variantInfo(variant).name;
    if (!bad.length) {
        if (!loading) return null;
        return (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 size={13} className="animate-spin" /> <span>{`Checking which engines play ${name}...`}</span>
            </div>
        );
    }
    return (
        <div className="flex items-start gap-2 text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
                <div className="font-semibold">{bad.length === 1 ? `${bad[0].name} does not play ${name}.` : `${bad.length} engines do not play ${name}:`}</div>
                {bad.length > 1 && <div className="text-xs mt-0.5 break-words">{bad.map((e) => e.name).join(', ')}</div>}
                {variant !== 'chess' && <div className="text-xs text-amber-200/70 mt-1">
                    An engine has to list the variant itself (a UCI engine under "UCI_Variant", or "UCI_Chess960" for Chess960). Fairy-Stockfish plays all of them.
                </div>}
            </div>
        </div>
    );
}

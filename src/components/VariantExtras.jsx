import React from 'react';
import { PieceIcon } from './PieceIcons';

// What a variant adds next to a player's name, read straight from the FEN so every board in the
// app (live games, Quick Match, the archive) shows it without being told the variant:
//   Crazyhouse   the pieces the player holds and can drop  ("...[QPPn] w ...")
//   Three-check  how many checks the player has given      ("... - 2+3 0 12")

const ORDER = ['q', 'r', 'b', 'n', 'p'];

// { w: { q: 1, p: 2 }, b: { n: 1 } } or null when the position has no pockets
export function pocketsOf(fen) {
    const m = /\[([a-zA-Z-]*)\]/.exec(String(fen || '').split(' ')[0]);
    if (!m) return null;
    const out = { w: {}, b: {} };
    for (const ch of m[1]) {
        if (!/[a-zA-Z]/.test(ch)) continue;
        const side = ch === ch.toUpperCase() ? 'w' : 'b';
        const t = ch.toLowerCase();
        out[side][t] = (out[side][t] || 0) + 1;
    }
    return out;
}

// { w: 1, b: 0 } checks given so far, or null outside Three-check
export function checksOf(fen) {
    for (const part of String(fen || '').split(' ').slice(4)) {
        const m = /^\+?(\d)\+(\d)$/.exec(part);
        if (!m) continue;
        // "3+3" counts the checks still to give; "+0+0" (the other spelling) those already given
        return part.startsWith('+') ? { w: Number(m[1]), b: Number(m[2]) } : { w: 3 - Number(m[1]), b: 3 - Number(m[2]) };
    }
    return null;
}

/**
 * color: 'w' | 'b'. size: icon size in px.
 * onPick(type): makes the pocket pieces buttons (a person about to drop one); picked: the chosen type.
 */
export function VariantExtras({ fen, color, size = 18, onPick = null, picked = null, className = '' }) {
    const pockets = pocketsOf(fen);
    const checks = checksOf(fen);
    if (!pockets && !checks) return null;
    const mine = pockets ? pockets[color] : null;
    const held = mine ? ORDER.filter((t) => mine[t]) : [];
    return (
        <span className={`flex items-center gap-1.5 shrink-0 ${className}`}>
            {pockets && (
                <span className="flex items-center gap-0.5 rounded-md bg-[#8c7a63] border border-black/30 px-1 py-0.5 shadow-inner" style={{ minHeight: size + 6 }} title="Pieces in hand (Crazyhouse)">
                    {held.length === 0 && <span className="text-[10px] text-black/50 px-1">–</span>}
                    {held.map((t) => {
                        const inner = (
                            <>
                                <span style={{ width: size, height: size }} className="block"><PieceIcon type={t} color={color} className="w-full h-full" /></span>
                                {mine[t] > 1 && <span className="text-[10px] font-mono font-bold text-black -ml-0.5 pr-0.5">{mine[t]}</span>}
                            </>
                        );
                        if (!onPick) return <span key={t} className="flex items-center">{inner}</span>;
                        return (
                            <button
                                key={t}
                                type="button"
                                draggable
                                onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'piece', source: 'palette', piece: { type: t, color } }));
                                    e.dataTransfer.effectAllowed = 'copyMove';
                                }}
                                onClick={() => onPick(picked === t ? null : t)}
                                title="Click, then click a square to drop it there (or drag it)"
                                className={`flex items-center rounded cursor-grab ${picked === t ? 'bg-primary/30 ring-1 ring-primary' : 'hover:bg-white/10'}`}
                            >
                                {inner}
                            </button>
                        );
                    })}
                </span>
            )}
            {checks && (
                <span className="flex items-center gap-0.5" title={`${checks[color]} of 3 checks given (Three-check)`}>
                    {[0, 1, 2].map((i) => (
                        <span key={i} className={`w-2 h-2 rounded-full border ${i < checks[color] ? 'bg-red-400 border-red-300' : 'border-white/25'}`} />
                    ))}
                </span>
            )}
        </span>
    );
}

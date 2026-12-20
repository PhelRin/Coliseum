import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, Check } from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import { VariantExtras } from './VariantExtras';
import { Game, loadPgn, variantInfo } from '../rules/variants';

/**
 * Replays a finished game in any variant: board, move list, pockets and check counters.
 * (Game Analysis reviews standard chess; games in other variants open here.)
 */
export function GameViewer({ pgn, onClose }) {
    const parsed = useMemo(() => {
        try {
            const { game, headers, variant } = loadPgn(pgn);
            // every position of the game, so stepping is instant
            const replay = new Game(variant, game.startsFromSetup ? game.initialFen : null);
            const fens = [replay.fen()];
            const moves = game.history({ verbose: true });
            for (const m of moves) {
                replay.move(m.uci);
                fens.push(replay.fen());
            }
            return { headers, variant, fens, moves, firstNo: Number(String(game.initialFen).split(' ').slice(-1)[0]) || 1, blackFirst: String(game.initialFen).split(' ')[1] === 'b' };
        } catch (e) {
            return { error: e.message };
        }
    }, [pgn]);

    const [ply, setPly] = useState(0);
    const [copied, setCopied] = useState(false);
    const listRef = useRef(null);
    const last = parsed.fens ? parsed.fens.length - 1 : 0;

    useEffect(() => setPly(last), [last]);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1));
            else if (e.key === 'ArrowRight') setPly((p) => Math.min(last, p + 1));
            else if (e.key === 'Home') setPly(0);
            else if (e.key === 'End') setPly(last);
            else if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [last, onClose]);
    useEffect(() => {
        const el = listRef.current && listRef.current.querySelector('[data-current="true"]');
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }, [ply]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(pgn);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch (e) { /* no clipboard */ }
    };

    const h = parsed.headers || {};
    const fen = parsed.fens ? parsed.fens[ply] : null;
    const lastMove = ply > 0 && parsed.moves ? parsed.moves[ply - 1].uci : '';
    const btn = 'p-2 rounded-lg bg-white/5 hover:bg-white/10 text-foreground disabled:opacity-30';

    // moves in rows of two, numbered from the game's own first move number
    const rows = [];
    if (parsed.moves) {
        let no = parsed.firstNo;
        let i = 0;
        if (parsed.blackFirst && parsed.moves.length) {
            rows.push({ no, white: null, black: { san: parsed.moves[0].san, ply: 1 } });
            no++;
            i = 1;
        }
        for (; i < parsed.moves.length; i += 2) {
            rows.push({ no, white: { san: parsed.moves[i].san, ply: i + 1 }, black: parsed.moves[i + 1] ? { san: parsed.moves[i + 1].san, ply: i + 2 } : null });
            no++;
        }
    }
    const cell = (m) => (m ? (
        <button type="button" data-current={m.ply === ply} onClick={() => setPly(m.ply)} className={`text-left px-2 py-0.5 rounded font-mono text-sm ${m.ply === ply ? 'bg-primary/25 text-primary' : 'hover:bg-white/10 text-foreground'}`}>{m.san}</button>
    ) : <span />);

    const strip = (color, name) => (
        <div className="flex items-center gap-2 px-2 py-1.5 min-w-0">
            <span className={`w-3 h-3 rounded-sm shrink-0 border ${color === 'w' ? 'bg-zinc-100 border-zinc-300' : 'bg-zinc-800 border-zinc-600'}`} />
            <span className="font-semibold text-sm text-foreground truncate">{name || (color === 'w' ? 'White' : 'Black')}</span>
            <VariantExtras fen={fen} color={color} size={18} />
        </div>
    );

    return (
        <div className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-card border border-white/10 rounded-2xl shadow-2xl w-full max-w-4xl max-h-full flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-3 px-5 py-3 border-b border-white/5 shrink-0">
                    <div className="min-w-0 flex-1">
                        <div className="font-bold text-foreground truncate">{h.White || 'White'} <span className="text-muted-foreground font-normal">vs</span> {h.Black || 'Black'}</div>
                        <div className="text-xs text-muted-foreground truncate">
                            {parsed.variant && <span className="text-primary font-semibold">{variantInfo(parsed.variant).name}</span>}
                            {h.Result && <span> · {h.Result}</span>}
                            {h.Event && <span> · {h.Event}</span>}
                        </div>
                    </div>
                    <button type="button" onClick={copy} className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs flex items-center gap-1.5 text-foreground shrink-0">
                        {copied ? <Check size={13} /> : <Copy size={13} />} <span>{copied ? 'Copied' : 'Copy PGN'}</span>
                    </button>
                    <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-white/10 text-muted-foreground shrink-0"><X size={18} /></button>
                </div>
                {parsed.error ? (
                    <p className="p-8 text-sm text-red-400">{`This game could not be replayed: ${parsed.error}`}</p>
                ) : (
                    <div className="flex flex-col md:flex-row gap-4 p-4 min-h-0 overflow-auto">
                        <div className="shrink-0 mx-auto" style={{ width: 'min(100%, 460px)' }}>
                            {strip('b', h.Black)}
                            <ChessBoard fen={fen} lastMove={lastMove} size="460px" thinFrame />
                            {strip('w', h.White)}
                            <div className="flex items-center justify-center gap-2 mt-2">
                                <button type="button" className={btn} disabled={ply === 0} onClick={() => setPly(0)} aria-label="First position"><ChevronsLeft size={16} /></button>
                                <button type="button" className={btn} disabled={ply === 0} onClick={() => setPly(ply - 1)} aria-label="Back one move"><ChevronLeft size={16} /></button>
                                <span className="text-xs font-mono text-muted-foreground w-20 text-center">{ply} / {last}</span>
                                <button type="button" className={btn} disabled={ply === last} onClick={() => setPly(ply + 1)} aria-label="Forward one move"><ChevronRight size={16} /></button>
                                <button type="button" className={btn} disabled={ply === last} onClick={() => setPly(last)} aria-label="Last position"><ChevronsRight size={16} /></button>
                            </div>
                        </div>
                        <div ref={listRef} className="flex-1 min-w-[200px] min-h-[160px] overflow-y-auto custom-scrollbar rounded-xl bg-black/20 border border-white/5 p-2">
                            <div className="grid grid-cols-[2.5rem_1fr_1fr] gap-x-1 gap-y-0.5 items-center">
                                {rows.map((r) => (
                                    <React.Fragment key={r.no + (r.white ? 'w' : 'b')}>
                                        <span className="text-xs font-mono text-muted-foreground text-right pr-1">{r.no}.</span>
                                        {cell(r.white)}
                                        {cell(r.black)}
                                    </React.Fragment>
                                ))}
                            </div>
                            {h.Termination && <p className="text-[11px] text-muted-foreground mt-3 px-1">{`Ended by: ${h.Termination}`}</p>}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

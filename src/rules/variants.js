// The rules of every game Coliseum can run: standard chess, Chess960 and the Lichess variants.
// One module for the whole app. The window imports it directly; the game runner (Electron's
// main process) loads the copy that scripts/build-rules.cjs bundles to electron/rules.cjs.
//
// Move generation comes from chessops (GPL-3.0-or-later, the library behind Lichess). This file
// adds what a tournament needs on top: a game with history, repetition and the 50-move rule,
// the move formats engines speak, variant names per protocol, PGN in and out, and Chess960
// starting positions.

import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { defaultPosition, setupPosition } from 'chessops/variant';
import { castlingSide } from 'chessops/chess';
import { parseUci, makeUci, makeSquare, parseSquare, kingCastlesTo, squareFile } from 'chessops/util';
import { isDrop } from 'chessops/types';

// id: Coliseum's name for the variant (saved in settings and tournaments)
// rules: the chessops rule set
// uci: names an engine may list under "UCI_Variant", the first one it has is used
// xboard: names for the WinBoard "variant" command
// pgn: the [Variant "..."] tag (none for standard chess)
export const VARIANTS = [
    { id: 'chess', name: 'Standard chess', rules: 'chess', uci: ['chess'], xboard: ['normal'], pgn: null,
        blurb: 'Classical chess.' },
    { id: 'chess960', name: 'Chess960', rules: 'chess', uci: ['chess'], xboard: ['fischerandom'], pgn: 'Chess960', chess960: true,
        blurb: 'Fischer Random: the back rank is shuffled, 960 possible starts. Both games of a pair use the same start.' },
    { id: 'crazyhouse', name: 'Crazyhouse', rules: 'crazyhouse', uci: ['crazyhouse'], xboard: ['crazyhouse'], pgn: 'Crazyhouse',
        blurb: 'Captured pieces change sides: drop them back on the board as your move.' },
    { id: 'atomic', name: 'Atomic', rules: 'atomic', uci: ['atomic'], xboard: ['atomic'], pgn: 'Atomic',
        blurb: 'Every capture explodes: the capturing piece and all non-pawn neighbours are removed. Blow up the king to win.' },
    { id: 'horde', name: 'Horde', rules: 'horde', uci: ['horde'], xboard: ['horde'], pgn: 'Horde',
        blurb: 'White has 36 pawns and no king. Black wins by capturing them all, White by checkmate.' },
    { id: 'antichess', name: 'Antichess', rules: 'antichess', uci: ['antichess', 'giveaway'], xboard: ['giveaway', 'suicide'], pgn: 'Antichess',
        blurb: 'Captures are forced and the king is an ordinary piece. Lose everything (or get stalemated) to win.' },
    { id: 'kingofthehill', name: 'King of the Hill', rules: 'kingofthehill', uci: ['kingofthehill'], xboard: ['kingofthehill'], pgn: 'King of the Hill',
        blurb: 'Normal chess, plus an instant win for walking your king to one of the four centre squares.' },
    { id: '3check', name: 'Three-check', rules: '3check', uci: ['3check', 'threecheck'], xboard: ['3check'], pgn: 'Three-check',
        blurb: 'Normal chess, plus a win for giving check three times.' },
    { id: 'racingkings', name: 'Racing Kings', rules: 'racingkings', uci: ['racingkings', 'race'], xboard: ['racingkings'], pgn: 'Racing Kings',
        blurb: 'No checks allowed. The first king to reach the eighth rank wins.' },
];

const BY_ID = new Map(VARIANTS.map((v) => [v.id, v]));

export function variantInfo(id) {
    return BY_ID.get(id) || BY_ID.get('chess');
}

export function isVariantId(id) {
    return BY_ID.has(id);
}

// "Crazyhouse", "crazyhouse", "zh", "King of the Hill", "Chess960", "Fischerandom"... -> a variant id
export function variantFromName(name) {
    if (!name) return 'chess';
    const n = String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!n || n === 'standard' || n === 'normal' || n === 'chess' || n === 'fromposition') return 'chess';
    if (n === 'chess960' || n === 'fischerandom' || n === 'fischerrandom' || n === 'frc' || n === '960') return 'chess960';
    if (n === 'zh' || n === 'crazyhouse') return 'crazyhouse';
    if (n === 'atomic') return 'atomic';
    if (n === 'horde') return 'horde';
    if (n === 'antichess' || n === 'giveaway' || n === 'suicide') return 'antichess';
    if (n === 'kingofthehill' || n === 'koth') return 'kingofthehill';
    if (n === '3check' || n === 'threecheck') return '3check';
    if (n === 'racingkings' || n === 'race') return 'racingkings';
    return null;
}

// ---- Chess960 -----------------------------------------------------------------------------

// The back rank of Chess960 position `n` (0..959, Scharnagl's numbering: 518 is the normal one).
export function chess960BackRank(n) {
    const rank = new Array(8).fill(null);
    let x = ((n % 960) + 960) % 960;
    rank[(x % 4) * 2 + 1] = 'b';
    x = Math.floor(x / 4);
    rank[(x % 4) * 2] = 'b';
    x = Math.floor(x / 4);
    const free = () => rank.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
    rank[free()[x % 6]] = 'q';
    x = Math.floor(x / 6);
    const KNIGHTS = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][x];
    const f = free();
    rank[f[KNIGHTS[0]]] = 'n';
    rank[f[KNIGHTS[1]]] = 'n';
    const rest = free();
    rank[rest[0]] = 'r';
    rank[rest[1]] = 'k';
    rank[rest[2]] = 'r';
    return rank.join('');
}

export function chess960Fen(n) {
    const back = chess960BackRank(n);
    return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w KQkq - 0 1`;
}

export function randomChess960Index(rand = Math.random) {
    return Math.floor(rand() * 960);
}

// ---- positions ----------------------------------------------------------------------------

export function startFen(variant) {
    const v = variantInfo(variant);
    if (v.id === 'chess' || v.id === 'chess960') return INITIAL_FEN;
    return makeFen(defaultPosition(v.rules).toSetup());
}

function positionFrom(variant, fen) {
    const v = variantInfo(variant);
    if (!fen) return defaultPosition(v.rules);
    const setup = parseFen(String(fen).trim());
    if (setup.isErr) throw new Error(`Invalid FEN: ${setup.error.message}`);
    const pos = setupPosition(v.rules, setup.value);
    if (pos.isErr) throw new Error(`Position is not legal in ${v.name}: ${pos.error.message}`);
    return pos.value;
}

// null when the FEN is a legal position of the variant, otherwise why it is not
export function validateFen(variant, fen) {
    try {
        positionFrom(variant, fen);
        return null;
    } catch (e) {
        return e.message;
    }
}

const COLOR = { white: 'w', black: 'b' };
const ROLE_LETTER = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const LETTER_ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// what ended a game that the variant's own rule decided
const VARIANT_END = {
    atomic: 'King exploded',
    horde: 'Horde destroyed',
    antichess: 'All pieces lost',
    kingofthehill: 'King in the centre',
    '3check': 'Three checks',
    racingkings: 'King reached the eighth rank',
};

/**
 * One game. The method names follow chess.js where Coliseum already used it (fen, turn, move,
 * history, isGameOver, ...), so the same screens can show any variant.
 */
export class Game {
    constructor(variant = 'chess', fen = null) {
        const v = variantInfo(variant);
        this.variant = v.id;
        this.info = v;
        this.pos = positionFrom(v.id, fen);
        this.initialFen = this.fen();
        this.startsFromSetup = !!fen && this.initialFen !== startFen(v.id);
        // a Chess960 game always has its start position written down
        if (v.chess960) this.startsFromSetup = true;
        this.stack = []; // { before: Position, move, uci, san }
        this.keys = [this.key()];
        this.headers = new Map();
        this.comment = null;
    }

    // ---- reading the position ----
    fen() {
        return makeFen(this.pos.toSetup());
    }

    // the eight ranks only, without Crazyhouse pockets or promoted-piece marks: for drawing
    boardFen() {
        return this.fen().split(' ')[0].replace(/\[.*?\]/, '').replace(/~/g, '');
    }

    key() {
        return makeFen(this.pos.toSetup(), { epd: true });
    }

    turn() {
        return COLOR[this.pos.turn];
    }

    moveNumber() {
        return this.pos.fullmoves;
    }

    plies() {
        return this.stack.length;
    }

    isCheck() {
        return this.pos.isCheck();
    }

    inCheck() {
        return this.pos.isCheck();
    }

    // Crazyhouse: the pieces each side holds, e.g. { w: { p: 1, n: 0, b: 0, r: 0, q: 0 }, b: {...} }
    pockets() {
        const p = this.pos.pockets;
        if (!p) return null;
        const side = (m) => ({ p: m.pawn, n: m.knight, b: m.bishop, r: m.rook, q: m.queen });
        return { w: side(p.white), b: side(p.black) };
    }

    // Three-check: how many checks each side has given
    checksGiven() {
        const r = this.pos.remainingChecks;
        if (!r) return null;
        return { w: 3 - r.white, b: 3 - r.black };
    }

    // ---- moves ----
    // every legal move, in the notation used inside Coliseum (castling as the king's two-square
    // move, e1g1; in Chess960 as king-takes-rook, e1h1; drops as N@f3)
    moves() {
        const out = [];
        const ctx = this.pos.ctx();
        for (const [from, dests] of this.pos.allDests(ctx)) {
            for (const to of dests) {
                const piece = this.pos.board.get(from);
                const rank = to >> 3;
                if (piece && piece.role === 'pawn' && (rank === 7 || rank === 0)) {
                    const roles = this.variant === 'antichess' ? ['queen', 'rook', 'bishop', 'knight', 'king'] : ['queen', 'rook', 'bishop', 'knight'];
                    for (const promotion of roles) out.push(this.describe({ from, to, promotion }));
                } else {
                    out.push(this.describe({ from, to }));
                }
            }
        }
        if (this.pos.pockets) {
            const pocket = this.pos.pockets[this.pos.turn];
            const dests = this.pos.dropDests(ctx);
            for (const role of ['pawn', 'knight', 'bishop', 'rook', 'queen']) {
                if (!pocket[role]) continue;
                for (const to of dests) {
                    const move = { role, to };
                    if (this.pos.isLegal(move, ctx)) out.push(this.describe(move));
                }
            }
        }
        // chessops lists castling as king-takes-rook only; drop exact duplicates just in case
        const seen = new Set();
        return out.filter((m) => (seen.has(m.uci) ? false : seen.add(m.uci)));
    }

    describe(move) {
        const uci = this.uciOf(move);
        if (isDrop(move)) return { uci, drop: ROLE_LETTER[move.role], to: makeSquare(move.to) };
        return { uci, from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: move.promotion ? ROLE_LETTER[move.promotion] : undefined };
    }

    // a chessops move in Coliseum's notation (see moves())
    uciOf(move) {
        if (isDrop(move)) return makeUci(move);
        if (!this.info.chess960) {
            const side = castlingSide(this.pos, move);
            if (side) return makeSquare(move.from) + makeSquare(kingCastlesTo(this.pos.turn, side));
        }
        return makeUci(move);
    }

    // Reads a move in any form Coliseum meets: "e2e4", "e7e8q", "N@f3", castling as e1g1 or
    // e1h1, { from, to, promotion }, { drop, to }, or SAN ("Nf3", "O-O", "N@f3"). Returns the
    // chessops move if it is legal here, else null.
    parse(input) {
        if (!input) return null;
        let move = null;
        if (typeof input === 'object') {
            if (input.drop) move = { role: LETTER_ROLE[String(input.drop).toLowerCase()], to: parseSquare(input.to) };
            else move = { from: parseSquare(input.from), to: parseSquare(input.to), promotion: input.promotion ? LETTER_ROLE[String(input.promotion).toLowerCase()] : undefined };
        } else {
            const s = String(input).trim();
            if (/^[a-h][1-8][a-h][1-8][qrbnk]?$/i.test(s) || /^[PNBRQ]@[a-h][1-8]$/i.test(s)) {
                move = parseUci(s.length === 5 ? s.slice(0, 4) + s[4].toLowerCase() : s[1] === '@' ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s.toLowerCase());
            }
            if (!move || !this.legal(move)) {
                const san = parseSan(this.pos, s.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/[!?]+$/, ''));
                if (san) move = san;
            }
        }
        if (!move || move.to === undefined || (move.from === undefined && !move.role)) return null;
        return this.legal(move) ? this.normalize(move) : null;
    }

    // a move in any form parse() reads, as Coliseum's coordinate notation, or null if not legal
    toUci(input) {
        try {
            const move = this.parse(input);
            return move ? this.uciOf(move) : null;
        } catch (e) {
            return null;
        }
    }

    // castling written as the king's two-square move (e1g1) is turned into king-takes-rook,
    // the form chessops plays
    normalize(move) {
        if (isDrop(move)) return move;
        const piece = this.pos.board.get(move.from);
        if (piece && piece.role === 'king' && !this.info.chess960 && Math.abs(squareFile(move.from) - squareFile(move.to)) === 2 && (move.from >> 3) === (move.to >> 3)) {
            const side = squareFile(move.to) > squareFile(move.from) ? 'h' : 'a';
            const rook = this.pos.castles.rook[this.pos.turn][side];
            if (rook !== undefined) {
                const castle = { from: move.from, to: rook };
                if (this.pos.isLegal(castle)) return castle;
            }
        }
        return move;
    }

    legal(move) {
        try {
            return this.pos.isLegal(this.normalize(move));
        } catch (e) {
            return false;
        }
    }

    // Plays a move (any form parse() reads). Returns { san, uci, from, to, promotion, drop,
    // color, captured } or null when the move is not legal. Never throws on a bad move.
    move(input) {
        let move;
        try {
            move = this.parse(input);
        } catch (e) {
            move = null;
        }
        if (!move) return null;
        const before = this.pos.clone();
        const san = makeSan(this.pos, move);
        const uci = this.uciOf(move);
        const color = this.turn();
        const target = isDrop(move) ? null : this.pos.board.get(move.to);
        const piece = isDrop(move) ? null : this.pos.board.get(move.from);
        const castle = !isDrop(move) && !!castlingSide(this.pos, move);
        let captured = target && !castle ? ROLE_LETTER[target.role] : undefined;
        if (!captured && piece && piece.role === 'pawn' && move.to === this.pos.epSquare) captured = 'p';
        this.pos.play(move);
        this.stack.push({ before, move, uci, san });
        this.keys.push(this.key());
        const out = { san, uci, color, to: makeSquare(move.to), captured };
        if (isDrop(move)) out.drop = ROLE_LETTER[move.role];
        else {
            out.from = uci.slice(0, 2);
            out.to = uci.slice(2, 4);
            out.piece = piece ? ROLE_LETTER[piece.role] : undefined;
            if (move.promotion) out.promotion = ROLE_LETTER[move.promotion];
        }
        return out;
    }

    undo() {
        const last = this.stack.pop();
        if (!last) return null;
        this.keys.pop();
        this.pos = last.before;
        return { san: last.san, uci: last.uci };
    }

    // chess.js style: SAN strings, or with { verbose: true } objects with uci/from/to/promotion
    history(opts) {
        if (opts && opts.verbose) {
            return this.stack.map((s) => ({
                san: s.san,
                uci: s.uci,
                from: isDrop(s.move) ? undefined : s.uci.slice(0, 2),
                to: isDrop(s.move) ? makeSquare(s.move.to) : s.uci.slice(2, 4),
                promotion: !isDrop(s.move) && s.move.promotion ? ROLE_LETTER[s.move.promotion] : undefined,
                drop: isDrop(s.move) ? ROLE_LETTER[s.move.role] : undefined,
            }));
        }
        return this.stack.map((s) => s.san);
    }

    // the moves so far, for "position ... moves ..."
    uciMoves() {
        return this.stack.map((s) => s.uci);
    }

    // ---- how the game stands ----
    isCheckmate() {
        return !this.pos.isVariantEnd() && this.pos.isCheckmate();
    }

    isStalemate() {
        return !this.pos.isVariantEnd() && this.pos.isStalemate();
    }

    isInsufficientMaterial() {
        return this.pos.isInsufficientMaterial();
    }

    isThreefoldRepetition() {
        const now = this.keys[this.keys.length - 1];
        let n = 0;
        for (const k of this.keys) if (k === now) n++;
        return n >= 3;
    }

    isFiftyMoves() {
        return this.pos.halfmoves >= 100;
    }

    isDraw() {
        const r = this.result();
        return !!r && r.winner === 'draw';
    }

    isGameOver() {
        return !!this.result();
    }

    // null while the game goes on, else { winner: 'white' | 'black' | 'draw', reason }
    result() {
        const pos = this.pos;
        const ctx = pos.ctx();
        const name = (c) => (c === 'white' ? 'white' : c === 'black' ? 'black' : 'draw');
        if (pos.isVariantEnd()) {
            const o = pos.variantOutcome(ctx);
            const winner = name(o && o.winner);
            return { winner, reason: winner === 'draw' ? 'Draw (Both kings reached the eighth rank)' : VARIANT_END[this.variant] || 'Variant win' };
        }
        const o = pos.outcome(ctx);
        if (o) {
            const winner = name(o.winner);
            if (pos.isCheckmate(ctx)) return { winner, reason: 'Checkmate' };
            if (winner === 'draw') return { winner, reason: pos.isInsufficientMaterial() && pos.hasDests(ctx) ? 'Draw (Insufficient Material)' : 'Draw (Stalemate)' };
            // a side with no moves that still wins or loses: Antichess (stalemate wins), Horde, Racing Kings
            return { winner, reason: this.variant === 'antichess' ? 'Stalemate (a win in Antichess)' : VARIANT_END[this.variant] || 'No legal moves' };
        }
        if (pos.isInsufficientMaterial()) return { winner: 'draw', reason: 'Draw (Insufficient Material)' };
        if (this.isThreefoldRepetition()) return { winner: 'draw', reason: 'Draw (Repetition)' };
        if (this.isFiftyMoves()) return { winner: 'draw', reason: 'Draw (50-Move Rule)' };
        return null;
    }

    // ---- PGN ----
    header(...pairs) {
        for (let i = 0; i + 1 < pairs.length; i += 2) this.headers.set(pairs[i], String(pairs[i + 1]));
        return Object.fromEntries(this.headers);
    }

    setComment(text) {
        this.comment = text || null;
    }

    pgn() {
        const h = new Map(this.headers);
        if (this.info.pgn) h.set('Variant', this.info.pgn);
        if (this.startsFromSetup) {
            h.set('SetUp', '1');
            h.set('FEN', this.initialFen);
        }
        const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const lines = [...h].map(([k, v]) => `[${k} "${esc(v)}"]`);
        const first = this.stack.length ? this.stack[0].before : this.pos;
        let no = first.fullmoves;
        let white = first.turn === 'white';
        const parts = [];
        this.stack.forEach((s, i) => {
            if (white) parts.push(`${no}. ${s.san}`);
            else if (i === 0) parts.push(`${no}... ${s.san}`);
            else parts.push(s.san);
            if (!white) no++;
            white = !white;
        });
        if (this.comment) parts.push(`{${String(this.comment).replace(/[{}]/g, '')}}`);
        const result = h.get('Result');
        if (result) parts.push(result);
        return (lines.length ? lines.join('\n') + '\n\n' : '') + parts.join(' ');
    }
}

// Reads the first game of a PGN, in whatever variant its [Variant] tag names. Returns
// { game, headers, variant } or throws with the reason.
export function loadPgn(pgn, fallbackVariant = 'chess') {
    const games = parsePgn(String(pgn || ''));
    if (!games.length) throw new Error('No game found in the PGN');
    const g = games[0];
    const headers = Object.fromEntries(g.headers);
    const named = g.headers.get('Variant');
    const variant = named ? variantFromName(named) : fallbackVariant;
    if (!variant) throw new Error(`Coliseum does not know the variant "${named}"`);
    const start = startingPosition(g.headers);
    if (start.isErr) throw new Error(`Bad start position: ${start.error.message}`);
    const fenTag = g.headers.get('FEN');
    const game = new Game(variant, fenTag || null);
    for (const node of g.moves.mainline()) {
        if (!game.move(node.san)) throw new Error(`Illegal move in the PGN: ${node.san} (move ${game.moveNumber()})`);
    }
    for (const [k, v] of g.headers) if (!['Variant', 'SetUp', 'FEN'].includes(k)) game.headers.set(k, v);
    return { game, headers, variant };
}

// The variant a PGN is in, without replaying it (null if its tag names one Coliseum lacks)
export function pgnVariant(pgn) {
    const m = /\[Variant\s+"([^"]*)"\]/i.exec(String(pgn || ''));
    return m ? variantFromName(m[1]) : 'chess';
}

// ---- engines ------------------------------------------------------------------------------

// Which variants a UCI engine can play, from its option list.
// options: [{ name, type, vars }] as parsed from "option name ... type combo ... var ...".
// Returns { chess: true, chess960: bool, crazyhouse: 'crazyhouse', ... } where the value for a
// variant is the UCI_Variant name to send (or true when nothing needs sending).
export function uciVariantSupport(options) {
    const out = { chess: true };
    const list = Array.isArray(options) ? options : [];
    const find = (n) => list.find((o) => String(o.name || '').toLowerCase() === n);
    if (find('uci_chess960')) out.chess960 = true;
    const combo = find('uci_variant');
    const vars = combo ? (combo.vars || combo.var || []).map((x) => String(x).toLowerCase()) : [];
    // an engine for variants only (AggroChess Variants) lists its games and leaves chess out
    if (vars.length && !vars.some((x) => ['chess', 'standard', 'normal', 'orthodox'].includes(x))) delete out.chess;
    for (const v of VARIANTS) {
        if (v.id === 'chess' || v.id === 'chess960') continue;
        const name = v.uci.find((n) => vars.includes(n));
        if (name) out[v.id] = name;
    }
    return out;
}

// Which variants a WinBoard engine lists in feature variants="..."
export function xboardVariantSupport(variantsFeature) {
    const out = { chess: true };
    const vars = String(variantsFeature || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    for (const v of VARIANTS) {
        if (v.id === 'chess') continue;
        const name = v.xboard.find((n) => vars.includes(n));
        if (name) out[v.id] = name;
    }
    return out;
}

export { INITIAL_FEN };

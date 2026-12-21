// Turns a tournament's standings into a file people can keep: CSV (for spreadsheets), TXT (a
// plain table that lines up in any editor or forum post) or HTML (a page that opens in a
// browser and prints well).
//
// What goes in depends on the format of the event:
//   every format   the standings table (rank, engine, games, points, W/D/L, score %, tiebreaks)
//   round robin    + the cross table
//   gauntlet       + the challenger's score against each opponent, with the Elo difference
//   knockout       + every match of the bracket
//   SPRT           + the test's verdict (LLR, bounds, Elo)

const FORMAT_NAMES = {
    sprt: 'SPRT Test',
    gauntlet: 'Gauntlet',
    round_robin: 'Round Robin',
    swiss: 'Swiss',
    elimination: 'Knockout',
    double_elimination: 'Double Knockout',
};

const pts = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '0');
const pct = (r) => (r.played ? (Math.round(r.scorePct * 10) / 10).toFixed(1) : '0.0');
const elo = (o) => {
    if (!o || !Number.isFinite(o.elo) || o.score === null || o.score === undefined) return '';
    return `${o.elo > 0 ? '+' : ''}${o.elo}${o.error ? ` ±${o.error}` : ''}`;
};

function timeControl(s) {
    if (!s) return '';
    if (s.movetime) return s.movetime >= 1000 ? `${+(s.movetime / 1000).toFixed(2)} s/move` : `${s.movetime} ms/move`;
    if (s.depth) return `depth ${s.depth}`;
    if (s.nodes) return `${Number(s.nodes).toLocaleString('en-US')} nodes`;
    if (s.type === 'unlimited') return 'unlimited';
    const base = s.initial >= 60000 ? `${+(s.initial / 60000).toFixed(1)}` : `${+(s.initial / 1000).toFixed(1)}s`;
    return `${base}+${+((s.inc || 0) / 1000).toFixed(1)}`;
}

/**
 * The tables of an event as plain data: { title, info: [[label, value]], tables: [{ title,
 * columns: [{ label, align }], rows: [[cells]] }] }. The three writers below only lay this out.
 * snap: the tournament snapshot the dashboard shows. variantName: e.g. "Crazyhouse", or null.
 */
export function standingsData(snap, { variantName = null, date = new Date() } = {}) {
    const cfg = snap.config || {};
    const st = snap.standings || {};
    const rows = st.rows || [];
    const p = snap.progress || {};
    const type = cfg.type;
    const title = `Coliseum ${FORMAT_NAMES[type] || 'Tournament'}${variantName ? ` (${variantName})` : ''}`;

    const info = [
        ['Format', FORMAT_NAMES[type] || 'Tournament'],
        ...(variantName ? [['Game type', variantName]] : []),
        ['Engines', String((cfg.engines || []).length)],
        ['Time control', timeControl(cfg.settings)],
        ['Games played', `${p.games || 0}${p.totalGames && !snap.finished ? ` of ${p.totalGames}` : ''}`],
        ...(type === 'swiss' && p.totalRounds ? [['Rounds', String(p.totalRounds)]] : []),
        ['Status', snap.finished ? 'Finished' : 'In progress'],
        ['Date', date.toISOString().slice(0, 10)],
    ];

    const L = (label) => ({ label, align: 'left' });
    const R = (label) => ({ label, align: 'right' });
    const tables = [];

    // ---- standings ----
    const swiss = type === 'swiss';
    tables.push({
        title: 'Standings',
        note: swiss ? 'Ties: Buchholz (BH), then Sonneborn-Berger (SB). A bye counts as points but not as a game.' : type === 'sprt' ? null : 'Ties: Sonneborn-Berger (SB), then wins',
        columns: [R('#'), L('Engine'), R('Games'), R('Pts'), R('W'), R('D'), R('L'), R('%'), ...(swiss ? [R('BH')] : []), ...(type === 'sprt' ? [] : [R('SB')])],
        rows: rows.map((r, i) => [
            String(i + 1), r.name, String(r.played), pts(r.points), String(r.wins), String(r.draws), String(r.losses), pct(r),
            ...(swiss ? [pts(r.buchholz)] : []), ...(type === 'sprt' ? [] : [pts(r.sonnebornBerger)]),
        ]),
    });

    // ---- cross table (round robin) ----
    if (type === 'round_robin' && rows.length > 1 && rows.length <= 40) {
        tables.push({
            title: 'Cross table',
            note: 'Points scored by the engine in the row against the engine in the column',
            columns: [R('#'), L('Engine'), ...rows.map((_, i) => R(String(i + 1)))],
            rows: rows.map((r, i) => [
                String(i + 1), r.name,
                ...rows.map((c) => {
                    if (c.path === r.path) return 'x';
                    const v = (r.vs || []).find((x) => x.path === c.path);
                    return v && v.games ? `${pts(v.points)}/${v.games}` : '';
                }),
            ]),
        });
    }

    // ---- gauntlet: the challenger against each opponent ----
    if (type === 'gauntlet' && st.gauntlet) {
        const g = st.gauntlet;
        tables.push({
            title: `${g.hero.name} against each opponent`,
            note: g.performance ? `Performance rating: ${Math.round(g.performance)}` : null,
            columns: [L('Opponent'), R('Rating'), R('Games'), R('Pts'), R('W'), R('D'), R('L'), R('Elo diff')],
            rows: [
                ...g.opponents.map((o) => [o.name, Number.isFinite(o.rating) ? String(Math.round(o.rating)) : '', String(o.games || 0), pts(o.points), String(o.wins), String(o.draws), String(o.losses), elo(o)]),
                ['Total', '', String(g.hero.played), pts(g.hero.points), String(g.hero.wins), String(g.hero.draws), String(g.hero.losses), elo(g.hero)],
            ],
        });
    }

    // ---- knockout: the matches ----
    if (type === 'elimination' || type === 'double_elimination') {
        const played = (snap.matches || []).filter((m) => m && m.a && m.b && !m.skipped && !(m.a.isBye && m.b.isBye) && !(m.isGrandFinalReset && !m.resetNeeded && m.status !== 'done'));
        tables.push({
            title: 'Matches',
            note: st.champion ? `Champion: ${st.champion.name}` : null,
            columns: [...(type === 'double_elimination' ? [L('Bracket')] : []), L('Round'), L('Engine'), R('Score'), L('Engine'), L('Winner')],
            rows: played.map((m) => {
                const bye = m.a.isBye || m.b.isBye;
                const score = bye ? 'bye' : m.games && m.games.length ? `${pts(m.points ? m.points.a : 0)} - ${pts(m.points ? m.points.b : 0)}` : '';
                const winner = m.status === 'done' && m.winner ? (m.winner === 'b' ? m.b.name : m.winner === 'a' ? m.a.name : '') : '';
                return [
                    ...(type === 'double_elimination' ? [m.isGrandFinal || m.isGrandFinalReset ? 'Final' : m.bracket === 'L' ? 'Losers' : 'Winners'] : []),
                    String(m.round || ''), m.a.isBye ? '(bye)' : m.a.name || '', score, m.b.isBye ? '(bye)' : m.b.name || '', winner,
                ];
            }),
        });
    }

    // ---- SPRT: the verdict ----
    if (type === 'sprt' && snap.sprt) {
        const s = snap.sprt;
        const verdict = s.result === 'H1' ? 'H1 accepted' : s.result === 'H0' ? 'H0 accepted' : s.result === 'limit' ? 'Game limit reached, no verdict' : 'Still running';
        const lower = Number.isFinite(s.lower) ? s.lower : Math.log(s.beta / (1 - s.alpha));
        const upper = Number.isFinite(s.upper) ? s.upper : Math.log((1 - s.beta) / s.alpha);
        const e = s.elo && typeof s.elo === 'object' ? elo(s.elo) : Number.isFinite(s.elo) ? String(Math.round(s.elo)) : '';
        tables.push({
            title: 'SPRT',
            columns: [L('Item'), L('Value')],
            rows: [
                ['Verdict', verdict],
                ['Hypotheses', `H0: gain <= ${s.elo0} Elo, H1: gain >= ${s.elo1} Elo`],
                ['Alpha / beta', `${s.alpha} / ${s.beta}`],
                ['LLR', `${(Number.isFinite(s.llr) ? s.llr : 0).toFixed(2)} (bounds ${lower.toFixed(2)} to ${upper.toFixed(2)})`],
                ...(e ? [['Elo difference', e]] : []),
            ],
        });
    }

    return { title, info, tables };
}

// ---- CSV: one block per table, a blank line between them ----
function csv(data) {
    const cell = (v) => (/[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const out = [cell(data.title)];
    data.info.forEach(([k, v]) => out.push(`${cell(k)},${cell(v)}`));
    for (const t of data.tables) {
        out.push('', cell(t.title));
        out.push(t.columns.map((c) => cell(c.label)).join(','));
        t.rows.forEach((r) => out.push(r.map(cell).join(',')));
    }
    // the BOM makes Excel read the file as UTF-8 (engine names with accents)
    return '\uFEFF' + out.join('\r\n') + '\r\n';
}

// ---- TXT: fixed-width columns ----
function txt(data) {
    const out = [data.title, '='.repeat(data.title.length), ''];
    const w = Math.max(...data.info.map(([k]) => k.length));
    data.info.forEach(([k, v]) => out.push(`${k.padEnd(w)}  ${v}`));
    for (const t of data.tables) {
        out.push('', t.title, '-'.repeat(t.title.length));
        const widths = t.columns.map((c, i) => Math.max(c.label.length, ...t.rows.map((r) => String(r[i] ?? '').length)));
        const line = (cells) => cells.map((v, i) => (t.columns[i].align === 'right' ? String(v ?? '').padStart(widths[i]) : String(v ?? '').padEnd(widths[i]))).join('  ').replace(/\s+$/, '');
        out.push(line(t.columns.map((c) => c.label)));
        out.push(widths.map((n) => '-'.repeat(n)).join('  '));
        t.rows.forEach((r) => out.push(line(r)));
        if (t.note) out.push('', t.note);
    }
    return out.join('\r\n') + '\r\n';
}

// ---- HTML: a page of its own, light or dark with the reader's system ----
function html(data) {
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const table = (t) => `
<h2>${esc(t.title)}</h2>
<div class="wrap"><table>
<thead><tr>${t.columns.map((c) => `<th class="${c.align}">${esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>
${t.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${t.columns[i].align}">${esc(v)}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table></div>${t.note ? `\n<p class="note">${esc(t.note)}</p>` : ''}`;
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title)}</title>
<style>
:root { --bg: #ffffff; --fg: #1a1a1a; --muted: #666; --line: #ddd; --head: #f3f3f3; --first: #fff8dc; }
@media (prefers-color-scheme: dark) { :root { --bg: #111417; --fg: #e8e8e8; --muted: #9aa0a6; --line: #2a2f35; --head: #1a1f24; --first: #2a2614; } }
body { background: var(--bg); color: var(--fg); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 24px 16px 48px; }
main { max-width: 980px; margin: 0 auto; }
h1 { font-size: 24px; margin: 0 0 12px; }
h2 { font-size: 17px; margin: 28px 0 8px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 16px; margin: 0; color: var(--muted); }
dt { font-weight: 600; } dd { margin: 0; color: var(--fg); }
.wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { padding: 6px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
th { background: var(--head); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
.left { text-align: left; } .right { text-align: right; }
.standings tbody tr:first-child td { background: var(--first); font-weight: 600; }
.note, footer { color: var(--muted); font-size: 13px; }
footer { margin-top: 32px; }
</style>
</head>
<body>
<main>
<h1>${esc(data.title)}</h1>
<dl>
${data.info.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('\n')}
</dl>
${data.tables.map((t, i) => (i === 0 ? table(t).replace('<div class="wrap">', '<div class="wrap standings">') : table(t))).join('\n')}
<footer>Made with Coliseum</footer>
</main>
</body>
</html>
`;
}

export const STANDINGS_FORMATS = [
    { id: 'csv', label: 'CSV', hint: 'for Excel and other spreadsheets', extension: 'csv', write: csv },
    { id: 'txt', label: 'TXT', hint: 'a plain text table', extension: 'txt', write: txt },
    { id: 'html', label: 'HTML', hint: 'a page for a browser or to print', extension: 'html', write: html },
];

/** The standings of an event as the text of a file. format: 'csv' | 'txt' | 'html'. */
export function exportStandings(snap, format, opts = {}) {
    const f = STANDINGS_FORMATS.find((x) => x.id === format) || STANDINGS_FORMATS[0];
    return f.write(standingsData(snap, opts));
}

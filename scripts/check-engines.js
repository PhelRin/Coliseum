// Starts every bundled engine once and asks it for a move (written by Claude). Result: engine-check.txt
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'engines');
const file = path.join(__dirname, '..', 'engine-check.txt');
const out = [];
const log = (s) => { out.push(s); fs.writeFileSync(file, out.join('\r\n') + '\r\n'); };
const exes = [];
const walk = (d, n) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (n < 3) walk(p, n + 1); } else if (/\.exe$/i.test(f)) exes.push(p); } };
walk(root, 0);
const ask = (exe) => new Promise((resolve) => {
    let buf = '', stage = 0, id = '', depth = '';
    const label = path.relative(root, exe);
    const p = spawn(exe, { cwd: path.dirname(exe) });
    const done = (m) => { clearTimeout(timer); log(`${m}  ${label}  ${id}  ${depth}`); try { p.stdin.write('quit\n'); } catch (e) {} setTimeout(() => { try { p.kill(); } catch (e) {} resolve(); }, 400); };
    const timer = setTimeout(() => done(`NO ANSWER (stage ${stage})`), 40000);
    p.on('error', (e) => { clearTimeout(timer); log(`COULD NOT START  ${label}  ${e.message}`); resolve(); });
    p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
        buf += d;
        const n = buf.match(/id name (.*)/); if (n) id = n[1].trim();
        if (stage === 0 && /uciok/.test(buf)) {
            stage = 1; buf = '';
            const v = /variant/i.test(label) ? 'setoption name UCI_Variant value atomic\n' : '';
            p.stdin.write(`${v}ucinewgame\nposition startpos moves e2e4\ngo movetime 700\n`);
        } else if (stage === 1) {
            const i = [...buf.matchAll(/^info .*?depth (\d+).*?nodes (\d+)/gm)].pop(); if (i) depth = `depth ${i[1]} nodes ${i[2]}`;
            const b = buf.match(/bestmove (\S+)/);
            if (b) { stage = 2; done(/^[a-h][1-8][a-h][1-8]/.test(b[1]) ? `OK ${b[1]}` : `BAD MOVE ${b[1]}`); }
        }
    });
    p.stdin.write('uci\n');
});
(async () => { for (const e of exes) await ask(e); log(`CHECKED ${exes.length} programs`); })();

// Lists the interface text in src/ that a translation does not have yet.
//
//   npm i --no-save @babel/parser@7 @babel/traverse@7
//   node scripts/i18n-extract.cjs cs        -> writes i18n-missing-cs.json
//
// It collects JSX text, text attributes, string literals and template literals that look like
// human text ({0}, {1}, ... stand for the values in a template). Some of what it finds is not
// shown to users (log messages and the like): those can be left out of a translation.
const fs = require('fs'), path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const root = require('path').resolve(__dirname, '..');
const langArg = process.argv[2];
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|tsx?)$/.test(f)) files.push(p); } })(path.join(root, 'src'));
const out = new Map(); // key -> {kind, files:Set}
const human = (s) => /[A-Za-z]{2,}/.test(s) && !/^[a-z0-9_\-.\/:#]+$/.test(s) && !/^(https?:|#|\.\/|[a-z-]+\s[a-z-]+$)/.test(s) || /^[A-Z][a-z]+$/.test(s);
const looksClass = (s) => /^[a-z0-9:\[\]\/.%_\s-]+$/.test(s) && /[-:]/.test(s);
const NOISE = /(\b(bg|text|border|shadow|rounded|flex|grid|px|py|gap|w|h|min|max|from|to|hover|font|drop|animate|cursor|transition|duration|inset)-|hsl\(|rgba?\(|calc\(|\.pgn$|^[rnbqkpRNBQKP1-8\/]+ [wb] |^\{\d\}$|solid )/;
const inConsole = (p) => !!p.findParent((q) => q.isCallExpression() && q.node.callee.type === 'MemberExpression' && q.node.callee.object.name === 'console');
const add = (k, kind, f) => { if (NOISE.test(k)) return; k = k.replace(/\s+/g, ' ').trim(); if (!k || k.length < 2 || !/[A-Za-z]/.test(k) || looksClass(k)) return; const e = out.get(k) || { kind, files: new Set() }; e.files.add(path.relative(root, f)); out.set(k, e); };
for (const f of files) {
  const code = fs.readFileSync(f, 'utf8');
  let ast; try { ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx'] }); } catch (e) { console.error('parse', f, e.message); continue; }
  traverse(ast, {
    JSXText(p) { const v = p.node.value; if (/[A-Za-z]/.test(v)) add(v, 'jsx', f); },
    StringLiteral(p) {
      const v = p.node.value; const par = p.parent;
      if (par.type === 'ImportDeclaration' || par.type === 'ExportAllDeclaration') return;
      if (par.type === 'JSXAttribute') { const n = par.name.name; if (['className', 'key', 'type', 'id', 'href', 'src', 'd', 'viewBox', 'fill', 'stroke', 'name', 'value', 'role', 'rel', 'target', 'accept', 'autoComplete', 'mode', 'size', 'variant'].includes(n)) return; }
      if (par.type === 'CallExpression' && par.callee && ['invoke', 'send', 'on', 'getItem', 'setItem', 'require', 'getStore', 'setStore', 'querySelector', 'addEventListener', 'removeEventListener', 'includes', 'startsWith', 'endsWith', 'split', 'join', 'replace', 'match', 'indexOf', 'setProperty', 'getPropertyValue', 'toLocaleString', 'toLocaleTimeString', 'toLocaleDateString'].includes(par.callee.property ? par.callee.property.name : par.callee.name)) return;
      if (par.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(par.operator)) return;
      if (par.type === 'SwitchCase') return;
      if (par.type === 'ObjectProperty' && par.key === p.node) return;
      if (par.type === 'MemberExpression') return;
      if (inConsole(p)) return;
      if (!human(v)) return;
      if (!/\s/.test(v) && !/^[A-Z]/.test(v)) return; // single lowercase words are mostly ids
      add(v, 'str', f);
    },
    TemplateLiteral(p) {
      if (inConsole(p)) return;
      const q = p.node.quasis.map((x) => x.value.cooked);
      const k = q.map((s, i) => s + (i < p.node.expressions.length ? `{${i}}` : '')).join('');
      if (!/[A-Za-z]{3,}/.test(q.join(' ')) || looksClass(q.join(' '))) return;
      if (/^\s*$/.test(q.join(''))) return;
      add(k, 'tpl', f);
    },
  });
}
const have = langArg ? JSON.parse(fs.readFileSync(path.join(root, 'src', 'i18n', `${langArg}.json`), 'utf8')) : {};
const missing = {};
for (const [k, v] of out.entries()) if (!(k in have)) missing[k] = [...v.files].join(', ');
const file = path.join(root, `i18n-missing-${langArg || 'all'}.json`);
fs.writeFileSync(file, JSON.stringify(missing, null, 1));
console.log(`${out.size} strings in the interface, ${Object.keys(missing).length} not in ${langArg || 'any'} translation -> ${file}`);

// Run by electron-builder once the app folder is complete: writes down which engines and books
// come with this version, so Coliseum can tell them from the ones people add.
const fs = require('fs');
const path = require('path');

function walk(dir, base = dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, base, out);
        else out.push(path.relative(base, p).split(path.sep).join('/'));
    }
    return out;
}

module.exports = async ({ appOutDir }) => {
    const list = { engines: walk(path.join(appOutDir, 'engines')), books: walk(path.join(appOutDir, 'books')) };
    if (!list.engines.length) throw new Error('No engines in the package');
    fs.writeFileSync(path.join(appOutDir, 'resources', 'bundled-files.json'), JSON.stringify(list));
    console.log(`  • bundled files   engines=${list.engines.length} books=${list.books.length}`);
};

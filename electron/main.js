const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const os = require('os');

let store;
(async () => {
    const { default: Store } = await import('electron-store');
    store = new Store();
})();

const { Arbiter } = require('./arbiter');
const { TournamentManager } = require('./tournament');
const { EloManager } = require('./elo-manager');
const { ConfigManager } = require('./config-manager');
const { Career } = require('./career');
const { EngineLogos } = require('./engine-logos');
const { EasRunner } = require('./eas');
const { TournamentArchive } = require('./tournament-archive');
const { fetchOnlineGames } = require('./online-games');
const { LinkedEngines, setLaunchResolver, samePath } = require('./linked-engines');
const engineProtocols = require('./engine-protocol');
const engineVariants = require('./engine-variants');
const engineNames = require('./engine-names');
const { EngineList, readManifest, isBundled, moveStrays } = require('./engine-list');
const rules = require('./rules.cjs');

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (require('electron-squirrel-startup')) {
    app.quit();
}

let mainWindow;
let arbiter;
let tournamentManager;
let eloManager;
let easRunner;
let configManager;
const career = new Career();
const engineLogos = new EngineLogos();
const engineList = new EngineList(); // the user's own names for engines, and hidden ones

const { isEngineFile, looksLikeEngine, isWin, ENGINE_HINT } = require('./engine-files');

// ---- Engine and book folders
// Engines and books you add go to the user data folder (%APPDATA%\\coliseum, ~/.config/coliseum):
// Linux packages are read-only, and an update on Windows replaces the whole program folder. The
// ones that come with Coliseum are next to the app. From source, both are the folders in the repo.
function bundledDir(name) {
    const cap = name[0].toUpperCase() + name.slice(1);
    const pathsToCheck = [
        path.join(process.cwd(), name),
        path.join(path.dirname(process.execPath), name),
        process.resourcesPath ? path.join(process.resourcesPath, name) : null,
        path.join(__dirname, '..', name),
        path.join(__dirname, '..', cap),
    ].filter(Boolean);
    return pathsToCheck.find((p) => fs.existsSync(p)) || null;
}

function userDir(name) {
    const separate = app.isPackaged;
    const dir = separate ? path.join(app.getPath('userData'), name) : bundledDir(name) || path.join(path.dirname(process.execPath), name);
    try {
        fs.mkdirSync(dir, { recursive: true });
    } catch (e) {
        console.error(`Could not create the ${name} folder:`, e.message);
    }
    return dir;
}

function dirsFor(name) {
    const out = [];
    const dirs = !isWin && app.isPackaged ? [userDir(name)] : [userDir(name), bundledDir(name)];
    for (const d of dirs) if (d && fs.existsSync(d) && !out.includes(d)) out.push(d);
    return out;
}

// Linux packages: the engines and books that come with Coliseum are copied to the user data
// folder, so they keep the same path from one start to the next (an AppImage is mounted at a
// new place every time, and engines are known by their path: ratings, options, career).
function installBundledFiles() {
    if (isWin || !app.isPackaged) return;
    // copied again after every update (a rebuilt engine can have the same size as the old one)
    const marker = path.join(app.getPath('userData'), '.bundled-version');
    let copied = null;
    try {
        copied = fs.readFileSync(marker, 'utf8').trim();
    } catch (e) { /* first start */ }
    const fresh = copied !== app.getVersion();
    for (const name of ['engines', 'books']) {
        // what came with the app sits next to its executable (never the current folder)
        const from = [path.join(path.dirname(process.execPath), name), process.resourcesPath && path.join(process.resourcesPath, name)].find((d) => d && fs.existsSync(d));
        if (!from) continue;
        const to = userDir(name);
        const copy = (src, dst) => {
            for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
                const s = path.join(src, entry.name);
                const d = path.join(dst, entry.name);
                try {
                    if (entry.isDirectory()) {
                        fs.mkdirSync(d, { recursive: true });
                        copy(s, d);
                    } else if (entry.isFile()) {
                        const st = fs.statSync(s);
                        const have = fs.existsSync(d) ? fs.statSync(d) : null;
                        if (!have || fresh || have.size !== st.size) {
                            fs.copyFileSync(s, d);
                            fs.chmodSync(d, st.mode | 0o200);
                        }
                    }
                } catch (e) {
                    console.error('[Setup] Could not copy', s, e.message);
                }
            }
        };
        try {
            copy(from, to);
        } catch (e) {
            console.error(`[Setup] Could not copy the bundled ${name}:`, e.message);
        }
    }
    try {
        fs.writeFileSync(marker, app.getVersion());
    } catch (e) { /* tried again next start */ }
}

// which engines came with Coliseum (null when running from source)
let manifest;
function isBuiltin(file) {
    if (manifest === undefined) manifest = app.isPackaged ? readManifest(process.resourcesPath) : null;
    if (!manifest) return false;
    // on Linux they run from the copy in the user data folder (see installBundledFiles)
    const dirs = [path.join(path.dirname(process.execPath), 'engines')];
    if (!isWin) dirs.push(userDir('engines'));
    return isBundled(file, dirs, manifest.engines);
}

// Windows: engines and books put in the program folder by hand (or by Coliseum before 5.2) are
// moved out of it before an update deletes them. Ratings, settings and logos follow.
function rescueStrays(moveKeys) {
    if (!isWin || !app.isPackaged) return;
    const names = readManifest(process.resourcesPath);
    if (!names) return;
    for (const name of ['engines', 'books']) {
        const from = path.join(path.dirname(process.execPath), name);
        const moved = moveStrays(from, userDir(name), names[name], (f) => (name === 'books' ? /\.bin$/i.test(f) : isEngineFile(f)));
        if (moved.length) console.log(`[Setup] Moved to your own ${name} folder:`, moved.map(([, b]) => b).join(', '));
        if (name === 'engines') moved.forEach(([a, b]) => moveKeys(a, b));
    }
}

// the opening-book folders (tournament book picker and Game Review)
function findBooksDir() {
    const dirs = dirsFor('books');
    return dirs.length ? dirs : null;
}

const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1000,
        minHeight: 680,
        backgroundColor: '#09090b',
        frame: false, // Custom titlebar
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false // Required for spawning child processes (Stockfish)
        },
        icon: path.join(__dirname, '../src/assets/icon.ico')
    });

    if (app.isPackaged) {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    } else {
        mainWindow.loadURL('http://localhost:5173');
        mainWindow.webContents.openDevTools();
    }

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        if (app.isPackaged) {
            setTimeout(() => {
                autoUpdater.checkForUpdatesAndNotify().catch(err => {
                    console.error("Initial update check failed:", err);
                });
            }, 3000);
        }
    });

    // Initialize Managers
    configManager = new ConfigManager(app.getPath('userData'));
    engineProtocols.init(app.getPath('userData'));
    engineVariants.init(app.getPath('userData'));
    engineNames.init(app.getPath('userData'));

    // Every arbiter (Quick Match, and each game slot of a tournament or an Elo estimation run)
    // records its finished games in the engines' career stats.
    const wireCareer = (a) => {
        // ratings and career records are for standard chess: variant games don't count towards them
        a.on('match-ended', (data) => {
            if (!data || !data.variant || data.variant === 'chess') career.recordGame(data);
        });
        return a;
    };
    arbiter = wireCareer(new Arbiter(mainWindow, configManager));
    const makeArbiter = (channel) => (slot) => wireCareer(new Arbiter(mainWindow, configManager, { slot, channel }));
    tournamentManager = new TournamentManager(mainWindow, makeArbiter('tournament-game'), null);
    eloManager = new EloManager(mainWindow, makeArbiter('elo-game'), career);

    // EAS Tool V6.0 by Stefan Pohl, shipped in the app's resources
    easRunner = new EasRunner(mainWindow, {
        sourceDir: app.isPackaged ? path.join(process.resourcesPath, 'eas') : path.join(__dirname, '..', 'eas'),
        dataDir: app.getPath('userData'),
    });
    ipcMain.handle('eas-info', () => easRunner.info());
    ipcMain.handle('eas-run', async (_, opts) => {
        try {
            let pgn = opts && opts.pgn;
            if (opts && opts.path) pgn = fs.readFileSync(opts.path, 'latin1');
            const report = await easRunner.run({ pgn, mode: opts && opts.mode, label: (opts && opts.label) || 'Games' });
            return { ok: true, report };
        } catch (e) {
            return { ok: false, error: e.message || String(e) };
        }
    });
    ipcMain.on('eas-cancel', () => easRunner.cancel());
    ipcMain.handle('eas-reports', () => easRunner.listReports());
    ipcMain.handle('eas-report', (_, id) => easRunner.getReport(id));
    ipcMain.handle('eas-delete-report', (_, id) => easRunner.deleteReport(id));

    // Linked engines run where they live. One with "run a copy" switched on runs from a snapshot
    // (a copy of its current build) so the original can be rebuilt while Coliseum uses it;
    // tournaments and Elo runs pin their own snapshot.
    const linkedEngines = new LinkedEngines(null, path.join(app.getPath('userData'), 'linked-engines'));
    tournamentManager.linked = linkedEngines;
    tournamentManager.dataDir = app.getPath('userData');
    eloManager.linked = linkedEngines;
    setLaunchResolver((p) => linkedEngines.snapshot(p), linkedEngines);

    let store;
    let onStoreReady = null;
    let tournamentArchive = null;
    import('electron-store').then((module) => {
        const Store = module.default;
        store = new Store();
        tournamentManager.store = store;
        linkedEngines.store = store;
        linkedEngines.upgrade(); // engines linked before 4.0.4 (see linked-engines.js)
        tournamentArchive = new TournamentArchive(store, path.join(app.getPath('userData'), 'tournaments'));
        career.realName = engineNames.nameOf;
        career.setStore(store);
        engineList.init(store);
        engineLogos.init(store, app.getPath('userData'), (p) => [engineList.aliasOf(p), engineNames.nameOf(p)]);
        rescueStrays((from, to) => {
            const inside = (p) => p === from || String(p).startsWith(from + path.sep);
            const paths = new Set([
                ...Object.keys(store.get('engineCareerStats') || {}), ...Object.keys(store.get('engineBaseRatings') || {}),
                ...Object.keys(store.get('engineLogos') || {}), ...Object.keys(configManager.options || {}),
                ...Object.keys(engineList.names()), ...engineList.hidden(),
            ]);
            [...paths].filter(inside).forEach((p) => moveEngineKeys(p, to + p.slice(from.length)));
        });
        // logos people put next to the engines that come with Coliseum survive the next update
        try {
            findEngines({ hidden: true }).filter((e) => e.builtin).forEach((e) => engineLogos.keep(e.path));
        } catch (e) {
            console.error('[Logos]', e);
        }
        // fill in error bars / migrate ratings from older versions
        try {
            career.recompute();
        } catch (e) {
            console.error('[Career] recompute failed:', e);
        }
        if (onStoreReady) onStoreReady();
    }).catch(console.error);

    // Keep every finished or stopped tournament for the Tactics Trainer
    tournamentManager.on('ended', (state) => {
        try {
            if (tournamentArchive) tournamentArchive.save(state, tournamentManager.getCombinedPgn());
        } catch (e) {
            console.error('[Archive] Could not save the tournament:', e);
        }
    });

    // --- IPC Handlers ---

    ipcMain.handle('list-tournament-archive', () => (tournamentArchive ? tournamentArchive.list() : []));
    ipcMain.handle('read-tournament-archive', (_, id) => (tournamentArchive ? tournamentArchive.read(id) : null));
    ipcMain.handle('delete-tournament-archive', (_, id) => (tournamentArchive ? tournamentArchive.remove(id) : false));

    // Recent games from Chess.com / Lichess for the Tactics Trainer
    ipcMain.handle('fetch-online-games', async (_, opts) => {
        try {
            return { ok: true, ...(await fetchOnlineGames(opts || {})) };
        } catch (e) {
            return { ok: false, error: e.message || String(e) };
        }
    });

    ipcMain.on('open-external', (_, url) => {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
            shell.openExternal(url);
        }
    });

    // Helper for recursive scan with depth limit to prevent UI lags
    const scanDir = (dir, fileList = [], depth = 0) => {
        if (depth > 3) return fileList;
        const files = fs.readdirSync(dir);
        files.forEach(file => {
            const filePath = path.join(dir, file);
            try {
                const stat = fs.statSync(filePath);
                if (stat.isDirectory()) {
                    scanDir(filePath, fileList, depth + 1);
                } else if (isEngineFile(filePath, stat)) {
                    fileList.push({
                        name: file, // Keep full name with extension for now to match previous behavior
                        path: filePath
                    });
                }
            } catch (e) {
                console.error("Error scanning file:", filePath, e);
            }
        });
        return fileList;
    };

    const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });

    const findEngines = ({ hidden = false } = {}) => {
        let found = [];
        for (const dir of dirsFor('engines')) {
            try {
                for (const e of scanDir(dir)) if (!found.some((f) => samePath(f.path, e.path))) found.push(e);
            } catch (e) {
                console.error('Engine scan failed:', dir, e);
            }
        }
        // linked engines that are still where they were linked from
        for (const e of linkedEngines.list()) {
            if (e.missing || found.some((f) => samePath(f.path, e.path))) continue;
            found.push({ name: e.name, path: e.path, linked: true, copy: e.copy });
        }
        // A to Z by name in every list and picker ("Stockfish 9" before "Stockfish 17")
        found.forEach((e) => { if (!e.linked && isBuiltin(e.path)) e.builtin = true; });
        const away = new Set(engineList.hidden());
        const aliasOf = (p) => engineList.aliasOf(p);
        const shown = engineNames.label(found.filter((e) => !away.has(e.path)), aliasOf);
        if (!hidden) return shown.sort(byName);
        const rest = engineNames.label(found.filter((e) => away.has(e.path)).map((e) => ({ ...e, hidden: true })), aliasOf);
        return [...shown, ...rest].sort(byName);
    };

    // Engines are shown under the name they give themselves. New and changed files are asked in
    // the background, one at a time, and the lists on screen are updated as the answers come in.
    let namingEngines = false;
    const nameEngines = async () => {
        if (namingEngines) return;
        if (arbiter.gameActive || tournamentManager.active || eloManager.active) return; // leave the CPU to the games
        namingEngines = true;
        try {
            for (const { path: p } of findEngines({ hidden: true })) {
                if (!engineNames.unknown(p)) continue;
                const answer = await engineNames.ask(p, configManager);
                if (!answer) continue;
                if (answer.name) career.syncName(p, answer.name, answer.previous, linkedEngines.isLinked(p));
                if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('engines-updated', findEngines());
            }
        } catch (e) {
            console.error('[Names]', e);
        } finally {
            namingEngines = false;
        }
    };
    onStoreReady = nameEngines;

    ipcMain.handle('scan-engines', async (_, opts) => {
        if (store) nameEngines();
        return findEngines({ hidden: !!(opts && opts.hidden) });
    });

    // a name of the user's own for an engine (empty: back to the engine's own), and hiding engines
    const listChanged = () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('engines-updated', findEngines());
    };
    ipcMain.handle('set-engine-name', (_, { path: p, name } = {}) => {
        const alias = engineList.setAlias(p, name);
        listChanged();
        return { alias, reported: engineNames.nameOf(p) };
    });
    ipcMain.handle('set-engine-hidden', (_, { path: p, hidden } = {}) => {
        const r = engineList.setHidden(p, hidden);
        listChanged();
        return r;
    });

    // everything known about an engine moves along when its file does
    const moveEngineKeys = (from, to) => {
        career.renameEngine(from, to);
        configManager.renameEngine(from, to);
        engineLogos.renameEngine(from, to);
        engineList.renameEngine(from, to);
    };

    // ---- Linked engines
    const engineFilters = process.platform === 'win32'
        ? [{ name: 'Engines', extensions: ['exe'] }]
        : [];
    ipcMain.handle('pick-engine-files', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            title: 'Add engine by path',
            buttonLabel: 'Link engine',
            properties: ['openFile', 'multiSelections'],
            filters: engineFilters,
        });
        return canceled ? [] : filePaths;
    });

    // a file is linked as it is; a folder links the engines directly inside it
    ipcMain.handle('link-engine', (_, srcPath) => {
        try {
            const stat = fs.statSync(srcPath);
            if (!stat.isDirectory()) return { ...linkedEngines.add(srcPath), linked: [srcPath] };
            const files = fs.readdirSync(srcPath)
                .map((f) => path.join(srcPath, f))
                .filter((f) => {
                    try {
                        return isEngineFile(f);
                    } catch (e) {
                        return false;
                    }
                });
            if (!files.length) return { success: false, error: `No engine (${ENGINE_HINT}) found directly inside that folder.` };
            files.forEach((f) => linkedEngines.add(f));
            return { success: true, linked: files };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });
    ipcMain.handle('unlink-engine', (_, enginePath) => linkedEngines.remove(enginePath));
    ipcMain.handle('relink-engine', (_, { oldPath, newPath } = {}) => linkedEngines.relink(oldPath, newPath, moveEngineKeys));
    ipcMain.handle('list-linked-engines', () => linkedEngines.list());
    // "run a copy" for an engine that is being developed (see linked-engines.js)
    ipcMain.handle('set-engine-copy', (_, { path: enginePath, copy } = {}) => linkedEngines.setCopy(enginePath, copy));

    ipcMain.handle('scan-books', () => {
        const fileList = [];
        for (const dir of dirsFor('books')) {
            try {
                for (const file of fs.readdirSync(dir)) {
                    if (file.toLowerCase().endsWith('.bin') && !fileList.some((b) => b.name === file)) fileList.push({ name: file, path: path.join(dir, file) });
                }
            } catch (e) {
                console.error('Book scan failed:', dir, e);
            }
        }
        return fileList.sort(byName);
    });

    ipcMain.handle('open-engines-folder', () => {
        shell.openPath(userDir('engines'));
    });

    ipcMain.handle('install-engine', async (_, srcPath) => {
        try {
            const stat = fs.statSync(srcPath);
            if (!stat.isDirectory() && !looksLikeEngine(srcPath)) {
                return { success: false, error: `Only engines (${ENGINE_HINT}) or folders can be installed.` };
            }
            const enginesPath = userDir('engines');

            const fileName = path.basename(srcPath);
            const destPath = path.join(enginesPath, fileName);

            if (stat.isDirectory()) {
                fs.cpSync(srcPath, destPath, { recursive: true });
            } else {
                fs.copyFileSync(srcPath, destPath);
                // Optional: Give executable permissions on Linux/macOS
                if (process.platform !== 'win32') fs.chmodSync(destPath, 0o755);
            }

            return { success: true, destPath };
        } catch (e) {
            console.error("Installation failed:", e);
            return { success: false, error: e.message };
        }
    });

    // ---- Opening books manager
    const isInBooksDir = (p) => dirsFor('books').some((d) => {
        const rel = path.relative(d, path.resolve(String(p || '')));
        return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    });
    const bookMoves = (file, fen) => {
        const { PolyglotFile } = require('./opening-book');
        const { Chess } = require('chess.js');
        const book = new PolyglotFile(file);
        const entries = book.lookup(fen);
        const total = entries.reduce((a, e) => a + e.weight, 0) || 1;
        const board = new Chess(fen);
        const merged = new Map();
        for (const e of entries) {
            const m = merged.get(e.uci) || { uci: e.uci, weight: 0 };
            m.weight += e.weight;
            merged.set(e.uci, m);
        }
        return {
            count: book.count,
            moves: [...merged.values()]
                .map((m) => {
                    let san = m.uci;
                    try {
                        const r = new Chess(board.fen()).move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
                        if (r) san = r.san;
                    } catch (e) { /* not legal here (a broken book entry) */ }
                    return { ...m, san, pct: (m.weight / total) * 100 };
                })
                .sort((a, b) => b.weight - a.weight),
        };
    };
    ipcMain.handle('book-info', (_, { path: file, fen } = {}) => {
        try {
            const st = fs.statSync(file);
            const { Chess } = require('chess.js');
            const r = bookMoves(file, fen || new Chess().fen());
            return { ok: true, size: st.size, modified: st.mtimeMs, entries: r.count, moves: r.moves, removable: isInBooksDir(file) };
        } catch (e) {
            return { ok: false, error: e.message };
        }
    });
    ipcMain.handle('remove-book', (_, file) => {
        // only books in Coliseum's own books folders can be deleted from the app
        if (!isInBooksDir(file) || !String(file).toLowerCase().endsWith('.bin')) return { success: false, error: 'That book is not in the books folder.' };
        try {
            fs.rmSync(file);
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });
    ipcMain.handle('open-books-folder', () => shell.openPath(userDir('books')));
    ipcMain.handle('pick-book-files', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            title: 'Add opening books',
            buttonLabel: 'Add',
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Polyglot books', extensions: ['bin'] }],
        });
        return canceled ? [] : filePaths;
    });

    ipcMain.handle('install-book', async (_, srcPath) => {
        try {
            if (!srcPath.toLowerCase().endsWith('.bin')) {
                return { success: false, error: 'Only .bin Polyglot books are supported.' };
            }

            const booksPath = userDir('books');

            const fileName = path.basename(srcPath);
            const destPath = path.join(booksPath, fileName);
            fs.copyFileSync(srcPath, destPath);

            return { success: true, destPath };
        } catch (e) {
            console.error("Book installation failed:", e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('dialog-open-file', async (_, options) => {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            properties: ['openFile'],
            filters: options.filters || []
        });
        if (canceled) return null;
        return filePaths[0];
    });

    ipcMain.handle('dialog-save-file', async (_, options) => {
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
            title: options.title || 'Save File',
            defaultPath: options.defaultPath,
            filters: options.filters || []
        });
        if (canceled) return null;
        return filePath;
    });

    ipcMain.handle('save-file-content', async (_, { filePath, content }) => {
        try {
            fs.writeFileSync(filePath, content, 'utf-8');
            return { success: true };
        } catch (e) {
            console.error("Failed to save file:", e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('get-store', (_, key) => store ? store.get(key) : null);
    ipcMain.handle('set-store', (_, { key, value }) => {
        if (!store) return true;
        if (key === 'engineCareerStats') {
            // an engine whose stats were reset (or removed) also loses its recorded games, so
            // the rating fit doesn't bring its old rating back
            const before = store.get('engineCareerStats') || {};
            const after = value || {};
            const reset = Object.keys(before).filter((p) => !after[p] || ((after[p].stats || {}).gameCount || 0) === 0 && ((before[p].stats || {}).gameCount || 0) > 0);
            if (reset.length) {
                const results = (store.get('gameResults') || []).filter((r) => !reset.includes(r.w) && !reset.includes(r.b));
                store.set('gameResults', results);
            }
            Object.values(after).forEach((e) => {
                if (e && reset.includes(e.path)) {
                    // back to its starting rating (the one set by hand, if there is one)
                    const set = career.getBaseRating(e.path);
                    e.baseRating = set === null ? 1500 : set;
                    e.rating = e.baseRating;
                    e.ratingError = null;
                }
            });
            store.set(key, after);
            career.recompute();
            return true;
        }
        store.set(key, value);
        return true;
    });
    // Archive: delete some games. `games` are { date, white, black } of the entries.
    ipcMain.handle('history-delete', (_, games) => {
        if (!store || !Array.isArray(games)) return 0;
        const id = (g) => `${g.date}|${g.white}|${g.black}`;
        const out = new Set(games.map(id));
        const all = store.get('matchHistory') || [];
        const left = all.filter((g) => !out.has(id(g)));
        store.set('matchHistory', left);
        return all.length - left.length;
    });
    ipcMain.handle('get-system-info', () => ({ cpus: os.cpus().length }));
    ipcMain.handle('career-set-anchor', (_, anchor) => career.setAnchor(anchor));
    // engine logos (see engine-logos.js)
    ipcMain.handle('engine-logos-get', (_, paths) => engineLogos.getMany(paths));
    ipcMain.handle('engine-logo-info', (_, enginePath) => engineLogos.info(enginePath));
    ipcMain.handle('engine-logo-pick', async (_, enginePath) => {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            title: 'Choose a logo',
            properties: ['openFile'],
            filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp', 'svg'] }],
        });
        if (canceled || !filePaths || !filePaths[0]) return { cancelled: true, ...engineLogos.info(enginePath) };
        try {
            return engineLogos.setFromFile(enginePath, filePaths[0]);
        } catch (e) {
            return { error: e.message, ...engineLogos.info(enginePath) };
        }
    });
    // logos by name: "Stockfish.png" in this folder is the logo of every Stockfish
    ipcMain.handle('open-logos-folder', () => shell.openPath(engineLogos.folder()));
    ipcMain.handle('engine-logo-remove', (_, enginePath) => engineLogos.remove(enginePath));
    ipcMain.handle('engine-logo-use-beside', (_, enginePath) => engineLogos.useBeside(enginePath));
    ipcMain.handle('career-get-base-rating', (_, enginePath) => career.getBaseRating(enginePath));
    ipcMain.handle('career-set-base-rating', (_, { path: enginePath, name, rating }) => career.setBaseRating(enginePath, name, rating));

    // Config Controls
    ipcMain.handle('get-engine-options', async (_, enginePath) => {
        return await configManager.fetchEngineOptions(enginePath);
    });
    // what the settings window shows besides the options (works for an engine that won't start)
    ipcMain.handle('get-engine-info', (_, enginePath) => ({
        linked: linkedEngines.isLinked(enginePath),
        copy: linkedEngines.copyWanted(enginePath),
        alias: engineList.aliasOf(enginePath),
        reported: engineNames.nameOf(enginePath),
    }));

    // which variants engines play: { path: ['chess', 'chess960', 'atomic', ...] }
    ipcMain.handle('engine-variants', (_, paths) => engineVariants.variantsOfAll(Array.isArray(paths) ? paths : [], configManager));

    // EPD / PGN opening files: how many openings, and the first one, for the setup screens
    ipcMain.handle('inspect-openings', (_, { file, plies, variant } = {}) => require('./opening-suite').inspect(file, { plies, variant }));

    // UCI / WinBoard: 'auto' (ask the engine), 'uci' or 'xboard'
    ipcMain.handle('set-engine-protocol', (_, { path: enginePath, mode } = {}) => engineProtocols.setMode(enginePath, mode));

    // `available`: the options the engine listed, so only the changed ones are kept
    ipcMain.handle('save-engine-options', async (_, { path, options, available }) => {
        if (Array.isArray(available)) return { success: true, saved: configManager.saveFromWindow(path, available, options) };
        configManager.updateOptions(path, options);
        return { success: true };
    });

    // 2. Match Controls (Arbiter)
    // a start position the user typed or set up: only passed on when it is one in the variant
    const validFen = (fen, variant) => {
        if (typeof fen !== 'string' || !fen.trim()) return undefined;
        return rules.validateFen(variant, fen.trim()) ? undefined : fen.trim();
    };

    ipcMain.on('start-match', (event, params) => {
        if (tournamentManager.active) return; // Don't interrupt tournament
        if (eloManager.active) eloManager.stop(); // Stop Elo if starting manual match
        // MatchSetup.jsx sends: { whitePath, blackPath, settings: { type, initial, inc } }
        // settings: { type: 'blitz', initial: ms, inc: ms }

        const settings = {
            whiteTimeControl: params.settings.whiteTimeControl,
            blackTimeControl: params.settings.blackTimeControl,
            initial: params.settings.initial,
            inc: params.settings.inc,
            whiteBook: params.settings.whiteBook,
            blackBook: params.settings.blackBook,
            variant: rules.isVariantId(params.settings.variant) ? params.settings.variant : 'chess',
            // Play tab and Quick Match: start from a custom position, if it is one in this variant
            startFen: validFen(params.settings.startFen, params.settings.variant)
        };

        // If it was 'minutes' type from Tournament (different path), handle it?
        // Tournament sends: { timeControl: { value, type }, increment: ... }
        // But this handler is used by Custom Match (MatchSetup.jsx).
        // Tournament uses 'start-tournament' handler usually?
        // Wait, does Tournament use 'start-match' for individual games? 
        // No, TournamentManager calls arbiter.startMatch directly.
        // So this IPC is ONLY for Custom Match.

        // the names the engines have in the list, once they are known (else what they report)
        const list = findEngines({ hidden: true });
        const nameFor = (p) => {
            const e = p !== 'manual' && (engineList.aliasOf(p) || engineNames.nameOf(p)) && list.find((x) => x.path === p);
            return e ? e.name : undefined;
        };
        settings.meta = { whiteName: nameFor(params.whitePath), blackName: nameFor(params.blackPath) };

        arbiter.startMatch(params.whitePath, params.blackPath, settings);
    });

    ipcMain.on('stop-match', () => {
        arbiter.stopMatch();
    });

    ipcMain.on('manual-move', (_, move) => {
        arbiter.makeManualMove(move);
    });


    // 3. Tournament Controls
    ipcMain.handle('has-saved-tournament', () => {
        if (!store) return null;
        return store.get('savedTournament') || null;
    });

    ipcMain.on('resume-tournament', () => {
        if (!store) return;
        const savedState = store.get('savedTournament');
        if (savedState) {
            if (eloManager.active) eloManager.stop();
            tournamentManager.resumeTournament(savedState);
        }
    });

    ipcMain.on('clear-saved-tournament', () => {
        if (store) store.delete('savedTournament');
    });

    ipcMain.on('start-tournament', (event, config) => {
        if (eloManager.active) eloManager.stop();
        if (store) store.delete('savedTournament'); // Clear any old state just in case
        tournamentManager.startTournament(config);
    });

    ipcMain.on('stop-tournament', () => {
        tournamentManager.stopTournament();
    });

    ipcMain.handle('get-tournament-state', () => {
        if (!tournamentManager.state) return null;
        return { active: tournamentManager.active, ...tournamentManager.snapshot() };
    });

    ipcMain.handle('get-tournament-pgn', () => {
        return tournamentManager.getCombinedPgn();
    });

    // 3.5 Presets Controls
    ipcMain.handle('get-presets', () => {
        if (!store) return [];
        return store.get('presets') || [];
    });

    ipcMain.handle('save-preset', (_, preset) => {
        if (!store) return false;
        const presets = store.get('presets') || [];
        const existingIdx = presets.findIndex(p => p.name === preset.name && p.type === preset.type);
        if (existingIdx >= 0) {
            presets[existingIdx] = preset;
        } else {
            presets.push(preset);
        }
        store.set('presets', presets);
        return true;
    });

    ipcMain.handle('delete-preset', (_, { name, type }) => {
        if (!store) return false;
        const presets = store.get('presets') || [];
        const filtered = presets.filter(p => !(p.name === name && p.type === type));
        store.set('presets', filtered);
        return true;
    });

    // 4. Audio Settings
    ipcMain.handle('get-audio-settings', () => {
        if (!store) return { enabled: true, volume: 1.0 }; // Default if store is not available
        return store.get('audio', { enabled: true, volume: 1.0 });
    });

    ipcMain.handle('save-audio-settings', (_, settings) => {
        if (!store) return false;
        store.set('audio', settings);
        return true;
    });

    // 4. Elo Estimation Controls
    ipcMain.on('elo-start', (_, config) => {
        if (tournamentManager.active) tournamentManager.stopTournament();
        if (arbiter.gameActive) arbiter.stopMatch();
        eloManager.start(config || {});
    });

    ipcMain.on('elo-stop', () => {
        eloManager.stop();
    });

    ipcMain.on('elo-get-status', () => {
        eloManager.sendStatus();
    });

    // 5. Game Analysis Controls
    const { AnalysisManager } = require('./analysis-manager');
    const analysisManager = new AnalysisManager(mainWindow, configManager);

    ipcMain.handle('analysis-start', async (_, { enginePath, fen, multiPV }) => {
        // Stop conflicts
        if (tournamentManager.active) tournamentManager.stopTournament();
        if (arbiter.gameActive) arbiter.stopMatch();
        if (eloManager.active) eloManager.stop();

        const info = await analysisManager.start(enginePath, { multiPV: multiPV || 3 });
        if (fen) analysisManager.updatePosition(fen);
        return { success: analysisManager.active, multiPV: info?.multiPV || 1 };
    });

    ipcMain.on('analysis-stop', () => {
        analysisManager.stop();
    });

    ipcMain.on('analysis-update-position', (_, fen) => {
        analysisManager.updatePosition(fen);
    });

    // 6. Puzzle Generator Controls
    const { PuzzleGenerator } = require('./puzzle-generator');
    const puzzleGenerator = new PuzzleGenerator(mainWindow, configManager);

    ipcMain.on('puzzle-gen-start', (event, { enginePath, pgnText, settings }) => {
        // Stop conflicts
        if (tournamentManager.active) tournamentManager.stopTournament();
        if (arbiter.gameActive) arbiter.stopMatch();
        if (eloManager.active) eloManager.stop();
        if (analysisManager.active) analysisManager.stop();

        puzzleGenerator.start(enginePath, pgnText, settings);
    });

    ipcMain.on('puzzle-gen-stop', () => {
        puzzleGenerator.stop();
    });

    // 7. Game Review Controls
    const { GameReviewer } = require('./game-review');
    const gameReviewer = new GameReviewer(mainWindow, configManager, findBooksDir);

    ipcMain.on('game-review-start', (event, { enginePath, pgnText, scanSpeed }) => {
        // Stop conflicts
        if (tournamentManager.active) tournamentManager.stopTournament();
        if (arbiter.gameActive) arbiter.stopMatch();
        if (eloManager.active) eloManager.stop();
        if (analysisManager.active) analysisManager.stop();
        if (puzzleGenerator.isScanning) puzzleGenerator.stop();

        gameReviewer.start(enginePath, pgnText, scanSpeed);
    });

    ipcMain.on('game-review-stop', () => {
        gameReviewer.stop();
    });

    // 8. Tactics Trainer engine (checks alternative solutions & plays replies)
    const { EngineEvaluator } = require('./engine-evaluator');
    let trainerEngine = null;
    let trainerEnginePath = null;
    let trainerEngineInit = null;

    const ensureTrainerEngine = async (enginePath) => {
        if (trainerEngine && trainerEnginePath === enginePath) {
            await trainerEngineInit;
            return trainerEngine;
        }
        if (trainerEngine) trainerEngine.stop();
        trainerEngine = new EngineEvaluator('TrainerEngine', configManager);
        trainerEnginePath = enginePath;
        trainerEngineInit = trainerEngine.init(enginePath, { multiPV: 1 });
        await trainerEngineInit;
        return trainerEngine;
    };

    ipcMain.handle('puzzle-engine-eval', async (_, { enginePath, fen, movetime, multiPV }) => {
        try {
            if (!enginePath || !fen) return null;
            const ev = await ensureTrainerEngine(enginePath);
            const res = await ev.evaluate(fen, { movetime: Math.min(3000, Math.max(100, movetime || 500)), multiPV: multiPV || 1 });
            if (!res) return null;
            return { bestMove: res.bestMove, score: res.score, pv: res.pv, lines: res.lines, depth: res.depth };
        } catch (e) {
            console.error('[Trainer] engine eval failed:', e.message);
            if (trainerEngine) trainerEngine.stop();
            trainerEngine = null;
            trainerEnginePath = null;
            return null;
        }
    });

    ipcMain.on('puzzle-engine-stop', () => {
        if (trainerEngine) trainerEngine.stop();
        trainerEngine = null;
        trainerEnginePath = null;
    });

    // Make sure no analysis engine processes are left running after the app closes
    app.once('before-quit', () => {
        try { analysisManager.stop(); } catch (e) { /* ignore */ }
        try { gameReviewer.stop(); } catch (e) { /* ignore */ }
        try { puzzleGenerator.stop(); } catch (e) { /* ignore */ }
        try { if (trainerEngine) trainerEngine.stop(); } catch (e) { /* ignore */ }
        try { if (easRunner) easRunner.cancel('The app was closed.'); } catch (e) { /* ignore */ }
    });


    // Window Controls
    ipcMain.on('window-minimize', () => mainWindow.minimize());
    ipcMain.on('window-maximize', () => {
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
    });
    ipcMain.on('window-close', () => mainWindow.close());

    // Initialize Auto-Updater
    initAutoUpdater();
};

function initAutoUpdater() {
    autoUpdater.autoDownload = true;

    autoUpdater.on('update-available', (info) => {
        if (mainWindow) {
            mainWindow.webContents.send('update-available', info);
        }
    });

    autoUpdater.on('download-progress', (progressObj) => {
        if (mainWindow) {
            mainWindow.webContents.send('update-download-progress', progressObj);
        }
    });

    autoUpdater.on('update-downloaded', (info) => {
        if (mainWindow) {
            mainWindow.webContents.send('update-downloaded', info);
        }
    });

    autoUpdater.on('error', (err) => {
        if (mainWindow) {
            mainWindow.webContents.send('update-error', err.message || err);
        }
    });

    ipcMain.on('check-for-updates', () => {
        if (app.isPackaged) {
            autoUpdater.checkForUpdatesAndNotify().catch(err => {
                console.error("Failed to check for updates:", err);
            });
        } else {
            console.log("[AutoUpdater] Skipped update check in development mode.");
        }
    });

    ipcMain.on('restart-and-install', () => {
        autoUpdater.quitAndInstall();
    });
}

app.whenReady().then(() => {
    installBundledFiles();
    createWindow();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

// Languages for the Coliseum window.
//
// The interface is written in English, and a translation is a dictionary from the English text
// to the translated text (src/i18n/<code>.json). Rather than wrapping every string in the code,
// the window's text is translated as it appears: text, tooltips and placeholders that match a
// dictionary entry are swapped, and swapped back when the language changes. Text that is not in
// the dictionary (engine names, moves, PGN, numbers) is left alone, so a missing entry just shows
// the English. Entries with {0}, {1}, ... stand for text built around a value ("{0} wins").
//
// See docs/TRANSLATING.md for adding a language.

import cs from './cs.json';

export const LANGUAGES = {
    en: { label: 'English', dict: null },
    cs: { label: 'Čeština', dict: cs, note: 'Strojově připravený překlad, který kontrolují čeští uživatelé. Opravy jsou vítány na GitHubu.' },
};

const KEY = 'language';
const ATTRS = ['title', 'placeholder', 'aria-label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'PRE', 'CODE', 'NOSCRIPT']);

let lang = 'en';
let exact = new Map();
let patterns = [];
const textState = new WeakMap(); // text node -> { en, shown }
const attrState = new WeakMap(); // element -> { [attr]: { en, shown } }
const listeners = new Set();
let observer = null;

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function build(dict) {
    exact = new Map();
    patterns = [];
    if (!dict) return;
    for (const [k, v] of Object.entries(dict)) {
        if (!v) continue;
        if (/\{\d\}/.test(k)) {
            const parts = k.split(/(\{\d\})/);
            const order = [];
            const src = parts.map((p) => {
                const m = /^\{(\d)\}$/.exec(p);
                if (m) {
                    order.push(Number(m[1]));
                    return '(.+?)';
                }
                return escapeRe(p);
            }).join('');
            patterns.push({ re: new RegExp('^' + src + '$', 's'), order, value: v, head: parts[0] });
        } else {
            exact.set(norm(k), v);
        }
    }
    // the most specific (longest literal text) first
    patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}

// translate one string; returns it unchanged when there is no entry
export function translate(s) {
    if (lang === 'en' || !s || !/[A-Za-z]/.test(s)) return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const core = norm(m[2]);
    if (!core) return s;
    let hit = exact.get(core);
    if (hit === undefined) {
        for (const p of patterns) {
            if (p.head && !core.startsWith(p.head)) continue;
            const r = p.re.exec(core);
            if (!r) continue;
            const vals = {};
            p.order.forEach((n, i) => (vals[n] = r[i + 1]));
            hit = p.value.replace(/\{(\d)\}/g, (_, n) => (vals[n] !== undefined ? translate(vals[n]) : ''));
            break;
        }
    }
    return hit === undefined ? s : m[1] + hit + m[3];
}

function skipped(node) {
    for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
        if (SKIP.has(el.tagName) || el.isContentEditable || (el.dataset && el.dataset.noI18n !== undefined)) return true;
    }
    return false;
}

function doText(node) {
    const st = textState.get(node);
    const cur = node.nodeValue;
    let en;
    if (st && cur === st.shown) en = st.en; // ours: translate the original again
    else en = cur; // new text from the app
    const shown = translate(en);
    if (shown !== en || st) textState.set(node, { en, shown });
    if (shown !== cur) node.nodeValue = shown;
}

function doAttrs(el) {
    let st = attrState.get(el);
    for (const a of ATTRS) {
        if (!el.hasAttribute(a)) continue;
        const cur = el.getAttribute(a);
        const prev = st && st[a];
        const en = prev && cur === prev.shown ? prev.en : cur;
        const shown = translate(en);
        if (shown !== en || prev) {
            st = st || {};
            st[a] = { en, shown };
            attrState.set(el, st);
        }
        if (shown !== cur) el.setAttribute(a, shown);
    }
}

function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) {
        if (!skipped(root)) doText(root);
        return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && skipped(root)) return;
    if (root.nodeType === 1) doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.tagName) || n.isContentEditable || n.dataset.noI18n !== undefined) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n = tw.nextNode();
    while (n) {
        if (n.nodeType === 3) doText(n);
        else doAttrs(n);
        n = tw.nextNode();
    }
}

function startObserver() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver((records) => {
        for (const r of records) {
            if (r.type === 'characterData') {
                if (!skipped(r.target)) doText(r.target);
            } else if (r.type === 'attributes') {
                if (!skipped(r.target)) doAttrs(r.target);
            } else {
                r.addedNodes.forEach((n) => walk(n));
            }
        }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

function apply(code) {
    lang = LANGUAGES[code] ? code : 'en';
    build(LANGUAGES[lang].dict);
    document.documentElement.lang = lang;
    if (document.body) walk(document.body);
    listeners.forEach((l) => l());
}

export function getLanguage() {
    return lang;
}

export function setLanguage(code) {
    apply(code);
    try {
        localStorage.setItem(KEY, lang);
    } catch (e) { /* not available */ }
    if (window.electronAPI && window.electronAPI.setStore) window.electronAPI.setStore(KEY, lang).catch(() => {});
}

export function subscribeLanguage(l) {
    listeners.add(l);
    return () => listeners.delete(l);
}

// on start: the language this window remembers (or the system's, the first time), then the
// one in the app store; questions in pop-up dialogs are translated too
export function initI18n() {
    let saved = null;
    try {
        saved = localStorage.getItem(KEY);
    } catch (e) { /* not available */ }
    const system = (navigator.language || 'en').slice(0, 2).toLowerCase();
    lang = LANGUAGES[saved] ? saved : LANGUAGES[system] ? system : 'en';
    build(LANGUAGES[lang].dict);
    document.documentElement.lang = lang;
    const go = () => {
        walk(document.body);
        startObserver();
    };
    if (document.body) go();
    else document.addEventListener('DOMContentLoaded', go);
    for (const fn of ['confirm', 'alert', 'prompt']) {
        const orig = window[fn];
        if (typeof orig === 'function') window[fn] = (msg, ...rest) => orig.call(window, translate(String(msg ?? '')), ...rest);
    }
    if (window.electronAPI && window.electronAPI.getStore) {
        window.electronAPI.getStore(KEY).then((s) => {
            if (s && LANGUAGES[s] && s !== lang) {
                apply(s);
                try {
                    localStorage.setItem(KEY, s);
                } catch (e) { /* not available */ }
            }
        }).catch(() => {});
    }
}

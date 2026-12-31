import React, { useEffect, useSyncExternalStore } from 'react';

// Engine logos (see electron/engine-logos.js). Asked for once per engine path, in batches, and
// kept here; the engine's settings window updates an entry when its logo changes.

const urls = new Map(); // path -> data URL, or null for "no logo"
const pending = new Set();
const listeners = new Set();
let version = 0;
let timer = null;

function changed() {
    version += 1;
    listeners.forEach((l) => l());
}

async function flush() {
    timer = null;
    const list = [...pending];
    pending.clear();
    if (!list.length) return;
    let got = {};
    try {
        got = (window.electronAPI && (await window.electronAPI.invoke('engine-logos-get', list))) || {};
    } catch (e) {
        got = {};
    }
    list.forEach((p) => urls.set(p, got[p] || null));
    changed();
}

function request(path) {
    if (!path || urls.has(path) || pending.has(path)) return;
    pending.add(path);
    if (!timer) timer = setTimeout(flush, 30);
}

function subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
}

/** The settings window calls this after the logo of an engine changed. */
export function setEngineLogo(path, url) {
    if (!path) return;
    urls.set(path, url || null);
    changed();
}

/** Look again for the logos already asked for (images may have been added to the logos folder). */
export function refreshLogos() {
    urls.forEach((_, p) => pending.add(p));
    if (pending.size && !timer) timer = setTimeout(flush, 30);
}

/** The logo of an engine (a data URL), or null. */
export function useEngineLogo(path) {
    useSyncExternalStore(subscribe, () => version);
    useEffect(() => {
        request(path);
    }, [path]);
    return path ? urls.get(path) || null : null;
}

/**
 * An engine's logo, or nothing when it has none. `height` is in pixels; wide logos (Arena's are
 * 100 x 50) keep their shape up to `maxWidth`.
 */
export function EngineLogo({ path, height = 18, maxWidth, className = '', title }) {
    const url = useEngineLogo(path);
    if (!url) return null;
    return (
        <img
            src={url}
            alt=""
            title={title}
            draggable={false}
            className={`shrink-0 object-contain rounded-[3px] ${className}`}
            style={{ height, width: 'auto', maxWidth: maxWidth || height * 3 }}
        />
    );
}

/** For a square tile: the logo, or the engine's first two letters when it has none. */
export function LogoOrInitials({ path, name, size = 40 }) {
    const url = useEngineLogo(path);
    if (url) return <img src={url} alt="" draggable={false} className="object-contain rounded-md" style={{ maxWidth: size, maxHeight: size }} />;
    return <>{String(name || '?').substring(0, 2).toUpperCase()}</>;
}

// The engine list changes while a screen is open: engines are asked for their names in the
// background (see electron/engine-names.js), and each answer sends the list again.

/** Calls cb(list) whenever the engine list was updated. Returns a function that stops it. */
export function onEnginesUpdated(cb) {
    const off = window.electronAPI && window.electronAPI.on && window.electronAPI.on('engines-updated', (list) => cb(list || []));
    return () => off && off();
}

/** The chosen engine as it is in the new list (same file, maybe another name). */
export const sameEngine = (list) => (chosen) => (chosen && list.find((e) => e.path === chosen.path)) || chosen;

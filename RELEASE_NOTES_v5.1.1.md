## Coliseum v5.1.1

**Engine names and ratings**

- Engines are now shown under the name they give themselves, on every screen. After an update, an engine could keep the name of the version before it: AggroChess 5.2 was still listed as "AggroChess 4.5.0".
- A new version of an engine starts with a fresh rating instead of carrying on with the old version's. The old results aren't lost: they stay with the version that played them, under Stats → Earlier versions. If you put the old version back, its rating comes back with it. Engines you linked by path keep one record, since those are often your own builds.
- Two engines with the same name also show their file name, so you can tell them apart.
- The "Most games" sorting in the engine list works now.

**Bundled engines**

- **Windows:** CT800 shows up in the engine list. It was installed, but sat one folder deeper than Coliseum looked. The same goes for your own engines in deeper folders.
- **Linux:** Fairy-Stockfish no longer depends on your system's libraries, so it should also start on older systems such as Ubuntu 22.04 and Debian 12, where it couldn't before. It's a little faster too.

The first start after the update asks each engine for its name once, which takes a few seconds in the background.

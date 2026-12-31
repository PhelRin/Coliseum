## Coliseum v5.2.0

Everything in this version was suggested by ApolloM1 in [#14](https://github.com/PhelRin/Coliseum/issues/14).

**Engines**

- **Your own names.** Configure → Display name sets the name an engine is shown under, in every list, on the board, in tournaments and in PGNs. Leave it empty to go back to the engine's own name. Ratings and settings stay as they are.
- **Hide engines you don't use.** The eye button takes an engine out of every list and picker. The Hidden filter brings it back, with its rating and settings.
- **Built-in engines are marked**, and you can list only those or only your own. If you have the same engine as a built-in one, the built-in one says so in its name.
- **Logos that survive updates.** Put images in the new logos folder (Configure → Logos folder) named after the engine: `Stockfish 19.png`, or `Stockfish.png` for every version. Logos lying next to a built-in engine are copied there by themselves.

**Archive**

- Delete single games, or everything the current filter shows.
- Export all games, or only the ones shown, as one PGN file.
- New filter for how a game ended, so games lost on time, by an illegal move or by a crash are quick to find.
- Newest games come first, engines show their real names, and the archive keeps 500 games instead of 100.

**Windows: your engines and books have their own folder now**

Updates on Windows replace Coliseum's program folder, and that included engines, books and logos you had put in there. From this version on they are kept in `%APPDATA%\coliseum`, where updates don't touch them ("Open Directory" takes you there).

⚠️ **Before you update to 5.2.0:** the version you have now still clears the program folder one last time. If you added engines, books or logos inside Coliseum's own `engines` or `books` folder, copy them somewhere else first, and put them in the new folder afterwards. Linked engines and logos you picked with "Choose image" are not affected.

## Coliseum v4.1.0

### New
- **Single-game Swiss.** A Swiss tournament can now play one game per pairing instead of a 2-game match (Games per pairing: 1 game). Every game gets a new opening, rematches are still avoided, and colours are balanced over the rounds: an engine gets the colour it has had less often, never the same colour three games running, and never two more games with one colour than the other when the pairing allows it. A bye is worth a won game. The 2-game match stays the default.
- **Czech, and room for more languages.** Settings → Language switches the window between English and Čeština, straight away and without a restart. On a Czech system Coliseum starts in Czech. Engine names, moves, PGN and engine output are never translated. The Czech text is a first draft and corrections are welcome; adding another language is one JSON file (see docs/TRANSLATING.md).
- **AggroChess 4.7.0** now comes with Coliseum (it was 4.5). With more than one thread its second looks at sacrifices and at lost endgames now use every thread too (see the AggroChess 4.6 and 4.7 release notes for everything else).

### Notes
- Swiss tournaments saved by earlier versions resume as 2-game matches, as they were started.
- Open/save dialogs from Windows itself still show their titles in English.

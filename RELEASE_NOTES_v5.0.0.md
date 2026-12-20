## Coliseum v5.0.0

Coliseum now runs engine games in Chess960 and seven chess variants, and the sidebar is split into an Engines section and a Learn section.

### New: Chess960 and variants
- **Nine games.** Standard, Chess960, Crazyhouse, Atomic, Horde, Antichess, King of the Hill, Three-check and Racing Kings. Pick the game at the top of the Tournament or Quick Match setup. Every tournament format works in every game: gauntlet, round robin, Swiss, knockout, double knockout and SPRT.
- **Coliseum referees the variant itself.** It checks every move by the variant's rules and ends the game on the variant's own win condition (king exploded, horde destroyed, three checks, king in the centre, king on the eighth rank, all pieces lost). PGN files carry the `[Variant]` tag and the start position.
- **Engine support is checked first.** Coliseum asks each engine which games it plays (`UCI_Variant` and `UCI_Chess960` for UCI engines, the `variants` feature for WinBoard engines). The engine's settings window lists them under "Plays", the setup screens mark engines that can't play the chosen game, and an event won't start with one of those. Fairy-Stockfish plays all nine.
- **Openings for every game.** Chess960 gets a random start position per pairing, played twice with colours swapped. Each other variant has its own built-in set of 50 balanced positions, and EPD or PGN opening files work in any variant.
- **Boards that show the variant.** Live boards, Quick Match and the archive show Crazyhouse pockets and Three-check counters. In Quick Match you can play a variant yourself, including dropping Crazyhouse pieces by click or drag.
- **A replay window for variant games.** Opening a variant game from the Archive replays it move by move with the right rules. (Game Analysis still reviews standard chess.)

### New: Engines and Learn sections
- The sidebar now has two labelled sections. **Engines**: Tournament, Quick Match, Elo Estimation, Aggressiveness, Archive, Twitch, Engines & Books. **Learn**: Play, Game Analysis, Tactics Trainer, Board Editor.
- Customize still lets you reorder and hide tabs. A tab stays in its own section, and an order you saved before is kept.

### Bundled engines
- **Fairy-Stockfish** now comes with Coliseum, so every variant works straight after installing. It is built from the newest Fairy-Stockfish source (4 December 2026), since its last tagged release dates from 2021.
- **AggroChess 5.0.0** replaces 4.7.0.
- **Stockfish 19**, the current release.

### Changed
- **Coliseum is now GPL-3.0-or-later.** The rules of the variants come from chessops, the GPL library behind Lichess, so Coliseum moves from MIT to the GPL. Nothing changes for using it: it stays free and open source.
- An engine's `UCI_Variant` and `UCI_Chess960` options no longer appear among its settings. Coliseum sets them before each game.

### Notes
- Ratings, career records, Elo Estimation and the aggressiveness score count standard chess only. Variant and Chess960 games never change an engine's rating.
- Polyglot opening books are used in standard chess only.
- Chess960 castling is sent to UCI engines as king-takes-rook, and to WinBoard engines as O-O / O-O-O.
- The variant opening sets are a few quiet random moves from each start, kept only when Fairy-Stockfish scored them close to the start position at depth 14.
- Czech covers the new screens too.

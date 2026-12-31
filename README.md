<p align="center"><img src="docs/logo.jpg" alt="Coliseum" width="320"></p>

# Coliseum

Coliseum is a chess engine GUI for Windows and Linux, built to host, manage, test and watch chess engine tournaments, in standard chess, Chess960 and seven chess variants. It is designed to be much simpler and easier to use than legacy tools like Arena Chess GUI.

If you want to test engines, run automated tournaments, measure how strong an engine really is, or analyze games without dealing with clunky layouts and outdated configuration menus, Coliseum is a modern alternative.

![Eight engine games running at once in a round robin](docs/screenshots/tournament.png)

## Features

The sidebar has two sections. **Engines** holds everything for running and testing engines: tournaments, Quick Match, Elo estimation, aggressiveness, the archive, the Twitch watch party and your engines and books. **Learn** holds everything for your own chess: playing an engine, game analysis, the tactics trainer and the board editor.

### Engine Tournaments
Run automated tournaments between any number of UCI or WinBoard chess engines. Every tournament is played in **matches**: two games from the same opening, one with each engine as White, so neither engine gets the luckier colour or opening.

- **Gauntlet**: one main engine plays every opponent as many matches as you choose. For example, 2 opponents x 1 match = 2 matches = 4 games. Ideal for testing a new version of your engine against a field.
- **Round Robin**: everyone plays everyone, with a full standings table and cross table.
- **Swiss**: a set number of rounds, pairing engines on similar scores without rematches. Each pairing plays a 2-game match, or a single game with colours balanced over the rounds. Ties are split by Buchholz, then Sonneborn-Berger.
- **Knockout** and **Double Knockout**: a level match goes to two more 2-game tiebreaks, then sudden-death games, so a draw never decides who goes through.
- **SPRT Test**: is a new build of your engine stronger? Two engines play game pairs until a sequential probability ratio test accepts H0 or H1, the way Fishtest and OpenBench test engines (see below).

Games can use a clock (bullet, blitz, rapid or your own), a fixed time per move, a fixed search depth or a fixed number of nodes. Start them from a built-in set of 50 balanced openings, an EPD or PGN opening suite (such as the 8-move or UHO suites, in order or shuffled), your own Polyglot opening book, or the normal starting position. Adjudication ends games that are already decided: a resign rule when both engines agree a side is lost, a draw rule when both scores stay near zero, and an optional move limit. Several games can run at once (Coliseum suggests a safe number for your CPU). Unfinished tournaments can be resumed later, and the whole event exports as one PGN with full headers. The **Standings** button saves the final table as CSV, TXT or HTML, with the tiebreaks, the cross table of a round robin, the per-opponent scores of a gauntlet, the matches of a knockout or the verdict of an SPRT test.

### Chess960 and Variants
Tournaments, SPRT tests and Quick Match can be played in any of these games. Pick one at the top of the setup screen:

| Game | In short |
|---|---|
| **Standard** | Classical chess. |
| **Chess960** | Fischer Random. Each pairing gets a random start position, played twice with colours swapped. |
| **Crazyhouse** | Captured pieces change sides and can be dropped back on the board. |
| **Atomic** | Captures explode. Blow up the king to win. |
| **Horde** | 36 white pawns against a normal black army. |
| **Antichess** | Captures are forced. Lose all your pieces to win. |
| **King of the Hill** | Bring your king to the centre to win. |
| **Three-check** | Give check three times to win. |
| **Racing Kings** | No checks. The first king on the eighth rank wins. |

![A Crazyhouse game between two engines, with the pieces each side holds shown beside its name](docs/screenshots/variants.png)

Coliseum knows the rules of each game itself, so it referees every move, ends the game the moment a variant's own win condition is met, and writes PGN with the right `[Variant]` tag. The live boards show Crazyhouse pockets and Three-check counters, and finished variant games replay in a viewer that follows the same rules.

- **Engines.** An engine has to support the variant: a UCI engine lists it under `UCI_Variant` (or has `UCI_Chess960` for Chess960), a WinBoard engine in its `variants` feature. Coliseum asks each engine, shows which games it plays in its settings, and won't start an event with an engine that can't play the chosen game. [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish) plays all of them, and it comes with Coliseum.
- **Openings.** Every variant has its own built-in set of 50 balanced positions (a few quiet moves into the game, checked with Fairy-Stockfish). EPD and PGN opening files work in every variant too. Polyglot books are for standard chess.
- **Ratings.** Engine ratings, career records, Elo estimation and the aggressiveness score count standard chess games only, so a variant event never changes them.

If you are writing an engine for a variant, this is what Coliseum sends: `setoption name UCI_Variant value <name>` (and `UCI_Chess960`), then `position startpos` or `position fen <variant FEN>` with moves in the usual coordinate form. Crazyhouse drops are written `N@f3`, pockets go in the FEN as `[QPn]`, Three-check FENs carry the checks left as `3+3`, and Chess960 castling is king-takes-rook.

### SPRT Testing
Set the hypotheses (Elo0 and Elo1, with presets like gain [0, 5] and no regression [-5, 0]) and the error rates alpha and beta. Coliseum counts game pairs as a pentanomial and shows the log-likelihood ratio between its bounds, the Elo difference with a 95% range, the likelihood of superiority and W/D/L as the test runs. It stops as soon as one hypothesis is accepted, or at a game limit you set.

![An SPRT test between two AggroChess versions](docs/screenshots/sprt.png)

### Results You Can Read
Gauntlets show the main engine's score, its Elo difference against each opponent with an error margin, and a performance rating. Round robins and Swiss events get standings with tiebreaks, and knockouts get a live bracket.

![Round robin standings and cross table](docs/screenshots/tournament_standings.png)

### Engine Aggressiveness (EAS)
How aggressively does an engine win? The **Aggressiveness** tab runs the **Engine Aggressiveness Statistics (EAS) Tool V6.0 by Stefan Pohl** ([sp-cc.de](https://www.sp-cc.de)), which comes with Coliseum, on your games. The EAS score rewards wins with sacrifices (more for bigger and earlier ones), short wins and few "bad draws". Because it's worked out from each engine's own wins, a weaker engine can still score high.

Score the last tournament, any PGN file or your Quick Match archive, either for one main engine (the tool's gauntlet version) or for every engine. Each engine's score is split into its parts and its sacrifices broken down by size. Games the tool marks as interesting wins open straight in Game Review. Every report is kept, so you can compare runs, and a finished tournament has a **Run EAS** button of its own. The tool's full report is always shown next to Coliseum's summary, so nothing is reinterpreted. The EAS tool runs on Windows.

### Elo Estimation
Pick some engines and let them play each other non-stop. Their ratings are worked out from every game they have played, with a ± range that narrows as more games come in, a chart of how the ratings moved, and an optional anchor (fix one engine you know the strength of, and the rest are measured against it). Without an anchor, each engine's rating starts from its starting Elo (1500 unless you set it in the engine's settings) and moves with its games.

![Elo estimation with ratings, error bars and a rating chart](docs/screenshots/elo_estimation.png)

### Live Games
Watch engine games live with each engine's name, rating, clock and evaluation. When several games run at once you can see them all, and click any one to follow it on the big board. The layout adjusts to your window size.

### Play
Play against AggroChess, an aggressive engine in the spirit of Mikhail Tal that comes with Coliseum, in two clicks: pick a colour and a time control, or start from any position by pasting a FEN. You can switch to any other installed engine, and review the game when it's over.

![Play against AggroChess](docs/screenshots/play.png)

### Quick Match
Play a single game between two engines, or between you and an engine with full control over each side's time and opening book, in standard chess or any variant (you can drop Crazyhouse pieces from your pocket by clicking or dragging them). Finished games are saved to the Archive, where you can search and filter them, delete single games, and export one game or all of them as a PGN.

### Opening Books
The **Engines & Books** page lists your engines A to Z, with a search box and sorting by rating or by games played, so a collection of fifty engines stays easy to find your way in. It also has a tab for your Polyglot (.bin) opening books. Each one shows its size, its number of positions and its favourite first moves. You can add books with a button or by dropping them on the window, delete the ones you don't need, and explore any book move by move on a board.

![Exploring an opening book](docs/screenshots/books.png)

### Engine Management (UCI and WinBoard)
Coliseum works out by itself whether an engine speaks UCI or WinBoard (xboard), and you can also set it by hand. WinBoard engines play in tournaments, SPRT tests, Elo estimation and games; analysis, Game Review and the Tactics Trainer use UCI engines. Import any engine by dropping it into the app, or link it by path so Coliseum uses it from its own folder (handy for engine developers: rebuild any time, and Coliseum runs the newest build). Tweak its options and save custom configurations, give it a name of your own, give it a logo (or let Coliseum pick up the one shipped beside it, Arena style, or one named after it in the logos folder), and set the Elo its rating starts from. Engines that come with Coliseum are marked, and any engine you don't use can be hidden. Coliseum keeps a career record for every engine: wins, draws, losses, results as White and Black, and its rating over time.

![Local engines with their ratings](docs/screenshots/local_engines.png)

### Game Review & Analysis
Review any game with an engine: accuracy scores, an evaluation graph you can click to jump through the game, key moments, a classification for every move (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder), and an estimated Elo for each player based on how accurately they played. Weak moves show the engine's best alternative on the board, and live analysis shows the top three engine lines.

![Game Review with accuracy and estimated Elo](docs/screenshots/game_review.png)

### Board Editor
Set up any position, choose the side to move and castling rights, and send it straight to analysis.

### Tactics Trainer
Turn games into puzzles: forced checkmates, blunder refutations and missed tactics. Pick any engine tournament you've played in Coliseum (they're kept automatically), type your Chess.com or Lichess username to use your own last 25, 50 or 100 games (puzzles come from your moves only), or load any PGN file. Every puzzle is checked by the engine so the solution really works, and the trainer tracks your solved puzzles, success rate and streaks.

![Solving a puzzle from an engine game](docs/screenshots/tactics_trainer.png)

![The puzzle generator finding tactics in a tournament](docs/screenshots/puzzle_generator.png)

### Twitch Watch Party
Connect your Twitch channel and run a non-stop "Winner Stays On" engine tournament for your stream.

### Make It Yours
Pick a theme in Settings: **Coliseum** (travertine stone and bronze, the default) or **Matrix** (the original neon green). Choose a board and a piece set too; the default board and pieces are told apart by light and dark rather than red and green, so they are easy to read with colour blindness. Click **Customize** under the sidebar tabs to drag them into your own order and hide the ones you don't use.

![Appearance settings](docs/screenshots/settings.png)

### Audio Feedback
Simple sound effects for moves, captures, check, and game end.

## Installation

Download the latest version from the [Releases](https://github.com/PhelRin/Coliseum/releases) page.

**Windows**
1. Download the setup.exe file.
2. Run the setup.exe.
3. Coliseum should open automatically. If not, you'll find the shortcut on your desktop.

You may also find the Coliseum folder in your AppData.

**Linux** (64-bit)
- **AppImage:** download `Coliseum-<version>-x86_64.AppImage`, make it executable (`chmod +x Coliseum-*.AppImage`) and run it.
- **Debian / Ubuntu:** install `coliseum_<version>_amd64.deb` with `sudo apt install ./coliseum_*_amd64.deb`.

AggroChess 5.2, AggroChess Engine Killer 1.0 (a much stronger sister engine that takes on other engines), AggroChess Variants 1.1 (crazyhouse, atomic, antichess, horde, king of the hill, three-check and racing kings), Stockfish 19 and Fairy-Stockfish (which plays every variant) come with Coliseum on both systems. The Windows version also brings a set of other engines, among them Patricia 5.1 and Reckless 0.9. On Linux, the engines and books you add are kept in `~/.config/coliseum`. Linux engines are regular executable programs (no `.exe`).

Coliseum checks for updates by itself. When a new version is out it downloads in the background, and you can install it with one click when it's ready.

## Languages

Coliseum can be shown in English or Czech (Settings → Language), and it starts in Czech on a Czech system. A translation is a single JSON file, so adding a language or correcting one is easy: see [docs/TRANSLATING.md](docs/TRANSLATING.md).

## Building from source

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run electron:dev     # run the app in development mode
npm run electron:build   # build the installer for the system you're on into release/
npm run electron:build:linux   # build the Linux AppImage and .deb
```

The rules of the games live in one module, `src/rules/variants.js`, built on [chessops](https://github.com/niklasf/chessops). `npm install` and every build bundle it into `electron/rules.cjs` for the main process (`npm run rules` does only that).

Engines, opening books and the EAS tool are not part of this repository. Add your own engines from inside the app. To bundle some with the installer, put them in an `Engines` folder (Windows) or `Engines-linux` folder (Linux) before building, and put Polyglot books in a `books` folder. For the Windows build, put the EAS Tool V6.0 (its two batch files, ReadMe, WhatsNew and `bin` folder) in an `eas` folder.

## Credits

The EAS Tool is by Stefan Pohl ([www.sp-cc.de](https://www.sp-cc.de)). It uses pgn-extract by David J. Barnes and PGN tools by Norman Pollock.

Move generation for all games comes from [chessops](https://github.com/niklasf/chessops) by Niklas Fiekas, the library behind Lichess. The variant opening sets were checked for balance with [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish).

## License

Coliseum is free software under the GNU General Public License, version 3 or later: see [LICENSE](LICENSE). Versions up to 4.2.0 were released under the MIT licence; from 5.0.0 on Coliseum includes chessops, which is GPL, so the whole app is GPL too. The bundled engines and the EAS tool keep their own licences.

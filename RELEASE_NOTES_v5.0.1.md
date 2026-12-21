## Coliseum v5.0.1

Three requests from ApolloM1, who runs multi-division tournaments with dozens of engines.

### New
- **Engines listed A to Z, with search.** Engines & Books now sorts your engines by name and has a search box, plus sorting by rating or by most games. The engine pickers in Tournament, Quick Match, Elo Estimation and Play are A to Z too. Opening books are sorted the same way and have their own search box.
- **Export standings.** A finished (or running) tournament has a **Standings** button next to PGN. It saves the table as CSV for spreadsheets, TXT as a plain text table, or HTML as a page for a browser or to print. The file has the standings with Buchholz and Sonneborn-Berger, and also the cross table of a round robin, the per-opponent scores of a gauntlet, the matches of a knockout or the verdict of an SPRT test.
- **Larger engine logos.** Logos are a fifth to a third bigger in the standings, the cross table, the latest games, the knockout bracket, the live boards, Quick Match and the engine pickers.

### Fixed
- In a Swiss with an odd number of engines, the score percentage of an engine that had a bye could go above 100. A bye still counts as points, but the percentage now only counts games actually played.

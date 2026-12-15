## Coliseum v4.2.0

### New
- **Engine logos.** Configure → Logo: choose a PNG, JPG, BMP, GIF, WebP or SVG for any engine. Coliseum keeps its own copy, so the logo stays even if the original file moves. Engines that ship a logo beside the executable, Arena style (`<engine name>.bmp` or `logo.jpg`), get it by themselves; a `logo.*` only counts when the engine is the only program in its folder. Logos show in the engine list, beside the names on the live boards, in Quick Match, in tournament standings, the cross table, the latest games, the knockout bracket, the tournament and Elo estimation engine pickers and the engine stats window. Remove hides a logo, including one found beside the engine.
- **Starting Elo.** Configure → Starting Elo sets where an engine's rating starts (1500 if left empty). Unlike an anchor, the rating is not fixed: every game moves it from there. Handy for big fields of very different engines (1980s dedicated computers next to modern NNUE engines). Resetting an engine's stats, or all of them, takes the ratings back to these starting values. Thanks to ApolloM1 for both ideas.

### Notes
- An engine's rating is fitted to all of its games, with the starting Elo counting like a couple of draws against an engine of that rating: with few games it stays close to the starting Elo, and with many games its results decide.
- Czech covers the new settings too.

# Chess Insights

Statistics and engine review for Chess.com and Lichess games.

## Run

    npm install
    npm run setup   # copies Stockfish and builds the opening book (needs internet once)
    npm run dev     # http://localhost:3000

Other commands: `npm test`, `npm run build`, `npm start`.

## How it works

- Games are fetched from the public Chess.com and Lichess APIs directly in the browser and cached in IndexedDB. There is no server database and no login.
- Stockfish (lite, single-threaded) runs in a Web Worker on your machine.
- Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), matched by position.

## Features

- **Patterns:** repeated mistake types, missed best moves and traps from your games (also for a scouted opponent).
- **Progress:** blunders per 100 moves by week, from analyzed games.
- **Opponent:** weak openings and lines of any public player, and a practice bot that plays their opening moves, then Stockfish tuned to their error rate.
- **Repertoire:** where each game left your chosen lines, and what that move cost.

Mistake types are heuristics based on the engine's best reply.

## Notes

- Only finished standard-chess games are imported. Do not use engine analysis during a live game.
- Accuracy and estimated performance are approximations, not the numbers either site shows.
- Stockfish.js is GPLv3 (`public/engine/Copying.txt`). Check your obligations before distributing or publicly hosting this app.

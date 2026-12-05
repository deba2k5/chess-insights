// Copies Stockfish into public/ and builds the opening book from lichess-org/chess-openings (CC0).
import { copyFile, mkdir, writeFile, access } from 'node:fs/promises';
import { Chess } from 'chess.js';

await mkdir('public/engine', { recursive: true });
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  await copyFile(`node_modules/stockfish/bin/${file}`, `public/engine/${file}`);
}
await copyFile('node_modules/stockfish/Copying.txt', 'public/engine/Copying.txt');

const exists = await access('public/openings.json').then(() => true, () => false);
if (!exists || process.argv.includes('--refresh')) {
  const book = {};
  for (const volume of 'abcde') {
    const url = `https://raw.githubusercontent.com/lichess-org/chess-openings/master/${volume}.tsv`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    for (const row of (await res.text()).trim().split('\n').slice(1)) {
      const [eco, name, pgn] = row.split('\t');
      const chess = new Chess();
      chess.loadPgn(pgn);
      book[chess.fen().split(' ').slice(0, 4).join(' ')] = [eco, name];
    }
  }
  await writeFile('public/openings.json', JSON.stringify(book));
  console.log(`Opening book: ${Object.keys(book).length} positions`);
}
console.log('Setup complete');

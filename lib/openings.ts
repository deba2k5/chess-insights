import { Chess } from 'chess.js';
import type { Game } from './types';

/** EPD (position without move counters) -> [ECO code, opening name] */
export type OpeningBook = Record<string, [string, string]>;

export const epd = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

let book: Promise<OpeningBook> | null = null;
export const loadBook = () =>
  (book ??= fetch('/openings.json').then((r) => {
    if (!r.ok) {
      book = null;
      throw new Error('Opening book missing. Run: npm run setup');
    }
    return r.json();
  }));

const cache = new Map<string, [string, string] | null>();

/** Deepest named position in the first 30 plies, so transpositions resolve to the same name. */
export function classify(moves: string[], openings: OpeningBook): [string, string] | null {
  const line = moves.slice(0, 30);
  const key = line.join(' ');
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const chess = new Chess();
  let found: [string, string] | null = null;
  for (const san of line) {
    try {
      chess.move(san);
    } catch {
      break;
    }
    found = openings[epd(chess.fen())] ?? found;
  }
  cache.set(key, found);
  return found;
}

export function nameOpenings(games: Game[], openings: OpeningBook): Game[] {
  return games.map((g) => {
    const hit = classify(g.moves, openings);
    return hit ? { ...g, eco: hit[0], opening: hit[1] } : g;
  });
}

export const family = (name?: string) => name?.split(':')[0] ?? 'Unclassified';

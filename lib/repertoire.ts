import { Chess } from 'chess.js';
import { epd } from './openings';
import { parseMovetext } from './pgn';
import type { Game } from './types';

/** Position (EPD) -> moves the chosen lines play from it. Position-based, so transpositions count. */
export type Repertoire = Map<string, Set<string>>;

export function parseRepertoire(text: string): { moves: Repertoire; errors: string[] } {
  const moves: Repertoire = new Map();
  const errors: string[] = [];
  text.split('\n').forEach((line, index) => {
    if (!line.trim()) return;
    const chess = new Chess();
    for (const san of parseMovetext(line).moves) {
      const key = epd(chess.fen());
      try {
        const played = chess.move(san);
        moves.set(key, (moves.get(key) ?? new Set()).add(played.san));
      } catch {
        errors.push(`Line ${index + 1}: "${san}" is not a legal move there`);
        return;
      }
    }
  });
  return { moves, errors };
}

export interface Deviation {
  game: Game;
  ply: number;
  by: 'you' | 'opponent';
  played: string;
  expected: string[];
  fenBefore: string;
  fenAfter: string;
}

/** First move that left the chosen lines, or null if the game stayed in them until they ended. */
export function findDeviation(game: Game, repertoire: Repertoire): Deviation | null {
  const chess = new Chess();
  for (const [ply, san] of game.moves.entries()) {
    const expected = repertoire.get(epd(chess.fen()));
    if (!expected) return null;
    const move = chess.move(san);
    if (!expected.has(move.san)) {
      return {
        game,
        ply,
        by: (ply % 2 === 0) === (game.color === 'white') ? 'you' : 'opponent',
        played: move.san,
        expected: [...expected],
        fenBefore: move.before,
        fenAfter: move.after,
      };
    }
  }
  return null;
}

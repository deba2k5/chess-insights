import { Chess, type PieceSymbol } from 'chess.js';

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * What each side has taken so far (cheapest first), and White's material lead in pawns.
 * The lead counts the pieces on the board, so promotions are included.
 */
export function material(moves: string[]) {
  const chess = new Chess();
  const white: PieceSymbol[] = [];
  const black: PieceSymbol[] = [];
  for (const san of moves) {
    const move = chess.move(san);
    if (move.captured) (move.color === 'w' ? white : black).push(move.captured);
  }
  const order = (a: PieceSymbol, b: PieceSymbol) => VALUE[a] - VALUE[b] || a.localeCompare(b);
  const lead = chess
    .board()
    .flat()
    .reduce((sum, p) => sum + (p ? (p.color === 'w' ? VALUE[p.type] : -VALUE[p.type]) : 0), 0);
  return { white: white.sort(order), black: black.sort(order), lead };
}

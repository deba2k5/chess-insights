import { Chess } from 'chess.js';
import { epd, type OpeningBook } from './openings';
import type { Color } from './types';

/** Engine verdict for one position, from White's point of view. */
export interface Evaluation {
  cp?: number;
  /** Moves to mate; positive means White mates. */
  mate?: number;
  best?: string;
  /** The second-best move's score, when the engine reported one. */
  second?: Evaluation;
}

export type Label =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';
export const LABELS: Label[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
/** Grades that cost real winning chances. */
export const ERRORS: Label[] = ['mistake', 'miss', 'blunder'];
export const isError = (label: Label) => ERRORS.includes(label);
/** Analyses made before brilliant and excellent existed have no version. */
export const GRADES_VERSION = 3;

export interface MoveReview {
  ply: number;
  san: string;
  color: Color;
  fenBefore: string;
  uci: string;
  best?: string;
  bestSan?: string;
  label: Label;
  accuracy: number;
}

export interface GameAnalysis {
  gameId: string;
  depth: number;
  version?: number;
  evals: Evaluation[];
  moves: MoveReview[];
}

/** White's winning chance, 0..1 (Lichess logistic fit). */
export function winChance(e: Evaluation): number {
  // mate 0 means mate is on the board; cp then records who won
  if (e.mate !== undefined) return (e.mate || e.cp || 0) > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-0.00368208 * (e.cp ?? 0)));
}

/** Label by how much winning chance the mover gave away. */
export function labelFor(drop: number, wasBest: boolean, brilliant = false, great = false): Label {
  if (brilliant) return 'brilliant';
  if (great) return 'great';
  if (wasBest) return 'best';
  if (drop >= 0.15) return 'blunder';
  if (drop >= 0.1) return 'mistake';
  if (drop >= 0.05) return 'inaccuracy';
  if (drop < 0.02) return 'excellent';
  return 'good';
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * True when the move leaves a piece where the opponent can take it and come out at least two
 * points ahead. A rule of thumb: it does not see pieces left hanging elsewhere.
 */
export function isSacrifice(fen: string, uci: string): boolean {
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return false;
  }
  const piece = move.promotion ?? move.piece;
  if (piece === 'p' || piece === 'k') return false;
  const defended = chess.attackers(move.to, move.color).length > 0;
  const takers = chess
    .attackers(move.to, chess.turn())
    .map((square) => chess.get(square)!.type)
    .filter((type) => type !== 'k' || !defended);
  if (!takers.length) return false;
  const cheapest = Math.min(...takers.map((t) => VALUE[t]));
  const lost = defended ? VALUE[piece] - cheapest : VALUE[piece];
  return lost - (move.captured ? VALUE[move.captured] : 0) >= 2;
}

/**
 * Grade one move from the evaluations before and after it. Brilliant: a sound sacrifice that
 * is (close to) the best move, made when the game was not already won.
 */
export interface MoveContext {
  /** The opponent's last move, in UCI. */
  previous?: string;
  /** The evaluation before the opponent's last move. */
  earlier?: Evaluation;
  /** The move is still in opening theory. */
  book?: boolean;
}

export function gradeMove(fenBefore: string, uci: string, before: Evaluation, after: Evaluation, context: MoveContext = {}) {
  const white = fenBefore.split(' ')[1] === 'w';
  const mine = (e: Evaluation) => (white ? winChance(e) : 1 - winChance(e));
  const drop = mine(before) - mine(after);
  if (context.book) return { label: 'book' as Label, drop };
  const brilliant = drop < 0.02 && mine(after) >= 0.45 && mine(before) <= 0.95 && isSacrifice(fenBefore, uci);
  const great = uci === before.best && isOnlyMove(fenBefore, uci, before, mine, context.previous);
  let label = labelFor(drop, uci === before.best, brilliant, great);
  // Miss: the opponent had just handed over at least 10% winning chance, and this move gave it back.
  if ((label === 'mistake' || label === 'blunder') && context.earlier && mine(before) - mine(context.earlier) >= 0.1) label = 'miss';
  return { label, drop };
}

/** The last ply (0-based) whose position is a named opening, within the first 30; -1 when none. */
export function lastBookPly(sans: string[], book: OpeningBook): number {
  const chess = new Chess();
  let last = -1;
  for (const [i, san] of sans.slice(0, 30).entries()) {
    try {
      chess.move(san);
    } catch {
      break;
    }
    if (book[epd(chess.fen())]) last = i;
  }
  return last;
}

/** Grade every move of a game from its evaluations. */
function gradeAll(moves: { fenBefore: string; uci: string; san: string }[], evals: Evaluation[], book?: OpeningBook) {
  // The position after each move is the next move's starting position, so no replay is needed.
  let lastBook = -1;
  if (book)
    for (let i = 0; i < Math.min(moves.length - 1, 30); i++) if (book[epd(moves[i + 1].fenBefore)]) lastBook = i;
  return moves.map((m, i) => {
    const { label, drop } = gradeMove(m.fenBefore, m.uci, evals[i], evals[i + 1], {
      previous: moves[i - 1]?.uci,
      earlier: i ? evals[i - 1] : undefined,
      book: i <= lastBook,
    });
    return { label, accuracy: PERFECT.includes(label) ? 100 : moveAccuracy(drop) };
  });
}

/**
 * Great: the only good move. The best move keeps a game worth playing for, while the second-best
 * would give away at least 15% winning chance, and does not still win comfortably anyway.
 * A plain recapture on the square just taken on is too obvious to count.
 */
function isOnlyMove(fen: string, uci: string, before: Evaluation, mine: (e: Evaluation) => number, previous?: string) {
  if (!before.second) return false;
  const kept = mine(before);
  const fallback = mine(before.second);
  if (kept - fallback < 0.15 || kept < 0.3 || fallback > 0.85) return false;
  const to = uci.slice(2, 4);
  const recapture = previous?.slice(2, 4) === to && new Chess(fen).get(to as never) !== undefined;
  return !recapture;
}

export const moveAccuracy = (drop: number) =>
  Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * Math.max(0, drop) * 100) - 3.1669));

export function formatEval(e: Evaluation): string {
  if (e.mate !== undefined) {
    if (e.mate === 0) return (e.cp ?? 0) > 0 ? '1-0' : '0-1';
    return `${e.mate > 0 ? '' : '-'}M${Math.abs(e.mate)}`;
  }
  const pawns = (e.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

export function uciToSan(fen: string, uci: string): string | undefined {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return undefined;
  }
}

/** Re-grade an analysis saved before the current grades, from its stored evaluations. */
export function upgrade(a: GameAnalysis, book?: OpeningBook): GameAnalysis {
  if ((a.version ?? 1) >= GRADES_VERSION) return a;
  const grades = gradeAll(a.moves, a.evals, book);
  return { ...a, moves: a.moves.map((m, i) => ({ ...m, ...grades[i] })), version: GRADES_VERSION };
}

export type Search = (fen: string, depth: number) => Promise<Evaluation>;

/** Grades that match the engine's choice. */
const PERFECT: Label[] = ['brilliant', 'great', 'best', 'book'];

export async function analyzeGame(
  gameId: string,
  sans: string[],
  depth: number,
  search: Search,
  onProgress: (done: number, total: number) => void = () => {},
  book?: OpeningBook,
): Promise<GameAnalysis> {
  const chess = new Chess();
  const played = sans.map((san) => chess.move(san));
  const fens = played.length ? [played[0].before, ...played.map((m) => m.after)] : [chess.fen()];
  const evals: Evaluation[] = [];
  for (const [i, fen] of fens.entries()) {
    const position = new Chess(fen);
    if (position.isCheckmate()) evals.push({ mate: 0, cp: position.turn() === 'w' ? -10000 : 10000 });
    else if (position.isDraw()) evals.push({ cp: 0 });
    else evals.push(await search(fen, depth));
    onProgress(i + 1, fens.length);
  }
  const ucis = played.map((m) => m.from + m.to + (m.promotion ?? ''));
  const grades = gradeAll(played.map((m, i) => ({ fenBefore: m.before, uci: ucis[i], san: m.san })), evals, book);
  const moves: MoveReview[] = played.map((move, i) => {
    const best = evals[i].best;
    return {
      ply: i,
      san: move.san,
      color: move.color === 'w' ? 'white' : 'black',
      fenBefore: move.before,
      uci: ucis[i],
      best,
      bestSan: best ? uciToSan(move.before, best) : undefined,
      ...grades[i],
    };
  });
  return { gameId, depth, version: GRADES_VERSION, evals, moves };
}

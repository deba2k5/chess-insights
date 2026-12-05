import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { isError, uciToSan, winChance, type GameAnalysis, type MoveReview } from './analysis';
import { epd } from './openings';
import type { Color, Game } from './types';

export type ErrorType =
  | 'Allowed checkmate'
  | 'Missed checkmate'
  | 'Moved a piece to where it can be taken'
  | 'Left a piece undefended'
  | 'Lost material in a trade'
  | 'Allowed a fork'
  | 'Dropped a pawn'
  | 'Missed a capture'
  | 'Allowed a damaging check'
  | 'Allowed a capture that wins later'
  | 'Missed a check'
  | 'Missed a quiet threat or plan'
  | 'Weakened the position';

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

const play = (fen: string, uci: string) => {
  const chess = new Chess(fen);
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { chess, move };
};

/** A rule-of-thumb reading of why move `i` was bad, using the engine's best reply. */
export function errorType(analysis: GameAnalysis, i: number): ErrorType {
  const review = analysis.moves[i];
  const before = analysis.evals[i];
  const after = analysis.evals[i + 1];
  const sign = review.color === 'white' ? 1 : -1;
  if (after.mate !== undefined && after.mate * sign < 0) return 'Allowed checkmate';
  if (before.mate !== undefined && before.mate * sign > 0 && !(after.mate !== undefined && winChance(after) === (sign > 0 ? 1 : 0)))
    return 'Missed checkmate';

  const mine = play(review.fenBefore, review.uci);
  if (after.best) {
    const defenders = (square: Square) => mine.chess.attackers(square, mine.move.color).length;
    const reply = play(mine.chess.fen(), after.best);
    const { captured, to, piece } = reply.move;
    // Taking back what the move just won is a normal exchange, not a loss.
    const won = mine.move.captured ? VALUE[mine.move.captured] : 0;
    if (captured && VALUE[captured] > (to === mine.move.to ? won : 0)) {
      const free = defenders(to) === 0;
      if (free || VALUE[piece] < VALUE[captured]) {
        if (captured === 'p') return 'Dropped a pawn';
        if (to === mine.move.to) return 'Moved a piece to where it can be taken';
        return free ? 'Left a piece undefended' : 'Lost material in a trade';
      }
    }
    const targets = reply.chess
      .board()
      .flat()
      .filter(
        (s) =>
          s &&
          s.color === mine.move.color &&
          VALUE[s.type] >= 3 &&
          reply.chess.attackers(s.square, reply.move.color).includes(to),
      );
    if (targets.length >= 2) return 'Allowed a fork';
  }
  const best = review.best ? play(review.fenBefore, review.best) : undefined;
  if (best?.move.captured) return 'Missed a capture';
  if (after.best) {
    const reply = play(mine.chess.fen(), after.best);
    if (reply.chess.inCheck()) return 'Allowed a damaging check';
    if (reply.move.captured) return 'Allowed a capture that wins later';
  }
  if (best?.chess.inCheck()) return 'Missed a check';
  // Nothing forcing either way: either a stronger idea was missed or the move itself did damage.
  return winChance(before) * sign + (sign < 0 ? 1 : 0) > 0.6 ? 'Missed a quiet threat or plan' : 'Weakened the position';
}

export interface Mistake {
  game: Game;
  move: MoveReview;
  type: ErrorType;
  /** Engine's best answer to the bad move. */
  punish?: string;
  fenAfter: string;
  /** Winning chance given away, 0..1. */
  cost: number;
}

/** Mistakes and blunders by the imported player ('player') or by whoever they faced ('opponent'). */
export function findMistakes(games: Game[], analyses: Map<string, GameAnalysis>, side: 'player' | 'opponent'): Mistake[] {
  const found: Mistake[] = [];
  for (const game of games) {
    const analysis = analyses.get(game.id);
    if (!analysis) continue;
    const color: Color = side === 'player' ? game.color : game.color === 'white' ? 'black' : 'white';
    analysis.moves.forEach((move, i) => {
      if (move.color !== color || !isError(move.label)) return;
      const fenAfter = play(move.fenBefore, move.uci).chess.fen();
      const reply = analysis.evals[i + 1].best;
      const change = winChance(analysis.evals[i]) - winChance(analysis.evals[i + 1]);
      found.push({
        game,
        move,
        type: errorType(analysis, i),
        punish: reply ? uciToSan(fenAfter, reply) : undefined,
        fenAfter,
        cost: color === 'white' ? change : -change,
      });
    });
  }
  return found;
}

/** Counts items by key, most frequent first. */
export function tally<T>(items: T[], key: (item: T) => string | undefined) {
  const counts = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k === undefined) continue;
    const list = counts.get(k);
    if (list) list.push(item);
    else counts.set(k, [item]);
  }
  return [...counts]
    .map(([name, list]) => ({ name, count: list.length, list }))
    .sort((a, b) => b.count - a.count);
}

/** The same bad move from the same position in the first 15 moves; most repeated, then costliest. */
export function findTraps(mistakes: Mistake[]) {
  const early = mistakes.filter((m) => m.move.ply < 30 && m.punish);
  return tally(early, (m) => `${epd(m.move.fenBefore)} ${m.move.uci}`)
    .map(({ count, list }) => ({
      count,
      example: list[0],
      cost: list.reduce((sum, m) => sum + m.cost, 0) / list.length,
    }))
    .sort((a, b) => b.count - a.count || b.cost - a.cost);
}

/** Monday 00:00 local time of the week containing `time`. */
export function weekStart(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

export interface Week {
  week: number;
  games: number;
  moves: number;
  blunders: number;
  mistakes: number;
  /** Blunders per 100 of the player's moves. */
  rate: number;
}

export function weeklyProgress(games: Game[], analyses: Map<string, GameAnalysis>): Week[] {
  const weeks = new Map<number, Week>();
  for (const game of games) {
    const analysis = analyses.get(game.id);
    if (!analysis) continue;
    const key = weekStart(game.date);
    const row = weeks.get(key) ?? { week: key, games: 0, moves: 0, blunders: 0, mistakes: 0, rate: 0 };
    weeks.set(key, row);
    row.games++;
    for (const move of analysis.moves) {
      if (move.color !== game.color) continue;
      row.moves++;
      if (move.label === 'blunder') row.blunders++;
      if (move.label === 'mistake' || move.label === 'miss') row.mistakes++;
    }
  }
  return [...weeks.values()]
    .map((w) => ({ ...w, rate: w.moves ? (w.blunders / w.moves) * 100 : 0 }))
    .sort((a, b) => a.week - b.week);
}

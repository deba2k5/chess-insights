import type { GameAnalysis } from './analysis';
import { performanceRating } from './stats';
import type { Color, Game } from './types';

const SCORE = { win: 1, draw: 0.5, loss: 0 } as const;
type Result = keyof typeof SCORE;

/** Performance in one game: the opponent's rating, ±400 for a win or loss. */
export const singleGamePerformance = (oppRating: number, result: Result) => oppRating + 800 * (SCORE[result] - 0.5);

/** Rating points per point of accuracy ahead of the opponent, and the most it can move the estimate. */
const PER_POINT = 25;
const CAP = 500;

/**
 * How strongly one side played, measured against the opponent in the same game: their rating,
 * moved by how much more accurately you played, and partly by the result. Comparing with the
 * opponent keeps it fair across time controls, where accuracy runs lower in faster games.
 */
export function gameRating(accuracy: number, oppAccuracy: number, oppRating: number, result: Result): number {
  const quality = oppRating + Math.max(-CAP, Math.min(CAP, PER_POINT * (accuracy - oppAccuracy)));
  return Math.round(0.6 * quality + 0.4 * singleGamePerformance(oppRating, result));
}

export function sideAccuracy(analysis: GameAnalysis | undefined, color: Color): number | null {
  const moves = analysis?.moves.filter((m) => m.color === color) ?? [];
  return moves.length ? moves.reduce((s, m) => s + m.accuracy, 0) / moves.length : null;
}

/** Your game rating in a game, or null until it is analyzed. */
export function myGameRating(game: Game, analysis: GameAnalysis | undefined): number | null {
  const accuracy = sideAccuracy(analysis, game.color);
  const theirs = sideAccuracy(analysis, game.color === 'white' ? 'black' : 'white');
  return accuracy === null || theirs === null ? null : gameRating(accuracy, theirs, game.oppRating, game.result);
}

export interface Outlook {
  current: number | null;
  /** From results against opponents' ratings. */
  results: { rating: number; games: number } | null;
  /** From move quality in analyzed games. */
  play: { rating: number; games: number } | null;
  expected: number | null;
  gap: number | null;
  confidence: 'low' | 'medium' | 'high';
}

/**
 * The rating your recent play points to. Results and move quality are blended;
 * an analyzed game counts double, because accuracy says more than one result.
 */
export function ratingOutlook(games: Game[], analyses: Map<string, GameAnalysis>, current: number | null, window = 50): Outlook {
  const results = performanceRating(games);
  const rated = games.filter((g) => g.rated).sort((a, b) => b.date - a.date).slice(0, window);
  const ratings = rated.map((g) => myGameRating(g, analyses.get(g.id))).filter((r): r is number => r !== null);
  const play = ratings.length ? { rating: Math.round(ratings.reduce((s, r) => s + r, 0) / ratings.length), games: ratings.length } : null;

  const wResults = results ? Math.min(results.games, 50) : 0;
  const wPlay = play ? Math.min(play.games, 25) * 2 : 0;
  const expected =
    wResults + wPlay ? Math.round(((results?.rating ?? 0) * wResults + (play?.rating ?? 0) * wPlay) / (wResults + wPlay)) : null;
  const weight = wResults + wPlay;
  return {
    current,
    results,
    play,
    expected,
    gap: expected !== null && current !== null ? expected - current : null,
    confidence: weight < 15 ? 'low' : weight < 40 ? 'medium' : 'high',
  };
}

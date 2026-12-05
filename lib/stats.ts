import type { Game } from './types';

export interface Record_ {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** (wins + half the draws) / games, 0..1 */
  score: number;
  /** Elo-expected score against the same opponents, 0..1 */
  expected: number;
}

export const expectedScore = (mine: number, theirs: number) => 1 / (1 + 10 ** ((theirs - mine) / 400));

export function summarize(games: Game[]): Record_ {
  let wins = 0;
  let draws = 0;
  let expected = 0;
  for (const g of games) {
    if (g.result === 'win') wins++;
    else if (g.result === 'draw') draws++;
    expected += expectedScore(g.myRating, g.oppRating);
  }
  const n = games.length;
  return {
    games: n,
    wins,
    draws,
    losses: n - wins - draws,
    score: n ? (wins + draws / 2) / n : 0,
    expected: n ? expected / n : 0,
  };
}

export function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = groups.get(k);
    if (list) list.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/**
 * Performance rating over the most recent rated games:
 * average opponent rating + 400 * (wins - losses) / games.
 * Only meaningful for games from one site and one time class.
 */
export function performanceRating(games: Game[], window = 100, minimum = 5) {
  const recent = games
    .filter((g) => g.rated)
    .sort((a, b) => b.date - a.date)
    .slice(0, window);
  if (recent.length < minimum) return null;
  const { wins, losses } = summarize(recent);
  const average = recent.reduce((sum, g) => sum + g.oppRating, 0) / recent.length;
  return { rating: Math.round(average + (400 * (wins - losses)) / recent.length), games: recent.length };
}

/** Rows for each group, most played first. */
export function breakdown(games: Game[], key: (g: Game) => string) {
  return [...groupBy(games, key)]
    .map(([name, list]) => ({ name, list, ...summarize(list) }))
    .sort((a, b) => b.games - a.games);
}

export const ratingGapBucket = (g: Game) => {
  const gap = g.oppRating - g.myRating;
  if (gap <= -100) return 'Opponent 100+ lower';
  if (gap < -25) return 'Opponent 26–99 lower';
  if (gap <= 25) return 'Within 25';
  if (gap < 100) return 'Opponent 26–99 higher';
  return 'Opponent 100+ higher';
};

export const hourBucket = (g: Game) => {
  const start = Math.floor(new Date(g.date).getHours() / 4) * 4;
  return `${String(start).padStart(2, '0')}:00–${String(start + 4).padStart(2, '0')}:00`;
};

export const lengthBucket = (g: Game) => {
  const moves = Math.ceil(g.moves.length / 2);
  return moves <= 20 ? '1) Up to 20 moves' : moves <= 40 ? '2) 21–40 moves' : '3) Over 40 moves';
};

/** True if the player's clock fell below 10% of the starting time; null without clock data. */
export function hadTimeTrouble(g: Game): boolean | null {
  if (!g.baseSeconds) return null;
  const mine = g.clocks.filter((c, i): c is number => c != null && i % 2 === (g.color === 'white' ? 0 : 1));
  if (!mine.length) return null;
  return Math.min(...mine) < g.baseSeconds * 0.1;
}

/** Games whose moves start with `prefix`, grouped by the next move. */
export function moveTree(games: Game[], prefix: string[]) {
  const matching = games.filter((g) => prefix.every((move, i) => g.moves[i] === move));
  const next = breakdown(
    matching.filter((g) => g.moves.length > prefix.length),
    (g) => g.moves[prefix.length],
  );
  return { matching, next };
}

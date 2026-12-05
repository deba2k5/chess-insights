import { Chess } from 'chess.js';
import { isError, type GameAnalysis } from './analysis';
import { family, epd } from './openings';
import { breakdown } from './stats';
import type { Color, Game } from './types';

const BOOK_PLIES = 30;

/** Position -> what the opponent played there, and how often. */
export type Book = Map<string, Map<string, number>>;

export function buildBook(games: Game[], color: Color): Book {
  const book: Book = new Map();
  const mine = color === 'white' ? 0 : 1;
  for (const game of games) {
    if (game.color !== color) continue;
    const chess = new Chess();
    for (const [ply, san] of game.moves.slice(0, BOOK_PLIES).entries()) {
      const key = epd(chess.fen());
      const move = chess.move(san);
      if (ply % 2 !== mine) continue;
      const moves = book.get(key) ?? new Map<string, number>();
      book.set(key, moves.set(move.san, (moves.get(move.san) ?? 0) + 1));
    }
  }
  return book;
}

/** A move drawn in proportion to how often they played it, or null when out of their book. */
export function bookMove(book: Book, fen: string, random = Math.random) {
  const moves = book.get(epd(fen));
  if (!moves) return null;
  const total = [...moves.values()].reduce((a, b) => a + b, 0);
  // Late in the line, a single old game says little about what they would do now.
  if (total < 2 && Number(fen.split(' ')[5]) > 6) return null;
  let target = random() * total;
  for (const [san, count] of moves) {
    target -= count;
    if (target < 0) return { san, count, total };
  }
  return null;
}

export type Phase = 'opening' | 'middle' | 'end';
export const phaseOf = (ply: number): Phase => (ply < 24 ? 'opening' : ply < 60 ? 'middle' : 'end');

/**
 * Share of their moves that are mistakes or blunders, overall and by phase: measured where
 * enough moves are analyzed, otherwise guessed from rating.
 */
export function errorRates(games: Game[], analyses: Map<string, GameAnalysis>, rating: number) {
  const count = { opening: [0, 0], middle: [0, 0], end: [0, 0] };
  for (const game of games) {
    for (const m of analyses.get(game.id)?.moves ?? []) {
      if (m.color !== game.color) continue;
      const tally = count[phaseOf(m.ply)];
      tally[0]++;
      if (isError(m.label)) tally[1]++;
    }
  }
  const moves = count.opening[0] + count.middle[0] + count.end[0];
  const measured = moves >= 100;
  const overall = measured
    ? (count.opening[1] + count.middle[1] + count.end[1]) / moves
    : Math.min(0.3, Math.max(0.03, 0.25 - (rating - 600) * 0.00014));
  const phase = (p: Phase) => (measured && count[p][0] >= 50 ? count[p][1] / count[p][0] : overall);
  return { overall, opening: phase('opening'), middle: phase('middle'), end: phase('end'), measured, moves };
}

/** How often they move each piece to each square, per phase, relative to their favourite. */
export type Style = Map<string, number>;

const styleKey = (ply: number, piece: string, to: string) => `${phaseOf(ply)}:${piece}${to}`;

export function buildStyle(games: Game[], color: Color): Style {
  const counts: Style = new Map();
  const mine = color === 'white' ? 0 : 1;
  for (const game of games.filter((g) => g.color === color).slice(0, 300)) {
    const chess = new Chess();
    for (const [ply, san] of game.moves.entries()) {
      const move = chess.move(san);
      if (ply % 2 !== mine) continue;
      const key = styleKey(ply, move.piece, move.to);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const top = new Map<string, number>();
  for (const [key, n] of counts) {
    const phase = key.split(':')[0];
    top.set(phase, Math.max(top.get(phase) ?? 0, n));
  }
  return new Map([...counts].map(([key, n]) => [key, n / top.get(key.split(':')[0])!]));
}

export interface Candidate {
  uci: string;
  /** Centipawns from the mover's point of view. */
  score: number;
}

/** Search depth for the bot: weaker players see less far ahead. */
export const botDepth = (rating: number) => (rating < 900 ? 5 : rating < 1400 ? 7 : rating < 1900 ? 9 : 11);

export interface Choice {
  uci: string;
  /** Centipawns given away compared with the engine's best. */
  loss: number;
}

/**
 * Picks a human-like move from engine candidates (best first). It leans towards their habits,
 * rarely misses an obvious recapture, and with probability `rate` gives something away,
 * preferring the tempting kind of mistake: captures and checks.
 */
export function chooseMove(
  fen: string,
  candidates: Candidate[],
  {
    rate,
    rating,
    ply,
    style = new Map(),
    lastTo,
    random = Math.random,
  }: { rate: number; rating: number; ply: number; style?: Style; lastTo?: string; random?: () => number },
): Choice {
  const best = candidates[0];
  const choice = (c: Candidate): Choice => ({ uci: c.uci, loss: best.score - c.score });
  const chance = (p: number) => random() < p;

  // Mate in one is usually spotted, more reliably by stronger players.
  if (best.score >= 99999 && chance(Math.min(0.98, 0.5 + rating / 3000))) return choice(best);
  // Taking back the piece that was just captured is close to automatic.
  if (lastTo && best.uci.slice(2, 4) === lastTo && (candidates[1]?.score ?? -Infinity) < best.score - 150 && chance(0.95))
    return choice(best);

  const chess = new Chess(fen);
  const legal = new Map(chess.moves({ verbose: true }).map((m) => [m.lan, m]));
  const habit = (c: Candidate) => {
    const move = legal.get(c.uci);
    return move ? style.get(styleKey(ply, move.piece, move.to)) ?? 0 : 0;
  };

  const loss = (c: Candidate) => best.score - c.score;
  // Beginners can drop a queen; stronger players' mistakes are smaller.
  const cap = rating < 900 ? 900 : 500;
  let bad = candidates.filter((c) => loss(c) >= 120 && loss(c) <= cap);
  if (!bad.length) bad = candidates.filter((c) => loss(c) >= 120);
  const erring = bad.length > 0 && chance(rate);
  const pool = erring ? bad : candidates.filter((c) => loss(c) < 120);

  const spread = erring ? 220 : Math.min(90, Math.max(8, (2200 - rating) / 20));
  const top = pool[0].score;
  const weights = pool.map((c) => {
    let weight = Math.exp((c.score - top) / spread) * (1 + 2 * habit(c));
    const move = legal.get(c.uci);
    if (erring && move) {
      if (move.captured) weight *= 2;
      if (move.san.includes('+')) weight *= 1.6;
    }
    return weight;
  });
  let target = random() * weights.reduce((x, y) => x + y, 0);
  for (const [i, weight] of weights.entries()) {
    target -= weight;
    if (target < 0) return choice(pool[i]);
  }
  return choice(pool[0]);
}

const minimumGames = (total: number) => Math.max(3, Math.round(total * 0.03));

/** Openings where they score below what their opponents' ratings predict, worst first. */
export function weakOpenings(games: Game[], color: Color) {
  const mine = games.filter((g) => g.color === color);
  return breakdown(mine, (g) => family(g.opening))
    .filter((r) => r.name !== 'Unclassified' && r.games >= minimumGames(mine.length) && r.score < r.expected)
    .sort((a, b) => a.score - a.expected - (b.score - b.expected));
}

/** Specific move sequences (3 to 10 plies) where they underperform, without nested repeats. */
export function weakLines(games: Game[], color: Color, limit = 6) {
  const mine = games.filter((g) => g.color === color);
  const lines: { moves: string[]; games: number; score: number; expected: number; opening: string }[] = [];
  for (let length = 3; length <= 10; length++) {
    for (const row of breakdown(
      mine.filter((g) => g.moves.length >= length),
      (g) => g.moves.slice(0, length).join(' '),
    )) {
      if (row.games < minimumGames(mine.length) || row.score > row.expected - 0.08) continue;
      lines.push({ moves: row.name.split(' '), games: row.games, score: row.score, expected: row.expected, opening: family(row.list[0].opening) });
    }
  }
  // Shortfall weighted by sample size, so a 0% over 3 games does not outrank a steady problem.
  const weight = (l: (typeof lines)[number]) => (l.expected - l.score) * Math.sqrt(l.games);
  const chosen: typeof lines = [];
  for (const line of lines.sort((a, b) => weight(b) - weight(a) || b.moves.length - a.moves.length)) {
    const key = line.moves.join(' ') + ' ';
    const nested = chosen.some((c) => {
      const other = c.moves.join(' ') + ' ';
      return key.startsWith(other) || other.startsWith(key);
    });
    if (!nested) chosen.push(line);
    if (chosen.length === limit) break;
  }
  return chosen;
}

/** "1. e4 e5 2. Nf3" */
export const numbered = (moves: string[]) =>
  moves.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ');

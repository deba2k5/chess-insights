import { isError, type GameAnalysis } from './analysis';
import { weakLines, weakOpenings, phaseOf, type Phase } from './opponent';
import { findMistakes, tally } from './patterns';
import { ratingOutlook } from './rating';
import { expectedScore, hadTimeTrouble } from './stats';
import type { Account, Color, Game, Site, TimeClass } from './types';

/** A rating target the player sets for one site and time control. */
export interface Goal {
  site: Site;
  /** The account the goal was set for. */
  username?: string;
  timeClass: TimeClass;
  /** Rating when the goal was set. */
  from: number;
  target: number;
  start: number;
  deadline: number;
}

const KEY = 'chess-insights-goal';
const DAY = 86_400_000;

export function loadGoal(): Goal | null {
  try {
    const goal = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return goal && typeof goal.target === 'number' ? goal : null;
  } catch {
    return null;
  }
}

export function saveGoal(goal: Goal | null) {
  try {
    if (goal) localStorage.setItem(KEY, JSON.stringify(goal));
    else localStorage.removeItem(KEY);
  } catch {}
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined;
};

/** Rated games of one site and time control, oldest first. */
export const goalGames = (accounts: Account[], site: Site, timeClass: TimeClass) =>
  accounts
    .filter((a) => a.site === site)
    .flatMap((a) => a.games)
    .filter((g) => g.timeClass === timeClass && g.rated)
    .sort((a, b) => a.date - b.date);

/** The rating the site shows now, or the latest game's rating. */
export function currentRating(accounts: Account[], site: Site, timeClass: TimeClass): number | null {
  const shown = accounts.find((a) => a.site === site)?.ratings.find((r) => r.timeClass === timeClass)?.current;
  if (shown !== undefined) return shown;
  const games = goalGames(accounts, site, timeClass);
  return games.length ? games[games.length - 1].myRating : null;
}

/**
 * Typical points won or lost per game against an equal opponent, read from how the rating
 * actually moved between games. New and low-rated accounts move faster than settled ones.
 */
export function pointsPerGame(games: Game[]): number {
  const steps: number[] = [];
  for (let i = 1; i < games.length; i++) {
    const step = Math.abs(games[i].myRating - games[i - 1].myRating);
    if (step > 0 && step < 60) steps.push(step);
  }
  return Math.min(25, Math.max(4, median(steps.slice(-100)) ?? 8));
}

/** Rated games per day over the last 30 days (at least over the days since the first game). */
export function gamesPerDay(games: Game[], now = Date.now()): number {
  if (!games.length) return 0;
  const since = Math.max(now - 30 * DAY, games[0].date);
  const days = Math.max(1, (now - since) / DAY);
  return games.filter((g) => g.date >= since).length / days;
}

/**
 * Games for the rating to climb from `from` to `target` when you play at strength `level`.
 * The rating closes a fixed share of the gap to your real strength each game, so it can
 * never pass that strength: `null` when `target` is out of reach at that level.
 */
export function gamesToReach(from: number, target: number, level: number, perGame: number): number | null {
  if (target <= from) return 0;
  if (level <= target) return null;
  // Elo step K(S - E) with K = 2 × points per even game, linearised around an even score.
  const share = (2 * perGame * Math.LN10) / 1600;
  return Math.ceil(Math.log((level - target) / (level - from)) / Math.log(1 - share));
}

export interface Focus {
  title: string;
  detail: string;
  /** What to do about it. */
  advice: string;
  weight: number;
}

export interface Line {
  color: Color;
  moves: string[];
  opening: string;
  games: number;
  score: number;
  expected: number;
}

export interface Plan {
  current: number;
  gap: number;
  daysLeft: number;
  /** Strength your recent results and play point to. */
  level: number | null;
  levelGames: number;
  confidence: 'low' | 'medium' | 'high';
  perGame: number;
  pace: number;
  /** Strength to play at so the goal is reachable; a little above the target. */
  needed: number;
  /** Games needed at your present level, or null when that level cannot get there. */
  atLevel: number | null;
  /** Games needed once you play at `needed`. */
  improved: number;
  perDay: number;
  /** Win share against players of your current rating that `needed` corresponds to. */
  winShare: number;
  /** Where a steady climb would put you today. */
  onTrack: number;
  status: 'reached' | 'on-form' | 'improve' | 'stretch' | 'expired';
  focus: Focus[];
  lines: Line[];
  analyzed: number;
}

/** How far you are from the goal, how many games it takes, and what to work on. */
export function planGoal(goal: Goal, accounts: Account[], analyses: Map<string, GameAnalysis>, now = Date.now()): Plan | null {
  const games = goalGames(accounts, goal.site, goal.timeClass);
  const current = currentRating(accounts, goal.site, goal.timeClass);
  if (current === null) return null;
  const outlook = ratingOutlook(games, analyses, current);
  const perGame = pointsPerGame(games);
  const pace = gamesPerDay(games, now);
  const daysLeft = Math.max(0, Math.ceil((goal.deadline - now) / DAY));
  const level = outlook.expected;
  const needed = Math.max(goal.target + 50, level ?? 0);
  const atLevel = level === null ? null : gamesToReach(current, goal.target, level, perGame);
  const improved = gamesToReach(current, goal.target, needed, perGame) ?? 0;
  const perDay = daysLeft ? improved / daysLeft : improved;
  const elapsed = Math.min(1, Math.max(0, (now - goal.start) / Math.max(DAY, goal.deadline - goal.start)));
  const onTrack = Math.round(goal.from + (goal.target - goal.from) * elapsed);

  const status: Plan['status'] =
    current >= goal.target
      ? 'reached'
      : daysLeft === 0
        ? 'expired'
        : atLevel !== null && atLevel <= Math.max(pace, 1) * daysLeft
          ? 'on-form'
          : perDay > Math.max(15, pace * 3)
            ? 'stretch'
            : 'improve';

  const recent = games.slice(-200).reverse();
  const analyzed = recent.filter((g) => analyses.has(g.id)).length;
  return {
    current,
    gap: goal.target - current,
    daysLeft,
    level,
    levelGames: (outlook.results?.games ?? 0) + (outlook.play?.games ?? 0),
    confidence: outlook.confidence,
    perGame,
    pace,
    needed,
    atLevel,
    improved,
    perDay,
    winShare: expectedScore(needed, current),
    onTrack,
    status,
    focus: focusAreas(recent, analyses),
    lines: practiceLines(recent),
    analyzed,
  };
}

const PHASE_NAME: Record<Phase, string> = { opening: 'opening', middle: 'middlegame', end: 'endgame' };
const PHASE_ADVICE: Record<Phase, string> = {
  opening: 'Practise your weak lines below against the bot until the first 12 moves feel automatic.',
  middle: 'Before each move, check what your opponent threatens and whether any piece is left undefended. The Daily 5 trains exactly this.',
  end: 'Play endgames out against the bot instead of resigning or offering draws, and practise king activity and pawn races.',
};
const TYPE_ADVICE: Partial<Record<string, string>> = {
  'Moved a piece to where it can be taken': 'Before letting go of a piece, ask: can it be captured on that square?',
  'Left a piece undefended': 'After every move, scan for loose pieces: undefended pieces are the easiest targets.',
  'Allowed a fork': 'Watch knight and queen squares that hit two of your pieces at once.',
  'Dropped a pawn': 'Count attackers and defenders on every pawn before pushing or leaving it.',
  'Missed a capture': 'On every move, look for checks, captures and threats first, in that order.',
  'Missed checkmate': 'Look for checks first. Many missed wins start with a forcing check.',
  'Allowed checkmate': 'When your king is short of squares, check every enemy check before moving.',
  'Missed a check': 'Look for checks first: they are the most forcing moves.',
};

/** The habits costing the most, biggest first. */
export function focusAreas(games: Game[], analyses: Map<string, GameAnalysis>): Focus[] {
  const focus: Focus[] = [];
  const analyzed = games.filter((g) => analyses.has(g.id));

  if (analyzed.length >= 5) {
    const errors: Record<Phase, number> = { opening: 0, middle: 0, end: 0 };
    let total = 0;
    for (const game of analyzed)
      for (const m of analyses.get(game.id)!.moves)
        if (m.color === game.color && isError(m.label)) {
          errors[phaseOf(m.ply)]++;
          total++;
        }
    if (total) {
      const [phase, count] = (Object.entries(errors) as [Phase, number][]).sort((a, b) => b[1] - a[1])[0];
      focus.push({
        title: `Your ${PHASE_NAME[phase]}`,
        detail: `${Math.round((count / total) * 100)}% of your mistakes and blunders happen here (${(count / analyzed.length).toFixed(1)} per game).`,
        advice: PHASE_ADVICE[phase],
        weight: count / total,
      });
    }
    const types = tally(findMistakes(analyzed, analyses, 'player'), (m) => m.type);
    const top = types[0];
    if (top) {
      focus.push({
        title: top.name,
        detail: `Your most common error: ${top.count} times in ${analyzed.length} analyzed games.`,
        advice: TYPE_ADVICE[top.name] ?? 'Slow down on moves where the position changes: captures, checks and threats.',
        weight: (top.count / Math.max(1, total)) * 0.9,
      });
    }
  }

  for (const color of ['white', 'black'] as Color[]) {
    const worst = weakOpenings(games, color)[0];
    if (!worst) continue;
    focus.push({
      title: `${worst.name} (you as ${color})`,
      detail: `You score ${Math.round(worst.score * 100)}% here over ${worst.games} games, where ${Math.round(worst.expected * 100)}% is expected.`,
      advice: 'Practise its lines below against the bot, or switch to an opening you score better with.',
      weight: (worst.expected - worst.score) * Math.sqrt(worst.games) * 0.6,
    });
  }

  const losses = games.filter((g) => g.result === 'loss');
  const timed = losses.map(hadTimeTrouble).filter((t): t is boolean => t !== null);
  const trouble = timed.filter(Boolean).length;
  if (timed.length >= 10 && trouble / timed.length >= 0.25) {
    focus.push({
      title: 'Time trouble',
      detail: `In ${Math.round((trouble / timed.length) * 100)}% of your losses you fell below 10% of your clock.`,
      advice: 'Play your opening moves faster and save time for the critical moments. Play one time control slower for a week.',
      weight: (trouble / timed.length) * 0.8,
    });
  }
  return focus.sort((a, b) => b.weight - a.weight).slice(0, 4);
}

/** Opening lines you score badly in, to practise against the bot. */
export function practiceLines(games: Game[]): Line[] {
  return (['white', 'black'] as Color[])
    .flatMap((color) => weakLines(games, color, 3).map((l) => ({ ...l, color })))
    .sort((a, b) => (b.expected - b.score) * Math.sqrt(b.games) - (a.expected - a.score) * Math.sqrt(a.games))
    .slice(0, 5);
}

/**
 * A sparring partner made from your own games: the bot plays what your opponents played
 * against you, at the strength of the target.
 */
export function sparringAccount(goal: Goal, accounts: Account[]): Account {
  const flip = (c: Color): Color => (c === 'white' ? 'black' : 'white');
  return {
    site: goal.site,
    username: `${goal.target}-level`,
    ratings: [],
    games: goalGames(accounts, goal.site, goal.timeClass)
      .reverse()
      .map((g) => ({ ...g, color: flip(g.color), myRating: goal.target, oppRating: g.myRating })),
    limit: 0,
    syncedAt: 0,
  };
}

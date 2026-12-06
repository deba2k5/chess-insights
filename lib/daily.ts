'use client';
import { useEffect, useState } from 'react';
import { isError, type GameAnalysis, type MoveReview } from './analysis';
import { puzzleWhy } from './explain';
import type { Game } from './types';

/** One position from your own games where you went wrong. */
export interface Puzzle {
  id: string;
  game: Game;
  move: MoveReview;
  /** Why the move played was wrong; worked out when a puzzle is shown. */
  why: () => string;
}

export const DAILY_COUNT = 5;
const KEY = 'chess-insights-daily';
const EVENT = 'chess-insights-daily';

export interface DailyState {
  /** The day the solved list belongs to, as YYYY-MM-DD in local time. */
  day: string;
  solved: string[];
  streak: number;
  best: number;
  /** Last day all five were solved. */
  lastComplete: string | null;
}

/** YYYY-MM-DD in local time, `offset` days from `time`. */
export function dayKey(time = Date.now(), offset = 0): string {
  const date = new Date(time);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function read(): DailyState {
  const empty: DailyState = { day: dayKey(), solved: [], streak: 0, best: 0, lastComplete: null };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DailyState | null;
    if (!saved) return empty;
    // A new day starts with nothing solved.
    return saved.day === empty.day ? saved : { ...saved, day: empty.day, solved: [] };
  } catch {
    return empty;
  }
}

/** The streak still counts if the last full day was today or yesterday. */
export const liveStreak = (state: DailyState, now = Date.now()) =>
  state.lastComplete === dayKey(now) || state.lastComplete === dayKey(now, -1) ? state.streak : 0;

/** Daily progress, shared by every component that shows it. */
export function useDaily() {
  const [state, setState] = useState<DailyState | null>(null);
  useEffect(() => {
    const refresh = () => setState(read());
    refresh();
    window.addEventListener(EVENT, refresh);
    window.addEventListener('storage', refresh);
    // Midnight passes while the page stays open.
    const timer = setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener(EVENT, refresh);
      window.removeEventListener('storage', refresh);
      clearInterval(timer);
    };
  }, []);

  /** Mark one of today's puzzles solved; finishing all of them extends the streak. */
  function solve(id: string, total: number) {
    const now = read();
    if (now.solved.includes(id)) return;
    const solved = [...now.solved, id];
    let { streak, best, lastComplete } = now;
    if (solved.length >= total && lastComplete !== now.day) {
      streak = lastComplete === dayKey(Date.now(), -1) ? streak + 1 : 1;
      best = Math.max(best, streak);
      lastComplete = now.day;
    }
    const next = { ...now, solved, streak, best, lastComplete };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    setState(next);
    window.dispatchEvent(new Event(EVENT));
  }

  return { state, streak: state ? liveStreak(state) : 0, solve };
}

/** Small seeded random numbers, so everyone gets the same five puzzles all day. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Every position where you made a mistake, miss or blunder and the engine knows the answer. */
export function allPuzzles(games: Game[], analyses: Map<string, GameAnalysis>): Puzzle[] {
  return games.flatMap((game) =>
    (analyses.get(game.id)?.moves ?? [])
      .filter((m) => m.color === game.color && m.best && isError(m.label))
      .map((move) => ({ id: `${game.id}:${move.ply}`, game, move, why: () => puzzleWhy(analyses.get(game.id)!, move.ply) })),
  );
}

/**
 * Today's five: drawn from your most recent mistakes, the same all day, and a different set
 * tomorrow. Mistakes from the last 100 games are preferred, since they are what you do now.
 */
export function dailyPuzzles(puzzles: Puzzle[], day = dayKey()): Puzzle[] {
  const recent = [...puzzles].sort((a, b) => b.game.date - a.game.date).slice(0, 150);
  const random = seeded(day);
  const pool = [...recent];
  const picked: Puzzle[] = [];
  while (picked.length < DAILY_COUNT && pool.length) picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return picked;
}

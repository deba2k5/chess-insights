'use client';
import { useEffect, useRef, useState } from 'react';
import { analyzeGame, type GameAnalysis } from './analysis';
import { Engine } from './engine';
import type { Game } from './types';
import { loadBook } from './openings';

const DEPTH = 10;

/** Batch analysis that keeps running while the user moves between tabs. */
export function useAnalyzer(onAnalyzed: (a: GameAnalysis) => void) {
  const [progress, setProgress] = useState('');
  const [running, setRunning] = useState(false);
  const engine = useRef<Engine | null>(null);

  useEffect(() => () => engine.current?.close(), []);

  async function run(games: Game[]) {
    if (engine.current || !games.length) return;
    const current = new Engine();
    const book = await loadBook().catch(() => undefined);
    engine.current = current;
    setRunning(true);
    let done = 0;
    try {
      for (const game of games) {
        onAnalyzed(
          await analyzeGame(game.id, game.moves, DEPTH, (f, d) => current.search(f, d), (position, total) =>
            setProgress(`Analyzing game ${done + 1} of ${games.length} (position ${position} of ${total})`),
          book,
          ),
        );
        done++;
      }
      setProgress(`Analyzed ${done} games.`);
    } catch (e) {
      const message = (e as Error).message;
      setProgress(message === 'Analysis cancelled' ? `Stopped after ${done} games. They are saved.` : message);
    } finally {
      current.close();
      engine.current = null;
      setRunning(false);
    }
  }

  return { progress, running, run, stop: () => engine.current?.close() };
}

export type Analyzer = ReturnType<typeof useAnalyzer>;

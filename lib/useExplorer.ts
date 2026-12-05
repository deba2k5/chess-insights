'use client';
import { Chess } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { gradeMove, type Evaluation, type Label } from './analysis';
import { Engine } from './engine';

/** One move of a line you try out during a review. */
export interface LineMove {
  fenBefore: string;
  fen: string;
  san: string;
  uci: string;
  by: 'you' | 'engine';
  /** Your moves are graded once the engine has looked at them. */
  label?: Label;
}

const DEPTH = 12;

/**
 * Try your own moves from any position of a game. Each move you play is graded the same way as
 * the game's moves, and the engine can answer it, so you can play a line out.
 * `known` supplies evaluations the game analysis already has.
 */
export function useExplorer(known: (fen: string) => Evaluation | undefined) {
  const [line, setLine] = useState<LineMove[]>([]);
  const [thinking, setThinking] = useState(false);
  const [, setVersion] = useState(0);
  const cache = useRef(new Map<string, Evaluation>());
  const waiting = useRef(new Map<string, Promise<Evaluation>>());
  const engine = useRef<Engine | null>(null);
  // Changes whenever the line is cut, so answers for a line that is gone are dropped.
  const generation = useRef(0);

  useEffect(() => () => engine.current?.close(), []);

  const evalOf = (fen: string) => known(fen) ?? cache.current.get(fen);

  function evaluate(fen: string): Promise<Evaluation> {
    const ready = evalOf(fen);
    if (ready) return Promise.resolve(ready);
    let search = waiting.current.get(fen);
    if (!search) {
      const position = new Chess(fen);
      if (position.isCheckmate()) search = Promise.resolve({ mate: 0, cp: position.turn() === 'w' ? -10000 : 10000 });
      else if (position.isDraw()) search = Promise.resolve({ cp: 0 });
      else search = (engine.current ??= new Engine()).search(fen, DEPTH);
      waiting.current.set(fen, search);
      search.then(
        (e) => {
          cache.current.set(fen, e);
          waiting.current.delete(fen);
          setVersion((v) => v + 1);
        },
        () => waiting.current.delete(fen),
      );
    }
    return search;
  }

  /**
   * Play a move from `fenBefore`. Returns its SAN, or null when it is illegal.
   * `previous` is the move before it, used to spot a missed chance or a plain recapture.
   */
  function play(fenBefore: string, from: string, to: string, reply: boolean, previous?: { uci: string; fenBefore: string }) {
    const chess = new Chess(fenBefore);
    let made;
    try {
      made = chess.move({ from, to, promotion: 'q' });
    } catch {
      return null;
    }
    const move: LineMove = { fenBefore, fen: chess.fen(), san: made.san, uci: from + to + (made.promotion ?? ''), by: 'you' };
    const gen = generation.current;
    setLine((l) => [...l, move]);
    setThinking(true);
    (async () => {
      const [before, after, earlier] = await Promise.all([
        evaluate(fenBefore),
        evaluate(move.fen),
        previous ? evaluate(previous.fenBefore) : undefined,
      ]);
      if (gen !== generation.current) return;
      const { label } = gradeMove(fenBefore, move.uci, before, after, { previous: previous?.uci, earlier });
      setLine((l) => l.map((m) => (m === move ? { ...m, label } : m)));
      const next = new Chess(move.fen);
      if (reply && after.best && !next.isGameOver()) {
        const answer = next.move({ from: after.best.slice(0, 2), to: after.best.slice(2, 4), promotion: after.best[4] });
        setLine((l) => [...l, { fenBefore: move.fen, fen: next.fen(), san: answer.san, uci: after.best!, by: 'engine' }]);
        evaluate(next.fen()).catch(() => {});
      }
    })()
      .catch(() => {})
      .finally(() => gen === generation.current && setThinking(false));
    return made.san;
  }

  /** Keep the first `length` moves of the line. */
  function cut(length: number) {
    generation.current++;
    setThinking(false);
    setLine((l) => (l.length > length ? l.slice(0, length) : l));
  }

  return { line, thinking, evalOf, play, cut, undo: () => cut(Math.max(0, line.length - 1)) };
}

'use client';
import { Chess, type Square } from 'chess.js';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD } from '@/lib/theme';
import { isError, type GameAnalysis } from '@/lib/analysis';
import type { Analyzer } from '@/lib/useAnalyzer';
import type { Account, Game } from '@/lib/types';
import AnalyzeButtons from './AnalyzeButtons';
import DailyTraining from './DailyTraining';
import GoalCoach from './GoalCoach';
import { gameTitle } from './Review';
import { puzzleWhy } from '@/lib/explain';

export default function Training({
  accounts,
  games,
  analyses,
  analyzer,
}: {
  accounts: Account[];
  games: Game[];
  analyses: Map<string, GameAnalysis>;
  analyzer: Analyzer;
}) {
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [solved, setSolved] = useState('');
  const [picked, setPicked] = useState('');

  const puzzles = games.flatMap((game) =>
    (analyses.get(game.id)?.moves ?? [])
      .filter((m) => m.color === game.color && m.best && isError(m.label))
      .map((move) => ({ game, move })),
  );
  const puzzle = puzzles.length ? puzzles[index % puzzles.length] : undefined;

  function go(next: number) {
    setIndex(next);
    setMessage('');
    setSolved('');
    setPicked('');
  }

  /** Tap a piece, then its destination: dragging is awkward on a phone. */
  function tap(square: string) {
    if (!puzzle || solved) return;
    if (picked && picked !== square) {
      const moved = new Chess(puzzle.move.fenBefore).moves({ square: picked as Square, verbose: true }).some((m) => m.to === square);
      if (moved) {
        attempt(picked, square);
        return setPicked('');
      }
    }
    const position = new Chess(puzzle.move.fenBefore);
    setPicked(position.get(square as Square)?.color === position.turn() ? square : '');
  }

  function attempt(from: string, to: string): boolean {
    if (!puzzle || solved) return false;
    const chess = new Chess(puzzle.move.fenBefore);
    const promotion = puzzle.move.best![4] ?? 'q';
    try {
      const played = chess.move({ from, to, promotion });
      if (from + to !== puzzle.move.best!.slice(0, 4)) {
        setMessage(`${played.san} is not the engine's choice. Try again.`);
        return false;
      }
      setSolved(chess.fen());
      const analysis = analyses.get(puzzle.game.id);
      setMessage(`Correct: ${played.san}. In the game you played ${puzzle.move.san}.${analysis ? ` ${puzzleWhy(analysis, puzzle.move.ply)}` : ''}`);
      return true;
    } catch {
      return false;
    }
  }

  const everyGame = accounts.flatMap((a) => a.games);

  return (
    <>
    <DailyTraining games={everyGame} analyses={analyses} analyzer={analyzer} />
    <GoalCoach accounts={accounts} analyses={analyses} analyzer={analyzer} />
    <section className="card">
      <h2>All puzzles from your mistakes</h2>
      <AnalyzeButtons analyzer={analyzer} analyses={analyses} choices={[{ label: '5 recent games', games: games.filter((g) => !analyses.has(g.id)).slice(0, 5) }]} />
      {puzzle ? (
        <div className="split" style={{ marginTop: 14 }}>
          <div className="board">
            <Chessboard
              options={{
                ...BOARD,
                position: solved || puzzle.move.fenBefore,
                boardOrientation: puzzle.game.color,
                squareStyles: picked && !solved ? { [picked]: { boxShadow: 'inset 0 0 0 4px #338ced' } } : {},
                onSquareClick: ({ square }) => tap(square),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  !!targetSquare && attempt(sourceSquare, targetSquare),
              }}
            />
          </div>
          <div className="side">
            <p>
              <strong>Puzzle {(index % puzzles.length) + 1} of {puzzles.length}:</strong> find the best move for{' '}
              {puzzle.game.color}.
            </p>
            <p className="muted">{gameTitle(puzzle.game)}, move {Math.floor(puzzle.move.ply / 2) + 1}</p>
            <p>{message}</p>
            <div className="row">
              <button onClick={() => setMessage(`Best: ${puzzle.move.bestSan}. You played ${puzzle.move.san}.`)}>
                Show answer
              </button>
              <button onClick={() => go((index + 1) % puzzles.length)}>Next puzzle</button>
            </div>
          </div>
        </div>
      ) : (
        <p className="muted">No puzzles yet. Analyze some games first.</p>
      )}
    </section>
    </>
  );
}

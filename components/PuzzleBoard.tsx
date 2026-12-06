'use client';
import { Chess, type Square } from 'chess.js';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Puzzle } from '@/lib/daily';
import { BOARD } from '@/lib/theme';

/**
 * Find the move you missed. Solving it calls `onSolved`; showing the answer draws it as an
 * arrow, and you still play it to finish the puzzle.
 */
export default function PuzzleBoard({ puzzle, onSolved, solvedBefore }: { puzzle: Puzzle; onSolved: () => void; solvedBefore: boolean }) {
  const [solved, setSolved] = useState('');
  const [message, setMessage] = useState('');
  const [picked, setPicked] = useState('');
  const [shown, setShown] = useState(false);
  const best = puzzle.move.best!;

  function attempt(from: string, to: string): boolean {
    if (solved) return false;
    const chess = new Chess(puzzle.move.fenBefore);
    try {
      const played = chess.move({ from, to, promotion: best[4] ?? 'q' });
      if (from + to !== best.slice(0, 4)) {
        setMessage(`${played.san} is not it. Look for checks, captures and threats.`);
        return false;
      }
      setSolved(chess.fen());
      setMessage(`Correct: ${played.san}! In the game you played ${puzzle.move.san}. ${puzzle.why()}`);
      onSolved();
      return true;
    } catch {
      return false;
    }
  }

  function tap(square: string) {
    if (solved) return;
    if (picked && picked !== square) {
      const legal = new Chess(puzzle.move.fenBefore).moves({ square: picked as Square, verbose: true }).some((m) => m.to === square);
      if (legal) {
        attempt(picked, square);
        return setPicked('');
      }
    }
    const position = new Chess(puzzle.move.fenBefore);
    setPicked(position.get(square as Square)?.color === position.turn() ? square : '');
  }

  return (
    <div className="split puzzle">
      <div className="board">
        <Chessboard
          options={{
            ...BOARD,
            position: solved || puzzle.move.fenBefore,
            boardOrientation: puzzle.game.color,
            squareStyles: picked && !solved ? { [picked]: { boxShadow: 'inset 0 0 0 4px #338ced' } } : {},
            arrows: shown && !solved ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: '#338ced' }] : [],
            onSquareClick: ({ square }) => tap(square),
            onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && attempt(sourceSquare, targetSquare),
          }}
        />
      </div>
      <div className="side">
        <p>
          <strong>Find the best move for {puzzle.game.color}.</strong>
        </p>
        <p className="muted">
          From your {puzzle.game.timeClass} game against {puzzle.game.oppName}, move {Math.floor(puzzle.move.ply / 2) + 1}.
          You played {puzzle.move.san} there.
        </p>
        <p className={solved ? 'puzzle-ok' : ''} aria-live="polite">
          {message || (solvedBefore ? 'Already solved today. Play it again for practice.' : '')}
        </p>
        {!solved && (
          <button onClick={() => { setShown(true); setMessage(`The answer is ${puzzle.move.bestSan}. ${puzzle.why()} Play it on the board to finish.`); }}>
            Show answer
          </button>
        )}
      </div>
    </div>
  );
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD } from '@/lib/theme';
import { winChance, type Evaluation, type GameAnalysis } from '@/lib/analysis';
import { Engine } from '@/lib/engine';
import { findDeviation, parseRepertoire, type Deviation } from '@/lib/repertoire';
import type { Color, Game } from '@/lib/types';

const SHOWN = 30;
const KEY = (color: Color) => `repertoire:${color}`;
const EXAMPLE: Record<Color, string> = {
  white: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4',
  black: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5\n1. d4 d5 2. c4 e6 3. Nc3 Nf6',
};

export default function RepertoireCheck({ games, analyses }: { games: Game[]; analyses: Map<string, GameAnalysis> }) {
  const [color, setColor] = useState<Color>('white');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Deviation | null>(null);
  const [costs, setCosts] = useState(new Map<string, number>());
  const [status, setStatus] = useState('');
  const engine = useRef<Engine | null>(null);

  useEffect(() => setText(localStorage.getItem(KEY(color)) ?? ''), [color]);
  useEffect(() => () => engine.current?.close(), []);

  const { moves, errors } = parseRepertoire(text);
  const mine = games.filter((g) => g.color === color);
  const deviations = moves.size
    ? mine.map((g) => findDeviation(g, moves)).filter((d): d is Deviation => d !== null)
    : [];
  const shown = deviations.slice(0, SHOWN);
  const yours = deviations.filter((d) => d.by === 'you').length;
  const keyOf = (d: Deviation) => `${d.game.id}:${d.ply}`;

  /** Change in the player's winning chance caused by the move that left the line. */
  function swing(d: Deviation, before: Evaluation, after: Evaluation) {
    const change = winChance(after) - winChance(before);
    return d.game.color === 'white' ? change : -change;
  }

  function cost(d: Deviation): number | undefined {
    const done = analyses.get(d.game.id);
    return done ? swing(d, done.evals[d.ply], done.evals[d.ply + 1]) : costs.get(keyOf(d));
  }

  async function measure() {
    engine.current = new Engine();
    try {
      const todo = shown.filter((d) => cost(d) === undefined);
      for (const [i, d] of todo.entries()) {
        setStatus(`Measuring ${i + 1} of ${todo.length}…`);
        const before = await engine.current.search(d.fenBefore, 12);
        // A finished game needs no search: the move either mated or drew.
        const after = d.played.endsWith('#')
          ? { mate: 0, cp: d.fenAfter.split(' ')[1] === 'w' ? -10000 : 10000 }
          : await engine.current.search(d.fenAfter, 12);
        setCosts((map) => new Map(map).set(keyOf(d), swing(d, before, after)));
      }
      setStatus('');
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      engine.current?.close();
    }
  }

  const format = (value: number | undefined) =>
    value === undefined ? '–' : `${Math.round(value * 100) > 0 ? '+' : ''}${Math.round(value * 100) || 0}%`;

  return (
    <>
      <section className="card">
        <h2>Repertoire check</h2>
        <div className="row toggles">
          {(['white', 'black'] as Color[]).map((c) => (
            <button key={c} className={c === color ? 'active' : ''} onClick={() => { setColor(c); setSelected(null); }}>
              As {c}
            </button>
          ))}
        </div>
        <p className="muted">Type the lines you want to play as {color}, one per line. They are saved in this browser.</p>
        <textarea
          rows={5}
          style={{ width: '100%' }}
          placeholder={EXAMPLE[color]}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            localStorage.setItem(KEY(color), e.target.value);
            setSelected(null);
          }}
        />
        {errors.map((e) => <p key={e} className="error">{e}</p>)}
      </section>

      {moves.size > 0 && (
        <section className="card">
          <p>
            Of {mine.length} games as {color}, <strong>{yours}</strong> left your lines on your move,{' '}
            <strong>{deviations.length - yours}</strong> on the opponent&apos;s move, and{' '}
            {mine.length - deviations.length} stayed in them to the end.
          </p>
          <div className="row">
            <button className="primary" onClick={measure} disabled={!!status.startsWith('Measuring') || !shown.length}>
              Measure cost of the {shown.length} latest
            </button>
            <span className="muted">{status}</span>
          </div>
          {selected && (
            <div className="board" style={{ marginTop: 12 }}>
              <Chessboard options={{ ...BOARD, position: selected.fenBefore, boardOrientation: color, allowDragging: false }} />
              <p>
                Your line: <strong>{selected.expected.join(' or ')}</strong>. Played: <strong>{selected.played}</strong>{' '}
                (by {selected.by}).
              </p>
            </div>
          )}
          <table className="stack">
            <thead>
              <tr>
                <th>Date</th><th>Opponent</th><th className="num">Move</th><th>Left by</th><th>Played</th>
                <th>Your line</th><th className="num">Your win chance</th><th>Result</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={keyOf(d)} className="click" onClick={() => setSelected(d)}>
                  <td data-label="Date">{new Date(d.game.date).toLocaleDateString()}</td>
                  <td data-label="Opponent">{d.game.oppName}</td>
                  <td className="num" data-label="Move">{Math.floor(d.ply / 2) + 1}</td>
                  <td data-label="Left by">{d.by}</td>
                  <td data-label="Played">{d.played}</td>
                  <td data-label="Your line">{d.expected.join(' or ')}</td>
                  <td className="num" data-label="Your win chance">{format(cost(d))}</td>
                  <td data-label="Result">{d.game.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            A negative number after your own move is what leaving the line cost you. A positive number after the
            opponent&apos;s move is what you were offered.
          </p>
        </section>
      )}
    </>
  );
}

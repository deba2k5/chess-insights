'use client';
import { Chess } from 'chess.js';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD } from '@/lib/theme';
import { family } from '@/lib/openings';
import { breakdown, moveTree } from '@/lib/stats';
import type { Color, Game } from '@/lib/types';
import { pct, RecordTable } from './Wdl';

export default function Openings({ games }: { games: Game[] }) {
  const [color, setColor] = useState<Color>('white');
  const [minimum, setMinimum] = useState(games.length < 100 ? 2 : 20);
  const [detailed, setDetailed] = useState(false);
  const [line, setLine] = useState<string[]>([]);

  const mine = games.filter((g) => g.color === color);
  const rows = breakdown(mine, (g) => (detailed ? g.opening ?? 'Unclassified' : family(g.opening)));
  const ranked = rows
    .filter((r) => r.games >= minimum && r.name !== 'Unclassified')
    .sort((a, b) => b.score - a.score);
  const best = ranked.slice(0, 3);
  const worst = ranked.slice(3).slice(-3).reverse();
  const { matching, next } = moveTree(mine, line);

  const chess = new Chess();
  for (const move of line) chess.move(move);

  return (
    <>
      <div className="row toggles" style={{ marginTop: 16 }}>
        {(['white', 'black'] as Color[]).map((c) => (
          <button key={c} className={c === color ? 'active' : ''} onClick={() => { setColor(c); setLine([]); }}>
            As {c}
          </button>
        ))}
        <label>
          Rank openings with at least{' '}
          <select value={minimum} onChange={(e) => setMinimum(+e.target.value)}>
            {[2, 5, 10, 20, 50].map((n) => <option key={n}>{n}</option>)}
          </select>{' '}
          games
        </label>
        <label>
          <input type="checkbox" checked={detailed} onChange={(e) => setDetailed(e.target.checked)} /> Show
          variations
        </label>
      </div>

      <div className="grid">
        {[
          { title: 'Best openings', list: best },
          { title: 'Worst openings', list: worst },
        ].map(({ title, list }) => (
          <section className="card" key={title}>
            <h2>{title}</h2>
            {list.length ? (
              <ul className="bars">
                {list.map((r) => (
                  <li key={r.name}>
                    <span className="bar-name">{r.name}</span>
                    <span className="bar-value"><b>{pct(r.score)}</b> score</span>
                    <span className="bar-track" aria-hidden>
                      <span style={{ width: pct(r.score) }} />
                      <i style={{ left: pct(r.expected) }} />
                    </span>
                    <small>
                      {r.games} games · expected {pct(r.expected)} (the white mark){r.games < 20 ? ' · low confidence' : ''}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Not enough openings with {minimum}+ games. Lower the minimum.</p>
            )}
          </section>
        ))}
      </div>

      <section className="card">
        <h2>Move explorer</h2>
        <div className="split">
          <div className="board">
            <Chessboard options={{ ...BOARD, position: chess.fen(), boardOrientation: color, allowDragging: false }} />
          </div>
          <div className="side">
            <div className="row">
              <button disabled={!line.length} onClick={() => setLine(line.slice(0, -1))}>Back</button>
              <button disabled={!line.length} onClick={() => setLine([])}>Start</button>
              <span className="muted">
                {line.join(' ') || 'Starting position'} · {matching.length} games
              </span>
            </div>
            <RecordTable title="Move" rows={next.slice(0, 12)} onPick={(move) => setLine([...line, move])} />
          </div>
        </div>
      </section>

      <section className="card">
        <h2>All openings as {color}</h2>
        <RecordTable title="Opening" rows={rows.slice(0, 40)} />
      </section>
    </>
  );
}

'use client';
import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { BOARD } from '@/lib/theme';
import type { GameAnalysis } from '@/lib/analysis';
import { family } from '@/lib/openings';
import { findMistakes, findTraps, tally, type Mistake } from '@/lib/patterns';
import type { Game } from '@/lib/types';
import { pct } from './Wdl';

const PIECES: Record<string, string> = { N: 'Knight', B: 'Bishop', R: 'Rook', Q: 'Queen', K: 'King', O: 'Castling' };
const piece = (san: string) => PIECES[san[0]] ?? 'Pawn';
const moveNumber = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}`;

function CountTable({ title, rows, total }: { title: string; rows: { name: string; count: number }[]; total: number }) {
  return (
    <table>
      <thead>
        <tr><th>{title}</th><th className="num">Times</th><th className="num">Share</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td>{r.name}</td>
            <td className="num">{r.count}</td>
            <td className="num">{pct(r.count / total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Traps({ title, note, mistakes }: { title: string; note: string; mistakes: Mistake[] }) {
  const [selected, setSelected] = useState(0);
  const traps = findTraps(mistakes).slice(0, 10);
  const trap = traps[Math.min(selected, traps.length - 1)];
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted">{note}</p>
      {trap ? (
        <div className="split">
          <div className="board">
            <Chessboard
              options={{
                ...BOARD,
                position: trap.example.fenAfter,
                boardOrientation: trap.example.move.color === 'white' ? 'black' : 'white',
                allowDragging: false,
              }}
            />
            <p>
              After {moveNumber(trap.example.move.ply)} {trap.example.move.san}, the engine answers{' '}
              <strong>{trap.example.punish}</strong>.
            </p>
            <a href={trap.example.game.url} target="_blank" rel="noreferrer">Open an example game</a>
          </div>
          <div className="side">
            <table className="stack">
              <thead>
                <tr><th>Bad move</th><th>Punish with</th><th>Opening</th><th className="num">Seen</th><th className="num">Win chance lost</th></tr>
              </thead>
              <tbody>
                {traps.map((t, i) => (
                  <tr key={i} className={t === trap ? 'click selected' : 'click'} onClick={() => setSelected(i)}>
                    <td data-label="Bad move">{moveNumber(t.example.move.ply)} {t.example.move.san}</td>
                    <td data-label="Punish with">{t.example.punish}</td>
                    <td data-label="Opening">{family(t.example.game.opening)}</td>
                    <td className="num" data-label="Seen">{t.count}</td>
                    <td className="num" data-label="Win chance lost">{pct(t.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="muted">None found in the analyzed games yet.</p>
      )}
    </section>
  );
}

/** What one side keeps getting wrong in the given games. */
export default function MistakeReport({
  games,
  analyses,
  who,
  scouting = false,
}: {
  games: Game[];
  analyses: Map<string, GameAnalysis>;
  /** Name for the imported player in headings, e.g. "You" or a username. */
  who: string;
  /** True when the imported player is someone you will face. */
  scouting?: boolean;
}) {
  const reviewed = games.filter((g) => analyses.has(g.id));
  if (!reviewed.length) return <p className="muted">No analyzed games here yet.</p>;

  const own = findMistakes(reviewed, analyses, 'player');
  const theirs = findMistakes(reviewed, analyses, 'opponent');
  const bestMoves = tally(own, (m) => (m.move.bestSan ? `${m.move.bestSan} (${m.move.color})` : undefined))
    .filter((r) => r.count > 1)
    .slice(0, 8);
  const openings = tally(reviewed, (g) => `${family(g.opening)} (${g.color})`).slice(0, 8);
  const types = tally(own, (m) => m.type);

  return (
    <>
      <p className="muted">
        Based on {reviewed.length} analyzed games of {games.length}. Mistake types are rule-of-thumb readings of the
        engine&apos;s reply, not certainties.
      </p>
      {types.length > 0 && (
        <p>
          Most repeated mistake types for {who === 'You' ? 'you' : who}:{' '}
          <strong>
            {types.slice(0, 3).map((t) => `${t.name.toLowerCase()} (${t.count} of ${own.length})`).join(', ')}
          </strong>
          .
        </p>
      )}
      <div className="grid wide">
        <section className="card">
          <h2>{who}: repeated mistake types</h2>
          <CountTable title="Type" rows={types} total={own.length} />
        </section>
        <section className="card">
          <h2>The other side: repeated mistake types</h2>
          <CountTable title="Type" rows={tally(theirs, (m) => m.type)} total={theirs.length} />
        </section>
        <section className="card">
          <h2>Best moves most often missed</h2>
          {bestMoves.length ? (
            <CountTable title="Move" rows={bestMoves} total={own.length} />
          ) : (
            <p className="muted">No single move was missed twice yet.</p>
          )}
          <h2 style={{ marginTop: 14 }}>Piece that should have moved</h2>
          <CountTable
            title="Piece"
            rows={tally(own, (m) => (m.move.bestSan ? piece(m.move.bestSan) : undefined))}
            total={own.length}
          />
        </section>
        <section className="card">
          <h2>Openings in these games</h2>
          <table>
            <thead>
              <tr><th>Opening</th><th className="num">Games</th><th className="num">Mistakes per game</th></tr>
            </thead>
            <tbody>
              {openings.map((o) => (
                <tr key={o.name}>
                  <td>{o.name}</td>
                  <td className="num">{o.count}</td>
                  <td className="num">
                    {(own.filter((m) => o.list.includes(m.game)).length / o.count).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <Traps
        title={scouting ? `Traps to set: early mistakes by ${who}` : 'Traps to use: what your opponents get wrong'}
        note="Positions from the first 15 moves, with the engine's punishment. Rows seen once are single examples, not habits."
        mistakes={scouting ? own : theirs}
      />
      <Traps
        title={scouting ? `Be careful: early mistakes made against ${who}` : 'Traps to avoid: your early mistakes'}
        note="The board shows the position after the bad move."
        mistakes={scouting ? theirs : own}
      />
    </>
  );
}

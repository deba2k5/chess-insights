'use client';
import { isError, type GameAnalysis } from '@/lib/analysis';
import { breakdown, hadTimeTrouble, hourBucket, lengthBucket, ratingGapBucket, summarize } from '@/lib/stats';
import type { Game } from '@/lib/types';
import { pct, RecordTable } from './Wdl';

const phase = (ply: number) => (ply < 24 ? 'Moves 1–12' : ply < 60 ? 'Moves 13–30' : 'Move 31 onward');

export default function Insights({ games, analyses }: { games: Game[]; analyses: Map<string, GameAnalysis> }) {
  const losses = games.filter((g) => g.result === 'loss');
  const lossReasons = breakdown(losses, (g) => g.termination);
  const clocked = games.filter((g) => hadTimeTrouble(g) !== null);
  const pressed = clocked.filter((g) => hadTimeTrouble(g));
  const calm = clocked.filter((g) => !hadTimeTrouble(g));

  const reviewed = games.filter((g) => analyses.has(g.id));
  const errors = { 'Moves 1–12': 0, 'Moves 13–30': 0, 'Move 31 onward': 0 };
  const moves = { ...errors };
  for (const g of reviewed) {
    for (const m of analyses.get(g.id)!.moves) {
      if (m.color !== g.color) continue;
      moves[phase(m.ply)]++;
      if (isError(m.label)) errors[phase(m.ply)]++;
    }
  }

  const tables = [
    { title: 'Opponent strength', rows: breakdown(games, ratingGapBucket) },
    { title: 'Time of day (your local time)', rows: breakdown(games, hourBucket).sort((a, b) => a.name.localeCompare(b.name)) },
    { title: 'Game length', rows: breakdown(games, lengthBucket).sort((a, b) => a.name.localeCompare(b.name)) },
  ];

  return (
    <>
      <section className="card">
        <h2>Time trouble</h2>
        {clocked.length ? (
          <div className="stats">
            <div>
              <strong>{pct(pressed.length / clocked.length)}</strong>
              <span>of {clocked.length} timed games your clock fell below 10%</span>
            </div>
            <div>
              <strong>{pct(summarize(pressed).score)}</strong>
              <span>your score in those games</span>
            </div>
            <div>
              <strong>{pct(summarize(calm).score)}</strong>
              <span>your score in the rest</span>
            </div>
          </div>
        ) : (
          <p className="muted">No clock data.</p>
        )}
      </section>

      <section className="card">
        <h2>How you lose</h2>
        <ul className="bars">
          {lossReasons.map((r) => (
            <li key={r.name}>
              <span className="bar-name">{r.name}</span>
              <span className="bar-value">
                <b>{pct(r.games / losses.length)}</b> · {r.games}
              </span>
              <span className="bar-track" aria-hidden>
                <span style={{ width: pct(r.games / losses.length), background: 'var(--loss)' }} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {tables.map((t) => (
        <section className="card" key={t.title}>
          <h2>{t.title}</h2>
          <RecordTable title={t.title} rows={t.rows} />
        </section>
      ))}

      <section className="card">
        <h2>Mistakes by stage of the game</h2>
        {reviewed.length ? (
          <>
            <p className="muted">From {reviewed.length} analyzed games.</p>
            <table className="stack">
              <thead>
                <tr><th>Stage</th><th className="num">Your moves</th><th className="num">Mistakes + blunders</th><th className="num">Per 100 moves</th></tr>
              </thead>
              <tbody>
                {(Object.keys(errors) as (keyof typeof errors)[]).map((k) => (
                  <tr key={k}>
                    <td className="lead">{k}</td>
                    <td className="num" data-label="Your moves">{moves[k]}</td>
                    <td className="num" data-label="Mistakes + blunders">{errors[k]}</td>
                    <td className="num" data-label="Per 100 moves">{moves[k] ? ((errors[k] / moves[k]) * 100).toFixed(1) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="muted">Analyze some games (Games or Training tab) to see this.</p>
        )}
      </section>
    </>
  );
}

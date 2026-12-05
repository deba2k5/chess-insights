'use client';
import { family } from '@/lib/openings';
import { numbered, weakLines, weakOpenings } from '@/lib/opponent';
import { breakdown, hadTimeTrouble, summarize } from '@/lib/stats';
import type { Color, Game } from '@/lib/types';
import { pct, RecordTable } from './Wdl';

export default function ScoutReport({ games, onPractise }: { games: Game[]; onPractise: (youPlay: Color, moves: string[]) => void }) {
  const losses = games.filter((g) => g.result === 'loss');
  const reasons = breakdown(losses, (g) => g.termination).slice(0, 4);
  const clocked = games.filter((g) => hadTimeTrouble(g) !== null);
  const pressed = clocked.filter((g) => hadTimeTrouble(g));

  return (
    <>
      <section className="card">
        <h2>How they lose</h2>
        <div className="tiles">
          {reasons.map((r) => (
            <div className="tile" key={r.name}>
              <span className="label">{r.name}</span>
              <strong>{pct(r.games / losses.length)}</strong>
              <small>{r.games} of {losses.length} losses</small>
            </div>
          ))}
          {clocked.length > 0 && (
            <div className="tile">
              <span className="label">Time trouble</span>
              <strong>{pct(pressed.length / clocked.length)}</strong>
              <small>of games; they score {pct(summarize(pressed).score)} in those</small>
            </div>
          )}
        </div>
      </section>

      {(['white', 'black'] as Color[]).map((theirs) => {
        const you: Color = theirs === 'white' ? 'black' : 'white';
        const mine = games.filter((g) => g.color === theirs);
        const lines = weakLines(games, theirs);
        const weak = weakOpenings(games, theirs).slice(0, 4);
        return (
          <section className="card" key={theirs}>
            <h2>When they have {theirs} (you have {you})</h2>
            {weak.length ? (
              <p>
                Weakest openings:{' '}
                {weak.map((w) => `${w.name} (${pct(w.score)} score, expected ${pct(w.expected)}, ${w.games} games)`).join('; ')}.
              </p>
            ) : (
              <p className="muted">No opening where they clearly underperform.</p>
            )}
            {lines.length > 0 && (
              <table className="stack">
                <thead>
                  <tr>
                    <th>Weak line</th><th>Opening</th><th className="num">Games</th><th className="num">Their score</th>
                    <th className="num">Expected</th><th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.moves.join(' ')}>
                      <td className="lead wrap">{numbered(l.moves)}</td>
                      <td data-label="Opening">{l.opening}</td>
                      <td className="num" data-label="Games">{l.games}{l.games < 10 && <span className="muted"> · few</span>}</td>
                      <td className="num" data-label="Their score">{pct(l.score)}</td>
                      <td className="num muted" data-label="Expected">{pct(l.expected)}</td>
                      <td className="act"><button onClick={() => onPractise(you, l.moves)}>Practise</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ marginTop: 16 }}>
              <RecordTable title={`Their most played as ${theirs}`} rows={breakdown(mine, (g) => family(g.opening)).slice(0, 8)} />
            </div>
          </section>
        );
      })}
    </>
  );
}

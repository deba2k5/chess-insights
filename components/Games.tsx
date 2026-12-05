'use client';
import { useState } from 'react';
import type { GameAnalysis } from '@/lib/analysis';
import { family } from '@/lib/openings';
import { myGameRating } from '@/lib/rating';
import { SITE_NAME, type Game } from '@/lib/types';
import type { Analyzer } from '@/lib/useAnalyzer';
import AnalyzeButtons from './AnalyzeButtons';
import Review from './Review';

const PAGE = 25;

export default function Games({
  games,
  analyses,
  onAnalyzed,
  analyzer,
  opened = null,
}: {
  games: Game[];
  analyses: Map<string, GameAnalysis>;
  onAnalyzed: (a: GameAnalysis) => void;
  analyzer: Analyzer;
  /** A game picked elsewhere (the dashboard) to open straight away. */
  opened?: Game | null;
}) {
  const [selected, setSelected] = useState<Game | null>(opened);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);
  /** Your accuracy in an analyzed game. */
  const accuracy = (g: Game) => {
    const mine = analyses.get(g.id)?.moves.filter((m) => m.color === g.color) ?? [];
    return mine.length ? mine.reduce((s, m) => s + m.accuracy, 0) / mine.length : null;
  };

  return (
    <>
      {selected && (
        <Review key={selected.id} game={selected} analysis={analyses.get(selected.id)} onAnalyzed={onAnalyzed} />
      )}
      <section className="card">
        <h2>Finished games ({games.length})</h2>
        <AnalyzeButtons
          analyzer={analyzer}
          analyses={analyses}
          choices={[
            { label: '25 latest', games: games.slice(0, 25) },
            { label: 'all games', games },
          ]}
        />
        <p className="muted">
          Batch analysis uses depth 10 and runs on this device, roughly 10–30 seconds a game. You can keep using the app;
          each finished game is saved, and Stop keeps what is done. Open a game to review it at a deeper depth.
        </p>
        <table className="games">
          <thead>
            <tr>
              <th>Date</th><th>Site</th><th>Type</th><th>Result</th><th>Colour</th><th>Opponent</th><th>Opening</th><th className="num">Accuracy · game rating</th>
            </tr>
          </thead>
          <tbody>
            {games.slice(current * PAGE, (current + 1) * PAGE).map((g) => {
              const acc = accuracy(g);
              return (
              <tr key={g.id} className={`click edge-${g.result}`} onClick={() => { setSelected(g); window.scrollTo({ top: 0 }); }}>
                <td className="g-meta">{new Date(g.date).toLocaleDateString()}</td>
                <td className="g-meta">{SITE_NAME[g.site]}</td>
                <td className="g-meta">{g.timeClass}</td>
                <td className="g-result"><span className={`result ${g.result}`}>{g.result}</span></td>
                <td className="g-meta">{g.color}</td>
                <td className="g-opp">{g.oppName} ({g.oppRating})</td>
                <td className="g-opening">{family(g.opening)}</td>
                <td className="num g-done" title="Your accuracy and game rating">
                  {acc === null ? (
                    <span className="muted">–</span>
                  ) : (
                    <span className="acc-stack">
                      <b className="acc-pill">{acc.toFixed(1)}</b>
                      <small>≈{myGameRating(g, analyses.get(g.id))}</small>
                    </span>
                  )}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
        <div className="row pager">
          <button disabled={!current} onClick={() => setPage(current - 1)}>Newer</button>
          <span className="muted">Page {current + 1} of {pages}</span>
          <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Older</button>
        </div>
      </section>
    </>
  );
}

'use client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { GameAnalysis } from '@/lib/analysis';
import { weeklyProgress, type Week } from '@/lib/patterns';
import type { Analyzer } from '@/lib/useAnalyzer';
import type { Game } from '@/lib/types';
import AnalyzeButtons from './AnalyzeButtons';

const date = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
const rateOf = (weeks: Week[]) => {
  const moves = weeks.reduce((s, w) => s + w.moves, 0);
  return moves ? (weeks.reduce((s, w) => s + w.blunders, 0) / moves) * 100 : 0;
};

export default function Progress({
  games,
  analyses,
  analyzer,
}: {
  games: Game[];
  analyses: Map<string, GameAnalysis>;
  analyzer: Analyzer;
}) {
  const weeks = weeklyProgress(games, analyses);
  const latest = weeks.slice(-4);
  const earlier = weeks.slice(0, -4).slice(-4);

  return (
    <section className="card">
      <h2>Blunders per 100 moves, by week</h2>
      <AnalyzeButtons
        analyzer={analyzer}
        analyses={analyses}
        choices={[
          { label: '25 latest games', games: games.slice(0, 25) },
          { label: '100 latest games', games: games.slice(0, 100) },
        ]}
      />
      {weeks.length ? (
        <>
          {earlier.length > 0 && (
            <div className="stats">
              <div>
                <strong>{rateOf(latest).toFixed(1)}</strong>
                <span>last {latest.length} weeks played</span>
              </div>
              <div>
                <strong>{rateOf(earlier).toFixed(1)}</strong>
                <span>the {earlier.length} weeks before (lower is better)</span>
              </div>
            </div>
          )}
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={weeks}>
              <CartesianGrid stroke="#2c2c2c" vertical={false} />
              <XAxis dataKey="week" tickFormatter={date} minTickGap={30} stroke="#9c9c9c" />
              <YAxis width={40} stroke="#9c9c9c" />
              <Tooltip
                contentStyle={{ background: '#222', border: '1px solid #333' }}
                labelFormatter={(t) => `Week of ${date(Number(t))}`}
                formatter={(v) => [Number(v).toFixed(1), 'Blunders per 100 moves']}
              />
              <Line dataKey="rate" stroke="#338ced" strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          <table className="stack">
            <thead>
              <tr>
                <th>Week of</th><th className="num">Games analyzed</th><th className="num">Your moves</th>
                <th className="num">Blunders</th><th className="num">Mistakes</th><th className="num">Blunders per 100</th>
              </tr>
            </thead>
            <tbody>
              {[...weeks].reverse().map((w) => (
                <tr key={w.week}>
                  <td className="lead">{date(w.week)}{w.games < 5 && <span className="muted"> · low confidence</span>}</td>
                  <td className="num" data-label="Games analyzed">{w.games}</td>
                  <td className="num" data-label="Your moves">{w.moves}</td>
                  <td className="num" data-label="Blunders">{w.blunders}</td>
                  <td className="num" data-label="Mistakes">{w.mistakes}</td>
                  <td className="num" data-label="Blunders per 100">{w.rate.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Weeks where you analyzed only some games (for example just losses) can look worse than they were.
            Analyze your latest games for a fair trend.
          </p>
          <p className="muted">Only weeks with analyzed games appear, so gaps in time are not drawn to scale.</p>
        </>
      ) : (
        <p className="muted">Analyze some games to start tracking.</p>
      )}
    </section>
  );
}

'use client';
import { useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { GameAnalysis } from '@/lib/analysis';
import { family } from '@/lib/openings';
import { myGameRating, ratingOutlook, type Outlook } from '@/lib/rating';
import { breakdown, summarize } from '@/lib/stats';
import { TIME_CLASSES, type Account, type Game, type TimeClass } from '@/lib/types';
import ProfileHeader from './ProfileHeader';
import { pct, RecordTable } from './Wdl';
import ShareButton from './ShareButton';

const COLORS: Record<TimeClass, string> = {
  bullet: '#338ced',
  blitz: '#e76624',
  rapid: '#00a888',
  classical: '#d28e05',
  daily: '#e24d8b',
};
const RANGES = [
  { label: '3 months', days: 92 },
  { label: '1 year', days: 365 },
  { label: 'All', days: 0 },
];
const RECENT = 30;
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });

export type Destination = 'Training' | 'Patterns' | 'Openings' | 'Opponent' | 'Games';

/** Rating over the latest rated games, oldest first. */
const recentRatings = (games: Game[]) =>
  games
    .filter((g) => g.rated)
    .sort((a, b) => a.date - b.date)
    .slice(-RECENT)
    .map((g) => g.myRating);

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <svg className="spark" aria-hidden />;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${34 - ((v - min) / span) * 30}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden>
      <polygon points={`0,36 ${points} 100,36`} fill={color} opacity="0.13" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function RatingHistory({ games }: { games: Game[] }) {
  const [range, setRange] = useState(0);
  const rated = games.filter((g) => g.rated).sort((a, b) => a.date - b.date);
  // Ranges count back from the latest game, so an inactive account still shows something.
  const latest = rated.at(-1)?.date ?? 0;
  const shown = range ? rated.filter((g) => g.date >= latest - range * 86400000) : rated;
  const classes = TIME_CLASSES.filter((t) => shown.some((g) => g.timeClass === t));
  const data = shown.map((g) => ({ date: g.date, [g.timeClass]: g.myRating }));

  return (
    <section className="card">
      <div className="card-head">
        <h2>Rating history</h2>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r.label} className={r.days === range ? 'active' : ''} onClick={() => setRange(r.days)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {data.length ? (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="date" minTickGap={34} type="number" domain={['dataMin', 'dataMax']} tickFormatter={day} stroke="#7f7d94" tickLine={false} />
            <YAxis domain={['auto', 'auto']} width={44} stroke="#7f7d94" tickLine={false} axisLine={false} />
            <Tooltip labelFormatter={(t) => new Date(Number(t)).toLocaleDateString()} />
            <Legend formatter={(v) => <span style={{ color: '#f2f1f8', textTransform: 'capitalize' }}>{v}</span>} />
            {classes.map((t) => (
              <Line key={t} dataKey={t} stroke={COLORS[t]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <p className="muted">No rated games.</p>
      )}
    </section>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function verdict(o: Outlook) {
  if (o.gap === null) return 'Play some rated games to compare.';
  if (o.confidence === 'low') return 'An early estimate from few games. Play or analyze more to firm it up.';
  if (o.gap >= 50) return 'You are playing above your rating. Expect it to rise.';
  if (o.gap <= -50) return 'Recent play is below your rating. Expect a dip unless form returns.';
  return 'Your rating matches how you are playing.';
}

/** Where your recent play says your rating should be, per time control. */
function RatingOutlook({
  items,
  onNavigate,
}: {
  items: { timeClass: TimeClass; outlook: Outlook }[];
  onNavigate: (to: Destination) => void;
}) {
  const shown = items.filter((i) => i.outlook.expected !== null);
  if (!shown.length) return null;
  const needsReview = shown.some((i) => !i.outlook.play);
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Rating outlook</h2>
          <p className="muted card-sub">The rating your recent results and move quality point to.</p>
        </div>
        {needsReview && <button onClick={() => onNavigate('Games')}>Analyze games for a sharper estimate →</button>}
      </div>
      <div className="outlook">
        {shown.map(({ timeClass, outlook: o }) => {
          const values = [o.current, o.expected, o.results?.rating, o.play?.rating].filter((v): v is number => v != null);
          const lo = Math.min(...values) - 60;
          const span = Math.max(...values) + 60 - lo;
          const at = (v: number) => `${((v - lo) / span) * 100}%`;
          const dir = o.gap === null ? '' : o.gap >= 15 ? 'up' : o.gap <= -15 ? 'down' : 'flat';
          return (
            <article key={timeClass} className={`outlook-item ${dir}`}>
              <header>
                <span className="label">
                  <span className="dot" style={{ background: COLORS[timeClass] }} />
                  {timeClass}
                </span>
                <span className={`confidence ${o.confidence}`}>{o.confidence[0].toUpperCase() + o.confidence.slice(1)} confidence</span>
              </header>
              <div className="outlook-figures">
                <div>
                  <small>Current</small>
                  <b>{o.current ?? '–'}</b>
                </div>
                <span className="outlook-arrow" aria-hidden>→</span>
                <div>
                  <small>Expected</small>
                  <b className="expected">{o.expected}</b>
                </div>
                {o.gap !== null && <span className={`delta ${dir}`}>{signed(o.gap)}</span>}
              </div>
              {o.current !== null && (
                <div className="outlook-track" role="img" aria-label={`Current ${o.current}, expected ${o.expected}`}>
                  <span
                    className="outlook-fill"
                    style={{ left: at(Math.min(o.current, o.expected!)), width: `${(Math.abs(o.expected! - o.current) / span) * 100}%` }}
                  />
                  <i className="now" style={{ left: at(o.current) }} title={`Current ${o.current}`} />
                  <i className="exp" style={{ left: at(o.expected!) }} title={`Expected ${o.expected}`} />
                </div>
              )}
              <p className="outlook-verdict">{verdict(o)}</p>
              <dl>
                <div>
                  <dt>From results</dt>
                  <dd>{o.results ? <>{o.results.rating} <small>· {o.results.games} rated games</small></> : <small>needs 5 rated games</small>}</dd>
                </div>
                <div>
                  <dt>From move quality</dt>
                  <dd>{o.play ? <>{o.play.rating} <small>· {o.play.games} analyzed</small></> : <small>no analyzed games yet</small>}</dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
    </section>
  );
}

const ago = (t: number) => {
  const days = Math.floor((Date.now() - t) / 86400000);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : new Date(t).toLocaleDateString();
};

export default function Dashboard({
  accounts,
  analyses,
  onNavigate,
  onOpenGame,
}: {
  accounts: Account[];
  analyses: Map<string, GameAnalysis>;
  onNavigate: (to: Destination) => void;
  onOpenGame: (game: Game) => void;
}) {
  const actions: { to: Destination; title: string; text: string }[] = [
    { to: 'Training', title: 'Train your mistakes', text: 'Puzzles from your own games' },
    { to: 'Patterns', title: 'Find repeat errors', text: 'What keeps costing you games' },
    { to: 'Openings', title: 'Check your openings', text: 'Your best and worst lines' },
    { to: 'Opponent', title: 'Prepare for an opponent', text: 'Scout them, then play their bot' },
  ];

  return (
    <>
      {accounts.map((account, index) => {
        const total = summarize(account.games);
        const latest = [...account.games].sort((a, b) => b.date - a.date);
        const form = latest.slice(0, 20);
        const winEnd = (total.wins / (total.games || 1)) * 360;
        const drawEnd = winEnd + (total.draws / (total.games || 1)) * 360;
        const parts = [
          { label: 'Wins', value: total.wins, color: 'var(--win)' },
          { label: 'Draws', value: total.draws, color: 'var(--draw)' },
          { label: 'Losses', value: total.losses, color: 'var(--loss)' },
        ];
        // Time controls with no rating and no games would only be empty cards.
        const cards = TIME_CLASSES.map((timeClass) => ({
          timeClass,
          rating: account.ratings.find((r) => r.timeClass === timeClass),
          games: account.games.filter((g) => g.timeClass === timeClass),
        })).filter((c) => c.games.length || c.rating?.current !== undefined);
        const outlooks = cards.map((c) => ({
          timeClass: c.timeClass,
          outlook: ratingOutlook(c.games, analyses, c.rating?.current ?? null),
        }));

        return (
          <div key={account.site}>
            <section className="card banner">
              <div className="banner-top">
                <ProfileHeader site={account.site} username={account.username} />
                <ShareButton
                  label="Share my month"
                  filename="chess-insights-month"
                  make={() => import('@/lib/cards').then((m) => m.monthCard(m.monthSummary(account.games, analyses, account.username)))}
                  text="My last 30 days of chess 📈 Monthly report from Chess Insights"
                />
              </div>
              <div className="tiles">
                {cards.map(({ timeClass, rating, games }, i) => {
                  const { outlook } = outlooks[i];
                  const trend = recentRatings(games);
                  const change = trend.length > 1 ? trend[trend.length - 1] - trend[0] : null;
                  return (
                    <div className="tile" key={timeClass}>
                      <div className="tile-top">
                        <span className="label">
                          <span className="dot" style={{ background: COLORS[timeClass] }} />
                          {timeClass}
                        </span>
                        {change !== null && (
                          <span
                            className={`delta ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}
                            title={`Rating change over your last ${trend.length} rated games`}
                          >
                            {change > 0 ? '▲' : change < 0 ? '▼' : '•'} {Math.abs(change)}
                          </span>
                        )}
                      </div>
                      <strong>{rating?.current ?? '–'}</strong>
                      <Sparkline values={trend} color={COLORS[timeClass]} />
                      <small>Peak {rating?.peak ?? 'N/A'} · {games.length} games</small>
                      <div className="tile-expect" title="Expected rating from recent results and move quality">
                        <span>Expected</span>
                        <b>{outlook.expected ?? '–'}</b>
                        {outlook.gap !== null && (
                          <em className={outlook.gap >= 15 ? 'up' : outlook.gap <= -15 ? 'down' : ''}>{signed(outlook.gap)}</em>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <RatingOutlook items={outlooks} onNavigate={onNavigate} />

            <div className="overview">
              <section className="card results">
                <h2>Results</h2>
                <div className="donut-row">
                  <div
                    className="donut"
                    role="img"
                    aria-label={`${total.wins} wins, ${total.draws} draws, ${total.losses} losses`}
                    style={{ background: `conic-gradient(var(--win) 0 ${winEnd}deg, var(--draw) 0 ${drawEnd}deg, var(--loss) 0)` }}
                  >
                    <div>
                      <strong>{pct(total.score)}</strong>
                      <span>score</span>
                    </div>
                  </div>
                  <div className="legend">
                    {parts.map((p) => (
                      <span key={p.label}>
                        <i style={{ background: p.color }} />
                        {p.label}
                        <b>{p.value}</b>
                      </span>
                    ))}
                  </div>
                </div>
                {form.length > 0 && (
                  <div className="form-strip">
                    <span>Last {form.length} games, newest first</span>
                    <div>
                      {form.map((g) => (
                        <i key={g.id} className={g.result} title={`${g.result} vs ${g.oppName}`}>
                          {g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : 'D'}
                        </i>
                      ))}
                    </div>
                  </div>
                )}
              </section>
              {index === 0 && (
                <section className="card">
                  <h2>What to do next</h2>
                  <div className="actions">
                    {actions.map((a) => (
                      <button key={a.to} className="action" onClick={() => onNavigate(a.to)}>
                        <div>
                          <b>{a.title}</b>
                          <span>{a.text}</span>
                        </div>
                        <em aria-hidden>→</em>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <section className="card">
              <div className="card-head">
                <h2>Latest games</h2>
                <button onClick={() => onNavigate('Games')}>All games →</button>
              </div>
              <div className="latest">
                {latest.slice(0, 6).map((g) => {
                  const mine = analyses.get(g.id)?.moves.filter((m) => m.color === g.color) ?? [];
                  const acc = mine.length ? mine.reduce((s, m) => s + m.accuracy, 0) / mine.length : null;
                  const played = myGameRating(g, analyses.get(g.id));
                  return (
                    <button key={g.id} className={`latest-game edge-${g.result}`} onClick={() => onOpenGame(g)}>
                      <span className={`result ${g.result}`}>{g.result}</span>
                      <span className="lg-main">
                        <b>{g.oppName} <small>({g.oppRating})</small></b>
                        <small>{family(g.opening)} · {g.timeClass} · {g.color} · {ago(g.date)}</small>
                      </span>
                      {acc !== null && (
                        <span className="acc-stack" title={`Accuracy ${acc.toFixed(1)}, played like ${played}`}>
                          <b className="acc-pill">{acc.toFixed(1)}</b>
                          <small>≈{played}</small>
                        </span>
                      )}
                      <em>{acc === null ? 'Review' : 'Open'} →</em>
                    </button>
                  );
                })}
              </div>
            </section>

            <RatingHistory games={account.games} />

            <section className="card">
              <RecordTable title="Time control" rows={breakdown(account.games, (g) => g.timeClass)} />
              <div style={{ marginTop: 20 }}>
                <RecordTable title="Colour" rows={breakdown(account.games, (g) => g.color)} />
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                Expected rating blends two estimates. From results: average opponent rating + 400 × (wins − losses) /
                games, over your last 100 rated games. From move quality: the game rating of each analyzed game, from your
                accuracy and the result. Analyzed games count double. These are estimates, not FIDE ratings, and ratings
                from the two sites are not comparable.
              </p>
            </section>
          </div>
        );
      })}
    </>
  );
}

'use client';
import { useEffect, useMemo, useState } from 'react';
import type { GameAnalysis } from '@/lib/analysis';
import { currentRating, goalGames, loadGoal, planGoal, saveGoal, sparringAccount, type Goal } from '@/lib/goal';
import { numbered } from '@/lib/opponent';
import { SITE_NAME, TIME_CLASSES, type Account, type Color, type TimeClass } from '@/lib/types';
import type { Analyzer } from '@/lib/useAnalyzer';
import AnalyzeButtons from './AnalyzeButtons';
import Practice, { type Start } from './Practice';
import ShareButton from './ShareButton';

const DAY = 86_400_000;
const DURATIONS = [
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
  { label: '2 months', days: 60 },
  { label: '3 months', days: 90 },
];
const round = (n: number) => Math.round(n).toLocaleString('en');
const plural = (n: number, word: string) => `${round(n)} ${word}${Math.round(n) === 1 ? '' : 's'}`;

/** Set a rating target, see what it takes, and train for it. */
export default function GoalCoach({ accounts, analyses, analyzer }: { accounts: Account[]; analyses: Map<string, GameAnalysis>; analyzer: Analyzer }) {
  const [goal, setGoal] = useState<Goal | null>(null);
  const [editing, setEditing] = useState(false);
  const [practice, setPractice] = useState<(Start & { id: number }) | null>(null);

  useEffect(() => setGoal(loadGoal()), []);

  function update(next: Goal | null) {
    saveGoal(next);
    setGoal(next);
    setEditing(false);
    setPractice(null);
  }

  const plan = useMemo(() => (goal ? planGoal(goal, accounts, analyses) : null), [goal, accounts, analyses]);
  const sparring = useMemo(() => (goal ? sparringAccount(goal, accounts) : null), [goal, accounts]);

  if (!goal || editing) return <GoalForm accounts={accounts} goal={goal} onSave={update} onCancel={goal ? () => setEditing(false) : undefined} />;

  const tc = goal.timeClass;
  const owner = accounts.find((a) => a.site === goal.site)?.username;
  if (goal.username && owner && owner.toLowerCase() !== goal.username.toLowerCase())
    return (
      <section className="card">
        <h2>Rating goal</h2>
        <p className="muted">
          Your goal ({goal.from} → {goal.target} in {tc}) was set for {goal.username}, but you are now synced as {owner}.
        </p>
        <div className="row">
          <button className="primary" onClick={() => setEditing(true)}>Set a goal for {owner}</button>
          <button onClick={() => update(null)}>Remove old goal</button>
        </div>
      </section>
    );
  if (!plan)
    return (
      <section className="card">
        <h2>Rating goal</h2>
        <p className="muted">No {tc} rating found on {SITE_NAME[goal.site]} yet. Sync your games, or pick another time control.</p>
        <button onClick={() => setEditing(true)}>Change goal</button>
      </section>
    );

  const span = Math.max(1, goal.target - goal.from);
  const at = (r: number) => `${Math.min(100, Math.max(0, ((r - goal.from) / span) * 100))}%`;
  const recent = goalGames(accounts, goal.site, tc).slice(-200).reverse();
  const unanalyzed = recent.filter((g) => !analyses.has(g.id));
  const ahead = plan.current - plan.onTrack;

  const headline = {
    reached: `🎉 You reached ${goal.target}! Set a new goal to keep climbing.`,
    expired: `The deadline has passed. You are at ${plan.current}, ${plural(Math.abs(plan.gap), 'point')} ${plan.gap > 0 ? 'short of' : 'past'} the goal.`,
    'on-form': `You are already playing well enough. Keep playing and your rating should follow in about ${plural(plan.atLevel ?? 0, 'game')}.`,
    improve:
      plan.level !== null && plan.needed - plan.level > 120
        ? `Your play is at about ${plan.level} now and needs to reach about ${plan.needed}. Once it does, the climb takes about ${plural(plan.improved, 'rated game')}.`
        : `Reachable. Lift your play to about ${plan.needed} and the climb takes about ${plural(plan.improved, 'rated game')}.`,
    stretch: `Ambitious: it needs about ${plural(plan.perDay, 'game')} a day. A longer deadline makes this realistic.`,
  }[plan.status];

  return (
    <>
      <section className="card goal">
        <div className="goal-head">
          <div>
            <span className="eyebrow">Rating goal · {SITE_NAME[goal.site]} {tc}</span>
            <h2>
              {goal.from} <span className="goal-arrow">→</span> {goal.target}
            </h2>
            <p className="muted">
              {plan.daysLeft ? `${plural(plan.daysLeft, 'day')} left` : 'Deadline passed'} · by{' '}
              {new Date(goal.deadline).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
          <div className="row">
            <ShareButton
              label="Share progress"
              filename={`chess-insights-goal-${goal.target}`}
              make={() =>
                import('@/lib/cards').then((m) =>
                  m.goalCard({
                    from: goal.from,
                    target: goal.target,
                    current: plan.current,
                    timeClass: tc,
                    gamesLeft: (plan.status === 'on-form' ? plan.atLevel : plan.improved) ?? plan.improved,
                    daysLeft: plan.daysLeft,
                    username: goal.username,
                  }),
                )
              }
              text={
                plan.current >= goal.target
                  ? `🎉 Reached my ${tc} goal: ${goal.from} → ${goal.target}! Trained with Chess Insights ♟️`
                  : `🎯 ${goal.from} → ${goal.target} in ${tc}: ${Math.max(0, Math.round(((plan.current - goal.from) / Math.max(1, goal.target - goal.from)) * 100))}% there. Training with Chess Insights ♟️`
              }
            />
            <button onClick={() => setEditing(true)}>Edit</button>
            <button onClick={() => update(null)}>Remove</button>
          </div>
        </div>

        <div className="goal-track" role="img" aria-label={`Started at ${goal.from}, now ${plan.current}, target ${goal.target}`}>
          <span className="fill" style={{ width: at(plan.current) }} />
          {plan.status !== 'reached' && <i className="pace" style={{ left: at(plan.onTrack) }} title={`On a steady climb you would be at ${plan.onTrack} today`} />}
        </div>
        <div className="goal-scale">
          <span>{goal.from}</span>
          <b>Now {plan.current}</b>
          <span>{goal.target}</span>
        </div>
        {plan.status !== 'reached' && plan.status !== 'expired' && (
          <p className={`goal-pace ${ahead >= 0 ? 'up' : 'down'}`}>
            {ahead >= 0 ? `▲ ${ahead} points ahead of schedule` : `▼ ${-ahead} points behind schedule`}{' '}
            <span className="muted">(a steady climb would have you at {plan.onTrack} today)</span>
          </p>
        )}

        <p className="goal-verdict">{headline}</p>

        {plan.status !== 'reached' && (
          <div className="goal-stats">
            <div>
              <small>Games needed</small>
              <b>{round(plan.improved)}</b>
              <span>rated {tc} games</span>
            </div>
            <div>
              <small>Per day</small>
              <b>{plan.perDay < 1 ? '1' : Math.ceil(plan.perDay)}</b>
              <span>{plan.pace >= 0.05 ? `you average ${plan.pace.toFixed(1)} now` : 'no games in the last 30 days'}</span>
            </div>
            <div>
              <small>Your level now</small>
              <b>{plan.level ?? '—'}</b>
              <span>{plan.confidence} confidence</span>
            </div>
            <div>
              <small>Level to aim for</small>
              <b>{plan.needed}</b>
              <span>win ~{Math.round(plan.winShare * 100)}% vs {plan.current}s</span>
            </div>
          </div>
        )}

        <details className="about">
          <summary>How this is worked out</summary>
          <p className="muted">
            Your rating moves about {plan.perGame} points per game against an equal opponent (measured from your rating history).
            Ratings climb toward the level you really play at and slow down as they get close, so you need to play a little
            above the target, around {plan.needed}, for the rating to get there. Your level now ({plan.level ?? 'unknown'}) blends
            your recent results with the move quality of {plural(plan.analyzed, 'analyzed game')}.
            {plan.atLevel === null && plan.level !== null && ` At ${plan.level} the rating would level off below ${goal.target}, so the plan is about raising your play by about ${plan.needed - plan.level} points.`}
            {' '}These are estimates, not promises.
          </p>
        </details>

        {unanalyzed.length > 0 && plan.analyzed < 30 && (
          <div className="goal-analyze">
            <p className="muted">
              Only {plural(plan.analyzed, 'game')} of your recent {tc} games are analyzed. Analyze more for a sharper plan and better advice.
            </p>
            <AnalyzeButtons
              analyzer={analyzer}
              analyses={analyses}
              choices={[{ label: `20 recent ${tc} games`, games: unanalyzed.slice(0, 20) }]}
            />
          </div>
        )}
      </section>

      {plan.status !== 'reached' && (
        <section className="card">
          <h2>Your daily plan</h2>
          <ol className="goal-plan">
            <li>
              <b>Daily 5</b> above. Five of your own mistakes, solved. Keeps the 🔥 streak alive.
            </li>
            <li>
              <b>Play {plan.perDay < 1 ? 1 : Math.ceil(plan.perDay)} rated {tc} game{Math.ceil(plan.perDay) > 1 ? 's' : ''}</b> on{' '}
              {SITE_NAME[goal.site]}. Quality over quantity: stop after two losses in a row.
            </li>
            <li>
              <b>Practise one line against the bot</b> (below), about 10 minutes.
            </li>
            <li>
              <b>Review every loss</b> in Games. Find the move where it went wrong.
            </li>
          </ol>
        </section>
      )}

      {plan.focus.length > 0 && (
        <section className="card">
          <h2>What to focus on</h2>
          <ol className="focus-list">
            {plan.focus.map((f) => (
              <li key={f.title}>
                <b>{f.title}</b>
                <span className="muted">{f.detail}</span>
                <span>→ {f.advice}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="card">
        <h2>Train against the bot</h2>
        <p className="muted">
          The {goal.target}-level bot plays the moves your opponents actually chose against you, then Stockfish at {goal.target} strength.
          Beat it regularly and you are playing at your target.
        </p>
        {plan.lines.length > 0 && (
          <ul className="line-list">
            {plan.lines.map((l) => (
              <li key={l.color + l.moves.join(' ')}>
                <div>
                  <b>{l.opening}</b> <span className="muted">as {l.color}</span>
                  <span className="line-moves">{numbered(l.moves)}</span>
                  <span className="muted">
                    You score {Math.round(l.score * 100)}% in {plural(l.games, 'game')} (expected {Math.round(l.expected * 100)}%)
                  </span>
                </div>
                <button className="primary" onClick={() => setPractice((p) => ({ youPlay: l.color, moves: l.moves, id: (p?.id ?? 0) + 1 }))}>
                  Practise this line
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          {(['white', 'black'] as Color[]).map((c) => (
            <button key={c} onClick={() => setPractice((p) => ({ youPlay: c, moves: [], id: (p?.id ?? 0) + 1 }))}>
              Full game as {c}
            </button>
          ))}
        </div>
      </section>

      {practice && sparring && (
        <Practice
          key={practice.id}
          account={sparring}
          analyses={analyses}
          start={practice}
          rating={goal.target}
          name={`${goal.target}-level bot`}
          about={`It plays the moves your ${tc} opponents chose against you while the position is in your games, then Stockfish shaped to a ${goal.target} player. Use "Their level" to train at your target, "Harder" to over-prepare.`}
        />
      )}
    </>
  );
}

function GoalForm({ accounts, goal, onSave, onCancel }: { accounts: Account[]; goal: Goal | null; onSave: (g: Goal) => void; onCancel?: () => void }) {
  // Default to the site and time control you play most.
  const most = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of accounts) for (const g of a.games) counts.set(`${a.site}:${g.timeClass}`, (counts.get(`${a.site}:${g.timeClass}`) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].split(':') ?? [accounts[0]?.site ?? 'chesscom', 'blitz'];
  }, [accounts]);
  const [site, setSite] = useState(goal?.site ?? (most[0] as Account['site']));
  const [timeClass, setTimeClass] = useState<TimeClass>(goal?.timeClass ?? (most[1] as TimeClass));
  const current = currentRating(accounts, site, timeClass);
  const [target, setTarget] = useState(goal?.target ?? (current !== null ? Math.ceil((current + 150) / 50) * 50 : 1000));
  const [days, setDays] = useState(30);
  const options = TIME_CLASSES.filter((t) => currentRating(accounts, site, t) !== null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (current === null || target <= current) return;
    const now = Date.now();
    onSave({ site, username: accounts.find((a) => a.site === site)?.username, timeClass, from: current, target, start: now, deadline: now + days * DAY });
  }

  return (
    <section className="card goal-form">
      <h2>Set a rating goal</h2>
      <p className="muted">Pick a target and a deadline. You get the number of games it takes, what to fix, and a bot to train against.</p>
      <form onSubmit={submit}>
        <div className="row">
          {accounts.length > 1 && (
            <label>
              Site{' '}
              <select value={site} onChange={(e) => setSite(e.target.value as Account['site'])}>
                {accounts.map((a) => <option key={a.site} value={a.site}>{SITE_NAME[a.site]}</option>)}
              </select>
            </label>
          )}
          <label>
            Time control{' '}
            <select value={timeClass} onChange={(e) => setTimeClass(e.target.value as TimeClass)}>
              {options.map((t) => <option key={t} value={t}>{t} ({currentRating(accounts, site, t)})</option>)}
            </select>
          </label>
          <label>
            Target rating{' '}
            <input type="number" min={(current ?? 0) + 1} step={25} value={target} onChange={(e) => setTarget(+e.target.value)} style={{ width: 100 }} />
          </label>
          <label>
            In{' '}
            <select value={days} onChange={(e) => setDays(+e.target.value)}>
              {DURATIONS.map((d) => <option key={d.days} value={d.days}>{d.label}</option>)}
            </select>
          </label>
        </div>
        <p className="muted">
          {current === null
            ? `No ${timeClass} rating found.`
            : target <= current
              ? `Your ${timeClass} rating is already ${current}. Pick a higher target.`
              : `From ${current} to ${target}: +${target - current} points.`}
        </p>
        <div className="row">
          <button className="primary" disabled={current === null || target <= current}>Make my plan</button>
          {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        </div>
      </form>
    </section>
  );
}

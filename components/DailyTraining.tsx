'use client';
import { useMemo, useState } from 'react';
import type { GameAnalysis } from '@/lib/analysis';
import { allPuzzles, dailyPuzzles, useDaily } from '@/lib/daily';
import type { Game } from '@/lib/types';
import type { Analyzer } from '@/lib/useAnalyzer';
import AnalyzeButtons from './AnalyzeButtons';
import PuzzleBoard from './PuzzleBoard';
import ShareButton from './ShareButton';

/** Five positions from your own mistakes every day, with a streak for finishing them. */
export default function DailyTraining({ games, analyses, analyzer }: { games: Game[]; analyses: Map<string, GameAnalysis>; analyzer: Analyzer }) {
  const { state, streak, solve } = useDaily();
  const today = useMemo(() => dailyPuzzles(allPuzzles(games, analyses), state?.day), [games, analyses, state?.day]);
  const solved = new Set(state?.solved ?? []);
  const firstOpen = today.findIndex((p) => !solved.has(p.id));
  const [chosen, setChosen] = useState<number | null>(null);
  const index = chosen ?? (firstOpen < 0 ? 0 : firstOpen);
  const puzzle = today[index];
  const done = today.length > 0 && today.every((p) => solved.has(p.id));

  return (
    <section className="card daily">
      <div className="daily-head">
        <div>
          <h2>Daily 5</h2>
          <p className="muted">Five positions from your own mistakes. Solve all five every day to keep your streak.</p>
        </div>
        <div className="row daily-actions">
        {streak > 0 && (
          <ShareButton
            label="Share streak"
            filename={`chess-insights-streak-${streak}`}
            make={() => import('@/lib/cards').then((m) => m.streakCard({ streak, best: state?.best ?? streak }))}
            text={`🔥 ${streak}-day streak! Solving 5 positions from my own mistakes every day on Chess Insights ♟️`}
          />
        )}
        <div className={`streak${streak ? ' lit' : ''}`} title={state?.best ? `Best streak: ${state.best} days` : undefined}>
          <span aria-hidden>🔥</span>
          <b>{streak}</b>
          <small>day streak</small>
        </div>
        </div>
      </div>

      {!state ? null : today.length === 0 ? (
        <>
          <p className="muted">Analyze some games first: your daily puzzles come from your own mistakes.</p>
          <AnalyzeButtons analyzer={analyzer} analyses={analyses} choices={[{ label: '10 recent games', games: games.filter((g) => !analyses.has(g.id)).slice(0, 10) }]} />
        </>
      ) : (
        <>
          <div className="daily-steps" role="tablist" aria-label="Today's puzzles">
            {today.map((p, i) => (
              <button
                key={p.id}
                role="tab"
                aria-selected={i === index}
                className={`${solved.has(p.id) ? 'solved' : ''}${i === index ? ' active' : ''}`}
                onClick={() => setChosen(i)}
              >
                {solved.has(p.id) ? '✓' : i + 1}
              </button>
            ))}
            <span className="muted">{solved.size >= today.length ? 'All solved' : `${today.filter((p) => solved.has(p.id)).length} of ${today.length} solved`}</span>
          </div>
          {done && chosen === null ? (
            <div className="daily-done">
              <span aria-hidden>🔥</span>
              <div>
                <b>Done for today. {streak} day{streak === 1 ? '' : 's'} in a row!</b>
                <p className="muted">
                  Come back tomorrow for five new positions{state.best > streak ? `. Your best streak is ${state.best} days` : ''}.
                </p>
              </div>
            </div>
          ) : (
            puzzle && (
              <>
                <PuzzleBoard
                  key={puzzle.id}
                  puzzle={puzzle}
                  solvedBefore={solved.has(puzzle.id)}
                  onSolved={() => {
                    // Stay on this position so the "Correct" message is seen before moving on.
                    setChosen(index);
                    solve(puzzle.id, today.length);
                  }}
                />
                <div className="row" style={{ marginTop: 10 }}>
                  {index < today.length - 1 && <button onClick={() => setChosen(index + 1)}>Next position →</button>}
                  {done && <button onClick={() => setChosen(null)}>Finish</button>}
                </div>
              </>
            )
          )}
        </>
      )}
    </section>
  );
}

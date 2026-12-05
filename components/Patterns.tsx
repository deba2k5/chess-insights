'use client';
import { useState } from 'react';
import type { GameAnalysis } from '@/lib/analysis';
import type { Analyzer } from '@/lib/useAnalyzer';
import type { Game } from '@/lib/types';
import AnalyzeButtons from './AnalyzeButtons';
import MistakeReport from './MistakeReport';

export default function Patterns({
  games,
  analyses,
  analyzer,
}: {
  games: Game[];
  analyses: Map<string, GameAnalysis>;
  analyzer: Analyzer;
}) {
  const [lostOnly, setLostOnly] = useState(true);
  const lost = games.filter((g) => g.result === 'loss');
  return (
    <>
      <section className="card">
        <h2>Repeated mistakes and traps</h2>
        <AnalyzeButtons
          analyzer={analyzer}
          analyses={analyses}
          choices={[
            { label: '25 latest losses', games: lost.slice(0, 25) },
            { label: 'all losses', games: lost },
          ]}
        />
        <p className="muted">
          Analyzing hundreds of games takes a while. Keep this page open; you can switch tabs inside the
          app, and each finished game is saved.
        </p>
        <label>
          <input type="checkbox" checked={lostOnly} onChange={(e) => setLostOnly(e.target.checked)} /> Lost games only
        </label>
      </section>
      <MistakeReport games={lostOnly ? lost : games} analyses={analyses} who="You" />
    </>
  );
}

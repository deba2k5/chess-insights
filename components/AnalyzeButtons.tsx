'use client';
import type { GameAnalysis } from '@/lib/analysis';
import type { Analyzer } from '@/lib/useAnalyzer';
import type { Game } from '@/lib/types';

export default function AnalyzeButtons({
  analyzer,
  analyses,
  choices,
}: {
  analyzer: Analyzer;
  analyses: Map<string, GameAnalysis>;
  choices: { label: string; games: Game[] }[];
}) {
  return (
    <div className="row">
      {choices.map(({ label, games }) => {
        const pending = games.filter((g) => !analyses.has(g.id) && g.moves.length > 4);
        return (
          <button
            key={label}
            className="primary"
            disabled={analyzer.running || !pending.length}
            onClick={() => analyzer.run(pending)}
          >
            Analyze {label} ({pending.length} left)
          </button>
        );
      })}
      {analyzer.running && <button onClick={analyzer.stop}>Stop</button>}
      <span className="muted">{analyzer.progress}</span>
    </div>
  );
}

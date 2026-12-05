import type { Record_ } from '@/lib/stats';

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export function WdlBar({ wins, draws, losses }: Record_) {
  return (
    <div className="wdl" title={`${wins} wins, ${draws} draws, ${losses} losses`}>
      {wins > 0 && <span style={{ flex: wins, background: 'var(--win)' }} />}
      {draws > 0 && <span style={{ flex: draws, background: 'var(--draw)' }} />}
      {losses > 0 && <span style={{ flex: losses, background: 'var(--loss)' }} />}
    </div>
  );
}

export function RecordTable({
  title,
  rows,
  onPick,
}: {
  title: string;
  rows: (Record_ & { name: string })[];
  onPick?: (name: string) => void;
}) {
  return (
    <table className="records">
      <thead>
        <tr>
          <th>{title}</th>
          <th className="num">Games</th>
          <th>W / D / L</th>
          <th className="num">Wins</th>
          <th className="num">Draws</th>
          <th className="num">Losses</th>
          <th className="num">Score</th>
          <th className="num">Expected</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className={onPick ? 'click' : ''} onClick={() => onPick?.(r.name)}>
            <td className="r-name">{r.name}</td>
            <td className="num r-meta" data-after=" games">{r.games}</td>
            <td className="r-bar"><WdlBar {...r} /></td>
            <td className="num r-meta" data-before="W ">{r.wins}</td>
            <td className="num r-meta" data-before="D ">{r.draws}</td>
            <td className="num r-meta" data-before="L ">{r.losses}</td>
            <td className="num r-score">{pct(r.score)}</td>
            <td className="num muted r-meta" data-before="expected ">{pct(r.expected)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

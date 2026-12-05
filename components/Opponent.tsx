'use client';
import { useState } from 'react';
import type { GameAnalysis } from '@/lib/analysis';
import { importAccount } from '@/lib/sync';
import { SITE_NAME, type Account, type Color, type Site } from '@/lib/types';
import type { Analyzer } from '@/lib/useAnalyzer';
import AnalyzeButtons from './AnalyzeButtons';
import MistakeReport from './MistakeReport';
import Openings from './Openings';
import ProfileHeader from './ProfileHeader';
import Practice, { type Start } from './Practice';
import ScoutReport from './ScoutReport';

const VIEWS = ['Weaknesses', 'Practice', 'Mistakes and traps', 'Opening explorer'] as const;

export default function Opponent({ analyses, analyzer, onTrain }: { analyses: Map<string, GameAnalysis>; analyzer: Analyzer; onTrain?: () => void }) {
  const [site, setSite] = useState<Site>('chesscom');
  const [username, setUsername] = useState('');
  const [limit, setLimit] = useState(300);
  const [account, setAccount] = useState<Account | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<(typeof VIEWS)[number]>('Weaknesses');
  const [start, setStart] = useState<Start & { id: number }>({ youPlay: 'white', moves: [], id: 0 });

  async function load(event: React.FormEvent) {
    event.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    setAccount(null);
    try {
      const result = await importAccount(site, username, limit, undefined, setStatus);
      if (!result.games.length) throw new Error('No finished standard games found.');
      setAccount(result);
      setView('Weaknesses');
      setStart((s) => ({ youPlay: 'white', moves: [], id: s.id + 1 }));
      setStatus(`${result.games.length} recent games of ${result.username} loaded.`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function practise(youPlay: Color, moves: string[]) {
    setStart((s) => ({ youPlay, moves, id: s.id + 1 }));
    setView('Practice');
  }

  return (
    <>
      <section className="card">
        <h2>Choose an opponent</h2>
        <form className="row scout" onSubmit={load}>
          <select aria-label="Opponent site" value={site} onChange={(e) => setSite(e.target.value as Site)}>
            {Object.entries(SITE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input placeholder="Opponent username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <select aria-label="Games to load" value={limit} onChange={(e) => setLimit(+e.target.value)}>
            {[100, 300, 1000].map((n) => <option key={n} value={n}>{n} games</option>)}
          </select>
          <button className="primary" disabled={busy}>Scout opponent</button>
          <span className="muted">{status}</span>
        </form>
        <p className="muted">For preparation before a game. Never use it while a game is in progress.</p>
        {onTrain && !account && (
          <p className="goal-link">
            Training for a rating target instead? <button className="link" onClick={onTrain}>Set a rating goal</button> and practise
            against a bot at your target level.
          </p>
        )}
        {account && (
          <>
            <ProfileHeader site={account.site} username={account.username} />
            <div className="seg">
              {VIEWS.map((v) => (
                <button key={v} className={v === view ? 'active' : ''} onClick={() => setView(v)}>{v}</button>
              ))}
            </div>
            <AnalyzeButtons
              analyzer={analyzer}
              analyses={analyses}
              choices={[
                { label: '30 latest games', games: account.games.slice(0, 30) },
                { label: 'all their games', games: account.games },
              ]}
            />
          </>
        )}
      </section>

      {account && (
        <>
          {view === 'Weaknesses' && <ScoutReport games={account.games} onPractise={practise} />}
          {/* kept mounted so a practice game survives looking at the report */}
          <div hidden={view !== 'Practice'}>
            <Practice key={`${account.username}:${start.id}`} account={account} analyses={analyses} start={start} />
          </div>
          {view === 'Mistakes and traps' && (
            <MistakeReport games={account.games} analyses={analyses} who={account.username} scouting />
          )}
          {view === 'Opening explorer' && <Openings key={account.username} games={account.games} />}
        </>
      )}
    </>
  );
}

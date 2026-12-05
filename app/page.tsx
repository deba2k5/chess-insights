'use client';
import { Fragment, useEffect, useMemo, useState } from 'react';
import VisitorCount from '@/components/VisitorCount';
import Avatar from '@/components/Avatar';
import BoardPicker from '@/components/BoardPicker';
import Showcase from '@/components/Showcase';
import Dashboard from '@/components/Dashboard';
import Games from '@/components/Games';
import Insights from '@/components/Insights';
import Openings from '@/components/Openings';
import Opponent from '@/components/Opponent';
import Patterns from '@/components/Patterns';
import Progress from '@/components/Progress';
import RepertoireCheck from '@/components/RepertoireCheck';
import Training from '@/components/Training';
import { GRADES_VERSION, upgrade, type GameAnalysis } from '@/lib/analysis';
import { useDaily } from '@/lib/daily';
import { loadBook } from '@/lib/openings';
import { loadAccounts, loadAnalyses, removeAccount, saveAccount, saveAnalysis } from '@/lib/store';
import { importAccount } from '@/lib/sync';
import { useAnalyzer } from '@/lib/useAnalyzer';
import type { BoardTheme } from '@/lib/theme';
import { SITE_NAME, TIME_CLASSES, type Account, type Game, type Site } from '@/lib/types';

const TABS = ['Dashboard', 'Openings', 'Games', 'Insights', 'Patterns', 'Progress', 'Repertoire', 'Training', 'Opponent'] as const;
const SITES: Site[] = ['chesscom', 'lichess'];
/** Sidebar headings, shown above the tab they start. */
const GROUPS: Partial<Record<(typeof TABS)[number], string>> = { Dashboard: 'Overview', Patterns: 'Improve', Opponent: 'Compete' };

type Tab = (typeof TABS)[number];
/** Phones get these in the bottom bar; everything else sits behind "More". */
const PRIMARY: { tab: Tab; label: string }[] = [
  { tab: 'Dashboard', label: 'Home' },
  { tab: 'Games', label: 'Games' },
  { tab: 'Training', label: 'Train' },
  { tab: 'Opponent', label: 'Opponent' },
];
const SECONDARY = TABS.filter((t) => !PRIMARY.some((p) => p.tab === t));
const MORE_ICON = 'M5 12h.01M12 12h.01M19 12h.01';
const SUBTITLE: Record<Tab, string> = {
  Dashboard: 'Ratings, results and how they change over time',
  Openings: 'What you play and what it scores',
  Games: 'Replay and review any finished game',
  Insights: 'When and how your results change',
  Patterns: 'Mistakes you repeat, and traps worth knowing',
  Progress: 'Are you blundering less?',
  Repertoire: 'Where your games leave your chosen lines',
  Training: 'Daily puzzles, rating goals and a bot to train against',
  Opponent: 'Prepare before you play',
};
const ICONS: Record<Tab, string> = {
  Dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 12h8v9h-8zM3 15h8v6H3z',
  Openings: 'M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1zm0 0v14',
  Games: 'M3 3h18v18H3zM3 12h18M12 3v18',
  Insights: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  Patterns: 'M12 3l9 16H3zM12 10v4M12 17v.5',
  Progress: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  Repertoire: 'M9 6h12M9 12h12M9 18h12M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  Training: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5v1',
  Opponent: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
};

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  );
}

export default function Home() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyses, setAnalyses] = useState(new Map<string, GameAnalysis>());
  const [names, setNames] = useState<Record<Site, string>>({ chesscom: '', lichess: '' });
  const [limit, setLimit] = useState(500);
  const [status, setStatus] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('Dashboard');
  const [timeClass, setTimeClass] = useState('all');
  const [siteFilter, setSiteFilter] = useState('all');
  const [more, setMore] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [opened, setOpened] = useState<Game | null>(null);
  const [board, setBoard] = useState<BoardTheme>('green');

  useEffect(() => {
    const saved = localStorage.getItem('board-theme') as BoardTheme | null;
    if (saved) setBoard(saved);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.board = board;
    localStorage.setItem('board-theme', board);
  }, [board]);

  function openGame(game: Game) {
    setOpened(game);
    go('Games');
  }

  function go(to: Tab) {
    setTab(to);
    setMore(false);
    if (to !== 'Games') setOpened(null);
    window.scrollTo({ top: 0 });
  }

  /**
   * Re-grade analyses saved under older grades, a few at a time so the page stays responsive,
   * and save them so this happens once.
   */
  async function regrade(done: GameAnalysis[], book: Awaited<ReturnType<typeof loadBook>> | undefined) {
    const stale = done.filter((a) => (a.version ?? 1) < GRADES_VERSION);
    for (let i = 0; i < stale.length; i += 20) {
      await new Promise((r) => setTimeout(r));
      const batch = stale.slice(i, i + 20).map((a) => upgrade(a, book));
      setAnalyses((all) => {
        const next = new Map(all);
        for (const a of batch) if (next.get(a.gameId)?.version !== a.version) next.set(a.gameId, a);
        return next;
      });
      await Promise.all(batch.map((a) => saveAnalysis(a).catch(() => {})));
    }
  }

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [more]);

  useEffect(() => {
    // The opening book marks book moves when older analyses are re-graded.
    Promise.all([loadAccounts(), loadAnalyses(), loadBook().catch(() => undefined)])
      .then(([saved, done, book]) => {
        setAccounts(saved);
        setNames((n) => ({ ...n, ...Object.fromEntries(saved.map((a) => [a.site, a.username])) }));
        setAnalyses(new Map(done.map((a) => [a.gameId, a])));
        regrade(done, book);
      })
      .catch(() => setErrors(['Browser storage is unavailable, so nothing will be saved.']))
      .finally(() => setLoading(false));
  }, []);

  const games = useMemo(
    () =>
      accounts
        .flatMap((a) => a.games)
        .filter((g) => (timeClass === 'all' || g.timeClass === timeClass) && (siteFilter === 'all' || g.site === siteFilter))
        .sort((a, b) => b.date - a.date),
    [accounts, timeClass, siteFilter],
  );

  async function sync(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors([]);
    for (const site of SITES) {
      const username = names[site].trim();
      try {
        if (!username) {
          await removeAccount(site);
          setAccounts((list) => list.filter((a) => a.site !== site));
          continue;
        }
        const account = await importAccount(site, username, limit, accounts.find((a) => a.site === site), setStatus);
        setAccounts((list) => [...list.filter((a) => a.site !== site), account].sort((a, b) => a.site.localeCompare(b.site)));
        await saveAccount(account).catch(() => setErrors((e) => [...e, 'Could not save games in this browser.']));
      } catch (e) {
        setErrors((list) => [...list, (e as Error).message]);
      }
    }
    setStatus('');
    setBusy(false);
  }

  function onAnalyzed(analysis: GameAnalysis) {
    setAnalyses((map) => new Map(map).set(analysis.gameId, analysis));
    saveAnalysis(analysis).catch(() => setErrors(['Could not save the analysis in this browser.']));
  }

  const analyzer = useAnalyzer(onAnalyzed);
  const { streak } = useDaily();
  const flame = (t: Tab) => t === 'Training' && streak > 0 && <span className="nav-streak" aria-label={`${streak} day streak`}>🔥{streak}</span>;

  const hasData = accounts.length > 0;
  const filtered = tab !== 'Dashboard' && tab !== 'Opponent';

  const syncForm = (
    <form
      className={`row syncbar${hasData && !syncOpen ? ' collapsed' : ''}`}
      onSubmit={sync}
      hidden={hasData && tab !== 'Dashboard'}
    >
      {SITES.map((site) => (
        <input
          key={site}
          aria-label={`${SITE_NAME[site]} username`}
          placeholder={`${SITE_NAME[site]} username`}
          value={names[site]}
          onChange={(e) => setNames({ ...names, [site]: e.target.value })}
        />
      ))}
      <label className="muted limit">
        Up to{' '}
        <select value={limit} onChange={(e) => setLimit(+e.target.value)}>
          {[100, 500, 1000, 3000].map((n) => <option key={n}>{n}</option>)}
        </select>{' '}
        games per site
      </label>
      <button className="primary" disabled={busy || (!names.chesscom.trim() && !names.lichess.trim())}>
        {busy ? 'Syncing…' : 'Sync games'}
      </button>
      <span className="muted">{status}</span>
    </form>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-mark" src="/brand-mark.png" alt="" width={40} height={40} />
          <span className="brand-name">
            Chess Insights
            <small>Estd. 2026</small>
          </span>
        </div>
        {accounts[0] && (
          <button className="top-account" onClick={() => { go('Dashboard'); setSyncOpen(true); }} aria-label="Change or sync account">
            <Avatar site={accounts[0].site} username={accounts[0].username} size={30} />
            <span>{accounts[0].username}</span>
          </button>
        )}
        <nav className="nav">
          {TABS.map((t) => (
            <Fragment key={t}>
            {GROUPS[t] && <span className="nav-group">{GROUPS[t]}</span>}
            <button className={t === tab && hasData ? 'active' : ''} disabled={!hasData} onClick={() => setTab(t)}>
              <Icon path={ICONS[t]} />
              {t}
              {flame(t)}
            </button>
            </Fragment>
          ))}
        </nav>
        <div className="sidebar-foot">
          {analyzer.running && <p className="working">{analyzer.progress}</p>}
          {accounts.map((a) => (
            <div className="who" key={a.site}>
              <Avatar site={a.site} username={a.username} size={34} />
              <div>
                <strong>{a.username}</strong>
                <span>{SITE_NAME[a.site]} · {a.games.length} games</span>
              </div>
            </div>
          ))}
          <img className="foot-crest" src="/logo-ink.png" alt="" width={700} height={850} />
          <BoardPicker value={board} onChange={setBoard} />
          <p>Your data stays in this browser.</p>
        </div>
      </aside>

      <main>
        {(hasData || loading) && (
        <header className="page-head">
          <div>
            <h1>{hasData ? tab : 'Chess Insights'}</h1>
            <p className="muted">{hasData ? SUBTITLE[tab] : 'Statistics and engine review for your games'}</p>
          </div>
          {hasData && filtered && (
            <div className="row filters">
              <span className="chip">{games.length} games</span>
              <select aria-label="Site" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
                <option value="all">All sites</option>
                {SITES.map((s) => <option key={s} value={s}>{SITE_NAME[s]}</option>)}
              </select>
              <select aria-label="Time control" value={timeClass} onChange={(e) => setTimeClass(e.target.value)}>
                <option value="all">All time controls</option>
                {TIME_CLASSES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
          )}
        </header>
        )}

        {hasData && tab === 'Dashboard' && (
          <button className="sync-toggle" aria-expanded={syncOpen} onClick={() => setSyncOpen(!syncOpen)}>
            <span>{busy ? status || 'Syncing…' : 'Sync new games or change account'}</span>
            <b aria-hidden>{syncOpen ? '−' : '+'}</b>
          </button>
        )}
        {hasData && syncForm}
        {errors.map((e) => <p key={e} className="error">{e}</p>)}

        {loading && <div className="loading" role="status" aria-label="Loading your games" />}

        {!loading && !hasData && (
          <section className="landing">
            <div className="landing-crest">
              <img src="/logo-ink.png" alt="Chess Insights, established 2026" width={700} height={850} />
              <p>Know your game</p>
            </div>
            <div className="landing-copy">
              <span className="eyebrow">Free · private · runs in your browser</span>
              <h2>Find out what is costing you games</h2>
              <p className="muted">
                Sync your Chess.com or Lichess games. Stockfish grades every move from brilliant to blunder, finds the
                mistakes you repeat and builds puzzles from them.
              </p>
              {syncForm}
              <ul className="features">
                {[
                  ['Game Review', 'Every move graded, key moments and accuracy.'],
                  ['Repeat mistakes', 'The errors and traps that keep costing you.'],
                  ['Opponent prep', 'Scout a player, then practise against their bot.'],
                ].map(([title, text]) => (
                  <li key={title}>
                    <b>{title}</b>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Showcase />
          </section>
        )}
        {hasData && (
          <>
            <div className="page" key={tab}>
            {tab === 'Dashboard' && <Dashboard accounts={accounts} analyses={analyses} onNavigate={go} onOpenGame={openGame} />}
            {tab === 'Openings' && <Openings games={games} />}
            {tab === 'Games' && <Games games={games} analyses={analyses} onAnalyzed={onAnalyzed} analyzer={analyzer} opened={opened} />}
            {tab === 'Insights' && <Insights games={games} analyses={analyses} />}
            {tab === 'Patterns' && <Patterns games={games} analyses={analyses} analyzer={analyzer} />}
            {tab === 'Progress' && <Progress games={games} analyses={analyses} analyzer={analyzer} />}
            {tab === 'Repertoire' && <RepertoireCheck games={games} analyses={analyses} />}
            {tab === 'Training' && <Training accounts={accounts} games={games} analyses={analyses} analyzer={analyzer} />}
            </div>
            {/* stays mounted so a loaded opponent survives tab changes */}
            <div hidden={tab !== 'Opponent'}>
              <Opponent analyses={analyses} analyzer={analyzer} onTrain={() => go('Training')} />
            </div>
          </>
        )}
        <footer className="foot">
          Engine: <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">Stockfish.js source</a> ·{' '}
          <a href="/engine/Copying.txt" target="_blank">GPLv3 licence</a> · Opening names from{' '}
          <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">lichess-org</a> · Not affiliated
          with Chess.com or Lichess
          <VisitorCount />
        </footer>
      </main>

      {hasData && (
        <>
          {analyzer.running && <div className="toast" role="status">{analyzer.progress}</div>}
          {more && (
            <div className="sheet-back" onClick={() => setMore(false)}>
              <div className="sheet" role="dialog" aria-modal="true" aria-label="More pages" onClick={(e) => e.stopPropagation()}>
                <div className="sheet-grip" aria-hidden />
                {SECONDARY.map((t) => (
                  <button key={t} className={t === tab ? 'active' : ''} onClick={() => go(t)}>
                    <Icon path={ICONS[t]} />
                    <span>
                      <b>{t}</b>
                      <small>{SUBTITLE[t]}</small>
                    </span>
                  </button>
                ))}
                <BoardPicker value={board} onChange={setBoard} />
                <p className="muted">Your data stays in this browser.</p>
              </div>
            </div>
          )}
          <nav className="tabbar" aria-label="Main">
            {PRIMARY.map((p) => (
              <button key={p.tab} className={p.tab === tab && !more ? 'active' : ''} onClick={() => go(p.tab)}>
                <Icon path={ICONS[p.tab]} />
                {p.label}
                {flame(p.tab)}
              </button>
            ))}
            <button className={more || SECONDARY.includes(tab) ? 'active' : ''} aria-expanded={more} onClick={() => setMore(!more)}>
              <Icon path={MORE_ICON} />
              More
            </button>
          </nav>
        </>
      )}
    </div>
  );
}

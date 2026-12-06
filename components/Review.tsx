'use client';
import { Chess } from 'chess.js';
import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { analyzeGame, formatEval, LABELS, uciToSan, winChance, type GameAnalysis, type Label, type MoveReview } from '@/lib/analysis';
import { Engine } from '@/lib/engine';
import { material } from '@/lib/material';
import { loadBook } from '@/lib/openings';
import { phaseOf, type Phase } from '@/lib/opponent';
import { gameRating } from '@/lib/rating';
import { expectedScore } from '@/lib/stats';
import { BOARD } from '@/lib/theme';
import { SITE_NAME, type Color, type Game } from '@/lib/types';
import { useExplorer } from '@/lib/useExplorer';
import Avatar from './Avatar';
import { Grade, GRADE, phrase } from './Grade';
import { markedSquares, PlayerStrip, WinBar } from './MatchParts';
import ShareButton from './ShareButton';
import { explainMove } from '@/lib/explain';

export const gameTitle = (g: Game) =>
  `${new Date(g.date).toLocaleDateString()} · ${SITE_NAME[g.site]} ${g.timeClass} · ${g.result} as ${g.color} vs ${g.oppName} (${g.oppRating})`;

const PHASES: [Phase, string][] = [
  ['opening', 'Opening'],
  ['middle', 'Middlegame'],
  ['end', 'Endgame'],
];
/** Moves worth jumping to. */
const KEY_LABELS: Label[] = ['brilliant', 'great', 'blunder', 'miss', 'mistake'];
/** Grades that match the engine. */
const TOP: Label[] = ['brilliant', 'great', 'best'];
const moveNumber = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
const FLIP = { win: 'loss', loss: 'win', draw: 'draw' } as const;
const ICON = {
  first: 'M6 5v14M18 5l-9 7 9 7z',
  prev: 'M16 5l-9 7 9 7z',
  next: 'M8 5l9 7-9 7z',
  last: 'M18 5v14M6 5l9 7-9 7z',
};
const StepIcon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const average = (moves: MoveReview[]) => (moves.length ? moves.reduce((s, m) => s + m.accuracy, 0) / moves.length : null);


/**
 * White's winning chance over the game, with key moves marked. Memoized: the current move is an
 * overlay outside it, so stepping through the game does not redraw the chart.
 */
const EvalGraph = memo(function EvalGraph({
  graph,
  moves,
  sans,
  onPick,
}: {
  graph: { ply: number; white: number }[];
  moves: MoveReview[];
  sans: string[];
  onPick: (ply: number) => void;
}) {
  return (
    <ResponsiveContainer width="100%" height={110}>
      <AreaChart
        data={graph}
        margin={{ top: 6, right: 0, bottom: 6, left: 0 }}
        onClick={(s) => s?.activeLabel != null && onPick(Number(s.activeLabel))}
      >
        <XAxis dataKey="ply" hide />
        <YAxis domain={[0, 100]} hide />
        <Tooltip
          formatter={(v) => [`${v}%`, 'White winning chance']}
          labelFormatter={(p) => (Number(p) ? `After ${moveNumber(Number(p) - 1)} ${sans[Number(p) - 1]}` : 'Start')}
        />
        <ReferenceLine y={50} stroke="#555" />
        <Area
          dataKey="white"
          stroke="#f2f1f8"
          fill="#f2f1f8"
          fillOpacity={0.3}
          strokeWidth={1.5}
          isAnimationActive={false}
          dot={(props: { cx?: number; cy?: number; index?: number }) => {
            const move = props.index ? moves[props.index - 1] : undefined;
            if (!move || !KEY_LABELS.includes(move.label) || props.cx === undefined || props.cy === undefined)
              return <g key={props.index} />;
            return (
              <circle key={props.index} cx={props.cx} cy={props.cy} r={4.5} fill={GRADE[move.label].color} stroke="#15130f" strokeWidth={2} />
            );
          }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
});

export default function Review({
  game,
  analysis,
  onAnalyzed,
}: {
  game: Game;
  analysis?: GameAnalysis;
  onAnalyzed: (a: GameAnalysis) => void;
}) {
  const [ply, setPly] = useState(0);
  const [depth, setDepth] = useState(14);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [view, setView] = useState<'Summary' | 'Moves'>('Summary');
  const engine = useRef<Engine | null>(null);

  useEffect(() => () => engine.current?.close(), []);

  const [positions, ucis] = useMemo(() => {
    const chess = new Chess();
    const fens = [chess.fen()];
    const moves: string[] = [];
    for (const san of game.moves) {
      const m = chess.move(san);
      fens.push(chess.fen());
      moves.push(m.from + m.to + (m.promotion ?? ''));
    }
    return [fens, moves];
  }, [game]);

  // Your own moves, tried from any position of the game.
  const mainEvals = useMemo(() => {
    const known = new Map<string, NonNullable<GameAnalysis['evals']>[number]>();
    analysis?.evals.forEach((e, i) => positions[i] && known.set(positions[i], e));
    return known;
  }, [analysis, positions]);
  const explorer = useExplorer((fen) => mainEvals.get(fen));
  const [reply, setReply] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const { line } = explorer;
  const tip = line.at(-1);
  const exploring = line.length > 0;
  const keys = useRef({ exploring, undo: explorer.undo });
  keys.current = { exploring, undo: explorer.undo };
  // Moving along the game leaves any line you were trying.
  const cutLine = explorer.cut;
  useEffect(() => {
    cutLine(0);
    setPicked(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ply, game]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea')) return;
      if (e.key === 'ArrowLeft') {
        if (keys.current.exploring) keys.current.undo();
        else setPly((p) => Math.max(0, p - 1));
      }
      if (e.key === 'ArrowRight' && !keys.current.exploring) setPly((p) => Math.min(game.moves.length, p + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);

  async function run() {
    setError('');
    engine.current = new Engine();
    try {
      const book = await loadBook().catch(() => undefined);
      const result = await analyzeGame(
        game.id,
        game.moves,
        depth,
        (f, d) => engine.current!.search(f, d),
        (done, total) => setProgress(`Analyzing position ${done} of ${total}…`),
        book,
      );
      onAnalyzed(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      engine.current?.close();
      setProgress('');
    }
  }

  const you = game.color;
  const them: Color = you === 'white' ? 'black' : 'white';
  const evaluation = analysis?.evals[ply];
  const played = ply > 0 ? analysis?.moves[ply - 1] : undefined;
  const bestNext = analysis?.moves[ply]?.bestSan;
  const why = useMemo(() => (analysis && ply > 0 ? explainMove(analysis, ply - 1, you) : undefined), [analysis, ply, you]);
  // What the board shows: the game, or the tip of the line you are trying.
  const shownFen = tip?.fen ?? positions[ply];
  const shownEval = tip ? explorer.evalOf(tip.fen) : evaluation;
  const best = shownEval?.best;
  const sans = useMemo(() => [...game.moves.slice(0, ply), ...line.map((m) => m.san)], [game, ply, line]);
  const captured = useMemo(() => material(sans), [sans]);
  const lead = (color: Color) => (color === 'white' ? captured.lead : -captured.lead);
  const yourLast = [...line].reverse().find((m) => m.by === 'you');

  // The last move: tinted in its grade's colour, with the grade's icon on the square it went to.
  const tints: Record<string, string> = {};
  let icon: { square: string; label: Label } | undefined;
  const last = tip ?? (played ? { uci: played.uci, label: played.label as Label | undefined } : undefined);
  if (last) {
    const color = last.label ? GRADE[last.label].color : '#e2c48c';
    tints[last.uci.slice(0, 2)] = `${color}55`;
    tints[last.uci.slice(2, 4)] = `${color}99`;
    if (last.label) icon = { square: last.uci.slice(2, 4), label: last.label };
  }
  if (picked) tints[picked] = 'rgba(226, 196, 140, 0.7)';

  // A new renderer remounts every square, so only make one when the marks change.
  const marks = JSON.stringify([tints, icon]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const renderer = useMemo(() => markedSquares(tints, icon), [marks]);

  /** Try a move on the board. The game's own move just steps forward. */
  function tryMove(from: string, to: string) {
    if (explorer.thinking || from === to) return false;
    if (!exploring) {
      try {
        const m = new Chess(shownFen).move({ from, to, promotion: 'q' });
        if (m.san === game.moves[ply]) {
          setPly(ply + 1);
          return true;
        }
      } catch {
        return false;
      }
    }
    const previous = tip ? { uci: tip.uci, fenBefore: tip.fenBefore } : ply ? { uci: ucis[ply - 1], fenBefore: positions[ply - 1] } : undefined;
    return explorer.play(shownFen, from, to, reply, previous) !== null;
  }

  function clickSquare(square: string) {
    if (picked && tryMove(picked, square)) return setPicked(null);
    const position = new Chess(shownFen);
    const piece = position.get(square as never);
    setPicked(piece && piece.color === position.turn() && square !== picked ? square : null);
  }

  const graph = useMemo(() => analysis?.evals.map((e, i) => ({ ply: i, white: Math.round(winChance(e) * 100) })), [analysis]);
  const sides = (['white', 'black'] as Color[]).map((color) => {
    const moves = analysis?.moves.filter((m) => m.color === color) ?? [];
    const accuracy = average(moves);
    const other = average(analysis?.moves.filter((m) => m.color !== color) ?? []);
    const isMe = color === you;
    return {
      color,
      name: isMe ? 'You' : game.oppName,
      accuracy,
      // Rated against the other player, with the result from this side.
      rating:
        accuracy === null || other === null
          ? null
          : gameRating(accuracy, other, isMe ? game.oppRating : game.myRating, isMe ? game.result : FLIP[game.result]),
      official: isMe ? game.myRating : game.oppRating,
      count: (label: Label) => moves.filter((m) => m.label === label).length,
      phase: (phase: Phase) => average(moves.filter((m) => phaseOf(m.ply) === phase)),
    };
  });
  const mine = sides.find((s) => s.color === you)!;
  const theirs = sides.find((s) => s.color === them)!;
  const moments = analysis?.moves.filter((m) => KEY_LABELS.includes(m.label)) ?? [];
  const usedPhases = PHASES.filter(([phase]) => analysis?.moves.some((m) => phaseOf(m.ply) === phase));
  const step = (to: number) => {
    explorer.cut(0);
    setPly(Math.max(0, Math.min(game.moves.length, to)));
  };

  return (
    <section className="card review">
      <div className="row review-head">
        {game.url && <Avatar key={game.oppName} site={game.site} username={game.oppName} />}
        <h2>{game.url ? gameTitle(game) : `Practice game as ${game.color} vs ${game.oppName}`}</h2>
        {analysis && game.url && (
          <ShareButton
            label="Share game"
            className="push-right"
            filename={`chess-insights-game-${game.id.split('/').pop()}`}
            make={() => import('@/lib/cards').then((m) => m.gameCard({ game, analysis, gameRating: mine.rating, accuracy: mine.accuracy }))}
            text={[
              mine.accuracy !== null ? `${mine.accuracy.toFixed(1)}% accuracy` : '',
              mine.rating !== null ? `played like a ${mine.rating}` : '',
              (() => { const n = analysis.moves.filter((m) => m.color === game.color && m.label === 'brilliant').length; return n ? `${n} Brilliant move${n > 1 ? 's' : ''} !!` : ''; })(),
            ].filter(Boolean).join(' · ') + ` in my ${game.timeClass} game ♟️ Reviewed free on Chess Insights`}
          />
        )}
      </div>
      <p className="muted">
        {game.opening ?? 'Unclassified opening'} · ended by {game.termination}
        {game.url && (
          <>
            {' · '}
            <a href={game.url} target="_blank" rel="noreferrer">open on {SITE_NAME[game.site]}</a>
          </>
        )}
      </p>

      <div className="split play">
        <div className="match">
          <PlayerStrip name={`${game.oppName} (${game.oppRating})`} color={them} taken={captured[them]} lead={lead(them)} />
          <div className="match-row">
            <WinBar
              chance={shownEval ? winChance(shownEval) : null}
              bottom={you}
              text={shownEval ? formatEval(shownEval).replace(/^[+-]/, '') : undefined}
            />
            <div className="board">
              <Chessboard
                options={{
                  ...BOARD,
                  position: shownFen,
                  boardOrientation: you,
                  allowDragging: !explorer.thinking,
                  onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && tryMove(sourceSquare, targetSquare),
                  onSquareClick: ({ square }) => clickSquare(square),
                  squareRenderer: renderer,
                  arrows: best ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: '#338ced' }] : [],
                }}
              />
            </div>
          </div>
          <PlayerStrip name={`You (${game.myRating})`} color={you} taken={captured[you]} lead={lead(you)} />
          <div className="row stepper">
            <button aria-label="First move" onClick={() => step(0)}><StepIcon d={ICON.first} /></button>
            <button aria-label="Previous move" onClick={() => (exploring ? explorer.undo() : step(ply - 1))}><StepIcon d={ICON.prev} /></button>
            <button aria-label="Next move" className="primary" disabled={exploring} onClick={() => step(ply + 1)}><StepIcon d={ICON.next} /></button>
            <button aria-label="Last move" onClick={() => step(game.moves.length)}><StepIcon d={ICON.last} /></button>
            <span className="ply-count">
              {exploring ? 'Trying your line' : ply ? `Move ${Math.ceil(ply / 2)} of ${Math.ceil(game.moves.length / 2)}` : 'Start'}
            </span>
          </div>
        </div>

        <div className="side">
          {exploring && (
            <div className="explore">
              <div
                className="coach"
                style={{ '--grade': yourLast?.label ? GRADE[yourLast.label].color : 'var(--accent)' } as React.CSSProperties}
              >
                <div className="coach-head">
                  {yourLast?.label ? <Grade label={yourLast.label} /> : <span className="thinking" aria-hidden />}
                  <span>
                    <strong>{yourLast?.san}</strong>{' '}
                    {yourLast?.label ? <>would be {phrase(yourLast.label)}</> : 'checking…'}
                  </span>
                  {shownEval && <b className="coach-eval">{formatEval(shownEval)}</b>}
                </div>
                <p>
                  {yourLast?.label &&
                    (TOP.includes(yourLast.label)
                      ? "That is the engine's top choice here."
                      : (() => {
                          const better = explorer.evalOf(yourLast.fenBefore)?.best;
                          const san = better && uciToSan(yourLast.fenBefore, better);
                          return san ? `Best here was ${san}.` : '';
                        })())}
                  {line[0] === yourLast && game.moves[ply] && (
                    <span className="muted">
                      {' '}
                      In the game: {game.moves[ply]}
                      {analysis?.moves[ply] && <> ({GRADE[analysis.moves[ply].label].name.toLowerCase()})</>}.
                    </span>
                  )}
                  {explorer.thinking && yourLast?.label && reply && <span className="muted"> Engine is thinking…</span>}
                  {tip?.by === 'engine' && <span> Engine replies <b>{tip.san}</b>. Your move.</span>}
                </p>
              </div>
              <div className="variation-moves" aria-label="Your line">
                {line.map((m, i) => (
                  <button key={i} className={i === line.length - 1 ? 'active' : ''} onClick={() => explorer.cut(i + 1)}>
                    <span className="muted">{moveNumber(ply + i)}</span> {m.san}
                    {m.label && <Grade label={m.label} />}
                  </button>
                ))}
              </div>
              <div className="row variation-bar">
                <label className="muted">
                  <input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} /> Engine replies
                </label>
                <button onClick={explorer.undo}>Take back</button>
                <button className="primary" onClick={() => explorer.cut(0)}>Back to game</button>
              </div>
            </div>
          )}
          {!analysis ? (
            <div className="review-start">
              <h3>Game Review</h3>
              <p className="muted">
                Stockfish grades every move from brilliant to blunder, finds the key moments and measures accuracy. It
                runs on this device.
              </p>
              <div className="row">
                <button className="primary" disabled={!!progress} onClick={run}>Start review</button>
                <label className="muted">
                  Depth{' '}
                  <select value={depth} onChange={(e) => setDepth(+e.target.value)}>
                    {[10, 14, 18].map((d) => <option key={d}>{d}</option>)}
                  </select>
                </label>
              </div>
              <p className="muted">{progress}</p>
              <p className="error">{error}</p>
            </div>
          ) : (
            <>
              <div className="coach" hidden={exploring} style={{ '--grade': played ? GRADE[played.label].color : 'var(--accent)' } as React.CSSProperties}>
                {played ? (
                  <>
                    <div className="coach-head">
                      <Grade label={played.label} />
                      <span>
                        <strong>{moveNumber(played.ply)} {played.san}</strong> was {phrase(played.label)}
                      </span>
                      {evaluation && <b className="coach-eval">{formatEval(evaluation)}</b>}
                    </div>
                    <p>
                      {played.color === you ? 'Your move. ' : `${game.oppName}'s move. `}
                      {why?.text}
                    </p>
                    {why?.swing && Math.abs(why.swing[0] - why.swing[1]) >= 3 && (
                      <p className="swing">
                        {played.color === you ? 'Your' : 'Their'} winning chance{' '}
                        <b>{why.swing[0]}%</b> → <b className={why.swing[1] < why.swing[0] ? 'down' : 'up'}>{why.swing[1]}%</b>
                      </p>
                    )}
                    {bestNext && <p className="muted">Best next (arrow): {bestNext}.</p>}
                    <p className="muted explore-hint">Drag a piece to try a different move here.</p>
                  </>
                ) : (
                  <p>
                    <strong>Starting position.</strong> Press ▶ or use the arrow keys to walk through the game, or jump to a
                    key moment below. Drag a piece at any point to try your own move: it gets graded and the engine answers.
                  </p>
                )}
              </div>

              <div className="graph-wrap">
                <EvalGraph graph={graph ?? []} moves={analysis.moves} sans={game.moves} onPick={setPly} />
                {graph && graph.length > 1 && (
                  <i className="graph-marker" style={{ left: `${(ply / (graph.length - 1)) * 100}%` }} aria-hidden />
                )}
              </div>

              <div className="seg">
                {(['Summary', 'Moves'] as const).map((v) => (
                  <button key={v} className={v === view ? 'active' : ''} onClick={() => setView(v)}>{v}</button>
                ))}
              </div>

              {view === 'Summary' ? (
                <>
                  <div className="accuracy">
                    {[mine, theirs].map((s) => (
                      <div key={s.color} className={s.color}>
                        <span>{s.name}</span>
                        <strong>{s.accuracy === null ? '–' : s.accuracy.toFixed(1)}</strong>
                        <small>accuracy</small>
                        {s.rating !== null && (
                          <div className="game-rating" title={`Rated ${s.official}`}>
                            <b>{s.rating}</b>
                            <small>game rating</small>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {game.url && (
                    <p className="muted rating-note">
                      Expected score from the ratings {game.myRating} vs {game.oppRating}:{' '}
                      <b>{Math.round(expectedScore(game.myRating, game.oppRating) * 100)}%</b>. Game rating estimates the
                      strength each side played at, from accuracy and the result.
                    </p>
                  )}
                  <table className="grades">
                    <thead>
                      <tr>
                        <th />
                        <th className="num">You</th>
                        <th className="num">{game.oppName}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {LABELS.map((label) => (
                        <tr key={label}>
                          <td><Grade label={label} named /></td>
                          <td className="num">{mine.count(label)}</td>
                          <td className="num">{theirs.count(label)}</td>
                        </tr>
                      ))}
                      {usedPhases.map(([phase, name], i) => (
                        <tr key={phase} className={i === 0 ? 'phase first' : 'phase'}>
                          <td>{name} accuracy</td>
                          {[mine, theirs].map((s) => {
                            const value = s.phase(phase);
                            return <td key={s.color} className="num">{value === null ? '–' : value.toFixed(0)}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <h3 className="moments-title">Key moments</h3>
                  {moments.length ? (
                    <div className="moments">
                      {moments.map((m) => (
                        <button key={m.ply} className={ply === m.ply + 1 ? 'active' : ''} onClick={() => setPly(m.ply + 1)}>
                          <Grade label={m.label} />
                          <span>
                            <b>{moveNumber(m.ply)} {m.san}</b> {GRADE[m.label].name.toLowerCase()}
                          </span>
                          <small>{m.color === you ? 'you' : game.oppName}</small>
                          <em className="moment-why">{explainMove(analysis, m.ply, you).text}</em>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="muted">No brilliant or great moves, misses, mistakes or blunders in this game.</p>
                  )}
                </>
              ) : (
                <div className="movelist">
                  {game.moves.map((san, i) => {
                    const label = analysis.moves[i]?.label;
                    return (
                      <Fragment key={i}>
                        {i % 2 === 0 && <span className="muted">{i / 2 + 1}.</span>}
                        <button className={ply === i + 1 ? 'active' : ''} onClick={() => setPly(i + 1)}>
                          {san}
                          {label && <Grade label={label} />}
                        </button>
                      </Fragment>
                    );
                  })}
                </div>
              )}

              <div className="row review-again">
                <button disabled={!!progress} onClick={run}>Analyze again</button>
                <label className="muted">
                  Depth{' '}
                  <select value={depth} onChange={(e) => setDepth(+e.target.value)}>
                    {[10, 14, 18].map((d) => <option key={d}>{d}</option>)}
                  </select>
                </label>
                <span className="muted">
                  {progress ||
                    `Analyzed at depth ${analysis.depth}.${analysis.evals.some((e) => e.second) ? '' : ' Analyze again to find Great moves.'}`}
                </span>
                <span className="error">{error}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

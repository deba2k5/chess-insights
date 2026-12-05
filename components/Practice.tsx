'use client';
import { Chess, type Square } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { gradeMove, uciToSan, winChance, type Evaluation, type GameAnalysis, type Label } from '@/lib/analysis';
import { Engine } from '@/lib/engine';
import { material } from '@/lib/material';
import { epd } from '@/lib/openings';
import { botDepth, bookMove, buildBook, buildStyle, chooseMove, errorRates, numbered, phaseOf } from '@/lib/opponent';
import { BOARD } from '@/lib/theme';
import type { Account, Color, Game } from '@/lib/types';
import Avatar from './Avatar';
import { Grade, phrase } from './Grade';
import { gradeIcon, PlayerStrip, WinBar } from './MatchParts';
import Review from './Review';

export interface Start {
  youPlay: Color;
  moves: string[];
}

const LEVELS = [
  { label: 'Easier', rating: -200, errors: 1.5 },
  { label: 'Their level', rating: 0, errors: 1 },
  { label: 'Harder', rating: 300, errors: 0.5 },
];
const COACH_DEPTH = 11;
const PROMOTIONS = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' };

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 1200;
const percent = (x: number) => `${Math.round(x * 100)}%`;

export default function Practice({
  account,
  analyses,
  start,
  rating: fixedRating,
  name,
  about,
}: {
  account: Account;
  analyses: Map<string, GameAnalysis>;
  start: Start;
  /** Play at this rating instead of the median of the account's games. */
  rating?: number;
  /** The bot's name; defaults to "<username> bot". */
  name?: string;
  /** Replaces the "How this bot plays" description. */
  about?: string;
}) {
  const botName = name ?? `${account.username} bot`;
  const [you, setYou] = useState<Color>(start.youPlay);
  const [line, setLine] = useState<string[]>(start.moves);
  const [moves, setMoves] = useState<string[]>(start.moves);
  const [level, setLevel] = useState(1);
  const [coach, setCoach] = useState(true);
  const [promotion, setPromotion] = useState('q');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<{ label: Label; text: string; square: string } | null>(null);
  const [chance, setChance] = useState('');
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState<Game | null>(null);
  const [reviewed, setReviewed] = useState<GameAnalysis>();
  const [picked, setPicked] = useState('');
  const [resigned, setResigned] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** White's winning chance in the latest position the engine has finished. */
  const [odds, setOdds] = useState<number | null>(null);
  const engine = useRef<Engine | null>(null);
  const evals = useRef(new Map<string, Promise<Evaluation>>());
  /** Position the latest feedback or hint request belongs to, so late answers are dropped. */
  const asked = useRef('');
  const theirs: Color = you === 'white' ? 'black' : 'white';

  const rating = useMemo(() => fixedRating ?? median(account.games.slice(0, 100).map((g) => g.myRating)), [account, fixedRating]);
  const book = useMemo(() => buildBook(account.games, theirs), [account, theirs]);
  const style = useMemo(() => buildStyle(account.games, theirs), [account, theirs]);
  const rates = errorRates(account.games, analyses, rating);

  useEffect(
    () => () => {
      engine.current?.close();
      engine.current = null;
      // Requests made to the closed engine would stay rejected if reused after a remount.
      evals.current.clear();
    },
    [],
  );

  const { chess, last } = useMemo(() => {
    const board = new Chess();
    let latest;
    for (const san of moves) latest = board.move(san);
    return { chess: board, last: latest };
  }, [moves]);
  const theirTurn = (chess.turn() === 'w') === (theirs === 'white');
  const over = chess.isGameOver();
  const inCheck = chess.isCheck();
  const ended = over || resigned;
  const captured = useMemo(() => material(moves), [moves]);

  function evaluate(fen: string) {
    let found = evals.current.get(fen);
    if (!found) {
      engine.current ??= new Engine();
      found = engine.current.search(fen, COACH_DEPTH);
      evals.current.set(fen, found);
      found.catch(() => evals.current.delete(fen));
    }
    return found;
  }

  // Rate every position for the winning-chance bar. The previous value stays up while the
  // engine works, and the cached result also makes coach feedback and hints quick.
  useEffect(() => {
    if (chess.isCheckmate()) return setOdds(chess.turn() === 'w' ? 0 : 1);
    if (chess.isDraw()) return setOdds(0.5);
    let stale = false;
    evaluate(chess.fen())
      .then((e) => {
        if (!stale) setOdds(winChance(e));
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [moves]);

  // The bot replies whenever it is their turn. The cleanup drops replies for positions we have left.
  useEffect(() => {
    if (!theirTurn || ended || review) return;
    let stale = false;
    const fen = chess.fen();
    const known = bookMove(book, fen);
    // Real players answer known positions fast and take longer elsewhere.
    const pause = known ? 350 + Math.random() * 400 : 700 + Math.random() * 1100;
    const timer = setTimeout(async () => {
      if (known) {
        setNote(`${known.san}: they played this ${known.count} of ${known.total} times here.`);
        setChance('');
        setMoves([...moves, known.san]);
        return;
      }
      try {
        engine.current ??= new Engine();
        const botRating = rating + LEVELS[level].rating;
        const candidates = await engine.current.candidates(fen, botDepth(botRating), 20);
        if (stale) return;
        const choice = chooseMove(fen, candidates, {
          rate: Math.min(0.5, rates[phaseOf(moves.length)] * LEVELS[level].errors),
          rating: botRating,
          ply: moves.length,
          style,
          lastTo: last?.captured ? last.to : undefined,
        });
        const played = new Chess(fen).move({
          from: choice.uci.slice(0, 2),
          to: choice.uci.slice(2, 4),
          promotion: choice.uci[4],
        });
        setNote(`${played.san}: outside their games, so this is an imitation of their style.`);
        setChance(choice.loss >= 150 ? 'The bot may have slipped. Look for a way to punish it.' : '');
        setMoves([...moves, played.san]);
      } catch (e) {
        if (!stale) setError((e as Error).message);
      }
    }, pause);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [moves, theirTurn, ended, review, book, level]);

  function clearMessages() {
    asked.current = '';
    setNote('');
    setFeedback(null);
    setChance('');
    setHint('');
    setPicked('');
    setConfirming(false);
  }

  function restart(side: Color, opening: string[]) {
    setYou(side);
    setLine(opening);
    setMoves(opening);
    clearMessages();
    setError('');
    setReview(null);
    setReviewed(undefined);
    setResigned(false);
  }

  /** The first click asks, the second resigns. */
  function resign() {
    if (!confirming) return setConfirming(true);
    clearMessages();
    setResigned(true);
  }

  async function judge(fenBefore: string, fenAfter: string, uci: string, san: string) {
    const square = uci.slice(2, 4);
    asked.current = fenAfter;
    const after = new Chess(fenAfter);
    if (after.isGameOver()) return;
    try {
      const [before, now] = await Promise.all([evaluate(fenBefore), evaluate(fenAfter)]);
      if (asked.current !== fenAfter) return;
      const { label } = gradeMove(fenBefore, uci, before, now);
      const better = before.best ? uciToSan(fenBefore, before.best) : undefined;
      const extra =
        label === 'brilliant'
          ? ' A sacrifice that works.'
          : label === 'great'
            ? ' The only good move.'
          : label === 'best'
            ? ''
            : label === 'excellent' || label === 'good'
              ? better ? ` Best was ${better}.` : ''
              : ` Better was ${better}. Take back to try again.`;
      setFeedback({ label, square, text: `${san} was ${phrase(label)}.${extra}` });
    } catch {
      // closing the page cancels the search; nothing to report
    }
  }

  function drop(from: string, to: string) {
    if (theirTurn || ended) return false;
    const next = new Chess(chess.fen());
    try {
      const played = next.move({ from, to, promotion });
      setMoves([...moves, played.san]);
      clearMessages();
      if (coach) judge(played.before, played.after, from + to + (played.promotion ?? ''), played.san);
      return true;
    } catch {
      return false;
    }
  }

  /** Click a piece, then its destination. */
  function click(square: string) {
    if (theirTurn || ended) return;
    if (picked && drop(picked, square)) return;
    const piece = chess.get(square as Square);
    setPicked(piece && piece.color === chess.turn() ? square : '');
  }

  function takeBack() {
    // back to the last position where it was your turn
    let length = moves.length - 1;
    while (length > line.length && (length % 2 === 0) !== (you === 'white')) length--;
    setMoves(moves.slice(0, Math.max(line.length, length)));
    clearMessages();
  }

  async function showHint() {
    const fen = chess.fen();
    asked.current = fen;
    try {
      const { best } = await evaluate(fen);
      if (asked.current === fen && best) setHint(best);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const result = resigned
    ? 'You resigned. The bot wins.'
    : !over
    ? ''
    : chess.isCheckmate()
      ? theirTurn ? 'Checkmate. You win.' : 'Checkmate. The bot wins.'
      : 'Draw.';

  function openReview() {
    setReview({
      id: `practice:${Date.now()}`,
      site: account.site,
      url: '',
      date: Date.now(),
      timeClass: 'daily',
      rated: false,
      color: you,
      result: resigned ? 'loss' : chess.isCheckmate() ? (theirTurn ? 'win' : 'loss') : 'draw',
      myRating: rating,
      oppRating: rating,
      oppName: botName,
      moves,
      clocks: moves.map(() => null),
      baseSeconds: 0,
      // Shown by Review as "ended by …".
      termination: resigned ? 'resignation' : chess.isCheckmate() ? 'checkmate' : over ? 'draw' : 'stopping early',
    });
  }

  const usual = [...(book.get(epd(chess.fen())) ?? [])];

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (last) for (const square of [last.from, last.to]) squareStyles[square] = { backgroundColor: 'rgba(255, 213, 79, 0.55)' };
  if (inCheck) {
    const king = chess.board().flat().find((p) => p?.type === 'k' && p.color === chess.turn());
    if (king) squareStyles[king.square] = { backgroundColor: 'rgba(235, 98, 99, 0.8)' };
  }
  if (picked) {
    squareStyles[picked] = { ...squareStyles[picked], boxShadow: 'inset 0 0 0 4px #338ced' };
    for (const move of chess.moves({ square: picked as Square, verbose: true })) {
      squareStyles[move.to] = {
        ...squareStyles[move.to],
        backgroundImage: 'radial-gradient(circle, rgba(20, 20, 40, 0.45) 18%, transparent 20%)',
      };
    }
  }

  return (
    <>
      <section className="card practice">
        <div className="row practice-head">
          {!name && <Avatar site={account.site} username={account.username} />}
          <h2 style={{ margin: 0 }}>Practice against {name ? 'the' : 'a'} {botName}</h2>
        </div>
        <details className="about">
        <summary>How this bot plays</summary>
        <p className="muted">
          {about ??
            `It plays their real moves while the position is in their games, then Stockfish shaped by their habits and rating (${rating}). It is an imitation, not the person.`}
        </p>
        <p>
          <span className="chip">Mistakes: opening {percent(rates.opening)}</span>{' '}
          <span className="chip">middlegame {percent(rates.middle)}</span>{' '}
          <span className="chip">endgame {percent(rates.end)}</span>{' '}
          <span className="muted">
            {rates.measured ? `measured from ${rates.moves} analyzed moves` : 'estimated from rating; analyze their games to measure it'}
          </span>
        </p>
        </details>

        <div className="row setup">
          <div className="seg">
            {(['white', 'black'] as Color[]).map((c) => (
              <button key={c} className={c === you ? 'active' : ''} onClick={() => restart(c, [])}>
                You play {c}
              </button>
            ))}
          </div>
          <div className="seg">
            {LEVELS.map((l, i) => (
              <button key={l.label} className={i === level ? 'active' : ''} onClick={() => setLevel(i)}>
                {l.label}
              </button>
            ))}
          </div>
          <label>
            <input type="checkbox" checked={coach} onChange={(e) => { setCoach(e.target.checked); setFeedback(null); }} /> Coach
          </label>
          <label className="muted">
            Promote to{' '}
            <select value={promotion} onChange={(e) => setPromotion(e.target.value)}>
              {Object.entries(PROMOTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        {line.length > 0 && <p className="muted from">Starting from: {numbered(line)}</p>}

        <div className="split play">
          <div className="match">
            <PlayerStrip name={botName} color={theirs} taken={captured[theirs]} lead={theirs === 'white' ? captured.lead : -captured.lead} />
            <div className="match-row">
              <WinBar chance={odds} bottom={you} />
              <div className="board">
                <Chessboard
                  options={{
                    ...BOARD,
                    position: chess.fen(),
                    boardOrientation: you,
                    squareStyles,
                    // The icon stays on your piece until the bot moves onto that square.
                    squareRenderer: gradeIcon(feedback && (theirTurn || last?.to !== feedback.square) ? feedback.square : undefined, feedback?.label),
                    arrows: hint ? [{ startSquare: hint.slice(0, 2), endSquare: hint.slice(2, 4), color: '#338ced' }] : [],
                    onSquareClick: ({ square }) => click(square),
                    onPieceDrop: ({ sourceSquare, targetSquare }) => !!targetSquare && drop(sourceSquare, targetSquare),
                  }}
                />
              </div>
            </div>
            <PlayerStrip name={'You'} color={you} taken={captured[you]} lead={you === 'white' ? captured.lead : -captured.lead} />
            <p className="muted odds">
              {odds === null
                ? 'Calculating winning chances…'
                : `Winning chances: White ${Math.round(odds * 100)}% · Black ${100 - Math.round(odds * 100)}% (engine estimate)`}
            </p>
          </div>
          <div className="side">
            <p className={`status${ended ? ' over' : theirTurn ? ' waiting' : inCheck ? ' check' : ''}`} role="status">
              {result || (theirTurn ? 'Bot is thinking…' : inCheck ? 'You are in check.' : 'Your move. Drag a piece, or tap it and then the target square.')}
            </p>
            <div className="row controls">
              <button onClick={showHint} disabled={theirTurn || ended}>Hint</button>
              <button onClick={takeBack} disabled={resigned || moves.length <= line.length}>Take back</button>
              <button onClick={() => restart(you, line)}>Restart</button>
              <button className="danger" onClick={resign} disabled={ended || moves.length <= line.length}>
                {confirming ? 'Confirm resign' : 'Resign'}
              </button>
              {confirming && <button onClick={() => setConfirming(false)}>Keep playing</button>}
              <button className="primary" onClick={openReview} disabled={moves.length < 4}>Review this game</button>
            </div>
            <p aria-live="polite">{feedback && <><Grade label={feedback.label} /> {feedback.text}</>}</p>
            <p style={{ color: 'var(--accent-text)' }}>{coach && chance}</p>
            <p className="muted">{note}</p>
            <p className="error">{error}</p>
            {moves.length > 0 && <p className="scoresheet">{numbered(moves)}</p>}
            {theirTurn && !ended && usual.length > 0 && (
              <p className="muted">Their usual choices here: {usual.map(([san, n]) => `${san} (${n})`).join(', ')}</p>
            )}
          </div>
        </div>
      </section>
      {review && <Review key={review.id} game={review} analysis={reviewed} onAnalyzed={setReviewed} />}
    </>
  );
}

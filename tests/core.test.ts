import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { bookMove, buildBook, buildStyle, chooseMove, weakLines } from '../lib/opponent';
import { describe, expect, it } from 'vitest';
import { analyzeGame, formatEval, isSacrifice, labelFor, upgrade } from '../lib/analysis';
import { toGame as fromChesscom } from '../lib/chesscom';
import { toGame as fromLichess } from '../lib/lichess';
import { classify } from '../lib/openings';
import { findMistakes, findTraps, weeklyProgress } from '../lib/patterns';
import { findDeviation, parseRepertoire } from '../lib/repertoire';
import { material } from '../lib/material';
import { parseMovetext } from '../lib/pgn';
import { hadTimeTrouble, performanceRating, summarize } from '../lib/stats';
import type { Game } from '../lib/types';

const pgn = `[Event "Live Chess"]
[ECO "C20"]

1. e4 {[%clk 0:03:00]} 1... e5 {[%clk 0:02:59.1]} 2. Qh5?! {[%clk 0:00:10]} 2... Nc6 {[%clk 0:02:50]} 1-0`;

const game = (over: Partial<Game>): Game => ({
  id: 'x', site: 'lichess', url: '', date: 0, timeClass: 'blitz', rated: true, color: 'white',
  result: 'win', myRating: 1500, oppRating: 1500, oppName: 'o', moves: [], clocks: [],
  baseSeconds: 180, termination: 'resign', ...over,
});

describe('importers', () => {
  it('reads moves and clocks from PGN', () => {
    expect(parseMovetext(pgn)).toEqual({ moves: ['e4', 'e5', 'Qh5', 'Nc6'], clocks: [180, 179.1, 10, 170] });
  });

  it('maps a Chess.com game from the player side', () => {
    const g = fromChesscom(
      {
        rules: 'chess', pgn, url: 'u', end_time: 1, time_class: 'blitz', time_control: '180+2', rated: true,
        white: { username: 'Me', result: 'win', rating: 1200 },
        black: { username: 'you', result: 'resigned', rating: 1300 },
      },
      'me',
    )!;
    expect(g).toMatchObject({ color: 'white', result: 'win', termination: 'resign', baseSeconds: 180, oppRating: 1300 });
    expect(hadTimeTrouble(g)).toBe(true);
  });

  it('maps a Lichess game and skips unfinished ones', () => {
    const raw = {
      id: 'abc', variant: 'standard', status: 'mate', speed: 'ultraBullet', createdAt: 5, rated: false,
      moves: 'e4 e5', clocks: [1500, 1400], clock: { initial: 15 }, winner: 'white',
      players: { white: { user: { name: 'a' }, rating: 1000 }, black: { user: { name: 'Me' }, rating: 1100 } },
    };
    expect(fromLichess(raw, 'me')).toMatchObject({
      color: 'black', result: 'loss', timeClass: 'bullet', termination: 'checkmate', clocks: [15, 14],
    });
    expect(fromLichess({ ...raw, status: 'started' }, 'me')).toBeNull();
  });
});

describe('statistics', () => {
  it('scores draws as half', () => {
    expect(summarize([game({}), game({ result: 'draw' })]).score).toBe(0.75);
  });

  it('computes performance rating from rated games only', () => {
    const games = [...Array(10)].map((_, i) => game({ result: i < 7 ? 'win' : 'loss', oppRating: 1400 }));
    expect(performanceRating([...games, game({ rated: false, oppRating: 3000 })])).toEqual({ rating: 1560, games: 10 });
    expect(performanceRating(games.slice(0, 4))).toBeNull();
  });
});

describe('openings', () => {
  const book = JSON.parse(readFileSync('public/openings.json', 'utf8'));
  it('names transpositions identically', () => {
    const a = classify(['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], book);
    const b = classify(['c4', 'e6', 'Nc3', 'Nf6', 'd4', 'Bb4'], book);
    expect(a?.[1]).toContain('Nimzo-Indian');
    expect(b).toEqual(a);
  });
});

describe('analysis', () => {
  it('labels by winning chance lost', () => {
    expect([0.2, 0.12, 0.07, 0.03, 0.01].map((d) => labelFor(d, false))).toEqual(['blunder', 'mistake', 'inaccuracy', 'good', 'excellent']);
    expect(labelFor(0.5, true)).toBe('best');
    expect(labelFor(0, true, true)).toBe('brilliant');
  });

  it('spots a piece left where it can be won', () => {
    const fen = '4k3/8/3p4/8/8/3N4/8/4K3 w - - 0 1';
    expect(isSacrifice(fen, 'd3e5')).toBe(true); // the d6 pawn can take the knight
    expect(isSacrifice(fen, 'd3b4')).toBe(false);
    expect(isSacrifice('4k3/8/3p4/8/8/8/4P3/4K3 w - - 0 1', 'e2e4')).toBe(false); // pawns never count
  });

  it('handles a game ending in mate without asking the engine about it', async () => {
    let calls = 0;
    const result = await analyzeGame('g', ['f3', 'e5', 'g4', 'Qh4#'], 1, async () => {
      calls++;
      return { cp: 0 };
    });
    expect(calls).toBe(4);
    expect(formatEval(result.evals[4])).toBe('0-1');
    expect(result.moves[3].accuracy).toBeCloseTo(100, 2);
    expect(result.moves[3].label).not.toBe('blunder');
  });

  it('grades the only good move as great, but not a plain recapture', async () => {
    const { gradeMove } = await import('../lib/analysis');
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const only = { cp: 50, best: 'e2e4', second: { cp: -400 } };
    expect(gradeMove(start, 'e2e4', only, { cp: 50 }).label).toBe('great');
    // Second-best nearly as good: just the best move.
    expect(gradeMove(start, 'e2e4', { ...only, second: { cp: 20 } }, { cp: 50 }).label).toBe('best');
    // Already winning whatever you play.
    expect(gradeMove(start, 'e2e4', { cp: 900, best: 'e2e4', second: { cp: 600 } }, { cp: 900 }).label).toBe('best');
    // Recapturing on the square just taken on.
    const taken = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    const back = { cp: -30, best: 'd8d5', second: { cp: 400 } };
    expect(gradeMove(taken, 'd8d5', back, { cp: -30 }, { previous: 'e4d5' }).label).toBe('best');
    expect(gradeMove(taken, 'd8d5', back, { cp: -30 }).label).toBe('great');
  });

  it('grades a failure to punish as a miss, and theory as book', async () => {
    const { gradeMove, lastBookPly, analyzeGame } = await import('../lib/analysis');
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    // White was equal, Black blundered to +4, then White threw it back to equal.
    const missed = gradeMove(start, 'a2a3', { cp: 400, best: 'e2e4' }, { cp: 0 }, { earlier: { cp: 0 } });
    expect(missed.label).toBe('miss');
    // The same drop with no gift before it is a plain blunder.
    expect(gradeMove(start, 'a2a3', { cp: 400, best: 'e2e4' }, { cp: 0 }, { earlier: { cp: 380 } }).label).toBe('blunder');
    expect(gradeMove(start, 'a2a3', { cp: 400 }, { cp: 0 }, { book: true }).label).toBe('book');

    const fen = (moves: string[]) => { const c = new Chess(); moves.forEach((m) => c.move(m)); return c.fen().split(' ').slice(0, 4).join(' '); };
    const book = { [fen(['e4'])]: ['B00', 'King Pawn'], [fen(['e4', 'e5', 'Nf3'])]: ['C40', 'King Knight'] } as Record<string, [string, string]>;
    // A gap at 1...e5 still counts: theory runs to the last named position.
    expect(lastBookPly(['e4', 'e5', 'Nf3', 'a6'], book)).toBe(2);
    const result = await analyzeGame('g', ['e4', 'e5', 'Nf3', 'a6'], 1, async () => ({ cp: 0 }), () => {}, book);
    expect(result.moves.map((m) => m.label).slice(0, 3)).toEqual(['book', 'book', 'book']);
    expect(result.moves[3].label).not.toBe('book');
  });

  it('re-grades an old analysis from its saved evaluations', async () => {
    const evals = [20, 30, -250, -240, -900];
    let i = 0;
    const fresh = await analyzeGame('g', ['e4', 'e5', 'Qh5', 'Nc6'], 1, async () => ({ cp: evals[i++], best: 'a2a3' }));
    const old = { ...fresh, version: undefined, moves: fresh.moves.map((m) => ({ ...m, label: 'good' as const, accuracy: 0 })) };
    expect(upgrade(old)).toEqual(fresh);
  });
});

describe('patterns', () => {
  // 1. e4 e5 2. Qh5 Nc6 3. Qxe5+?? gives the queen for a pawn
  const sans = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxe5+', 'Nxe5'];
  const run = () =>
    analyzeGame('x', sans, 1, async (fen) => {
      const [board, turn] = fen.split(' ');
      const afterBlunder = board.includes('4Q3') && turn === 'b';
      return afterBlunder ? { cp: -800, best: 'c6e5' } : { cp: fen.includes('4n3') ? -800 : 0 };
    });

  it('reads a hung queen and its punishment', async () => {
    const analyses = new Map([['x', await run()]]);
    const [mistake] = findMistakes([game({ moves: sans })], analyses, 'player');
    expect(mistake).toMatchObject({ type: 'Moved a piece to where it can be taken', punish: 'Nxe5' });
    expect(findTraps([mistake, mistake])[0].count).toBe(2);
  });

  it('counts blunders per 100 moves by week', async () => {
    const analyses = new Map([['x', await run()]]);
    const [week] = weeklyProgress([game({ moves: sans, date: Date.UTC(2026, 11, 3, 12) })], analyses);
    expect(week).toMatchObject({ games: 1, moves: 3, blunders: 1 });
    expect(week.rate).toBeCloseTo(33.33, 1);
    expect(new Date(week.week).getDay()).toBe(1);
  });
});

describe('repertoire', () => {
  const { moves, errors } = parseRepertoire('1. e4 e5 2. Nf3 Nc6 3. Bc4');

  it('finds who left the line first', () => {
    expect(errors).toEqual([]);
    expect(findDeviation(game({ moves: ['e4', 'e5', 'Qh5'] }), moves)).toMatchObject({ ply: 2, by: 'you', expected: ['Nf3'] });
    expect(findDeviation(game({ moves: ['e4', 'c5'] }), moves)).toMatchObject({ ply: 1, by: 'opponent' });
    expect(findDeviation(game({ moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] }), moves)).toBeNull();
  });

  it('reports illegal moves', () => {
    expect(parseRepertoire('1. e4 e4').errors).toHaveLength(1);
  });
});

describe('opponent bot', () => {
  const games = [
    game({ moves: ['e4', 'e5'] }),
    game({ moves: ['e4', 'c5'] }),
    game({ moves: ['d4', 'd5'] }),
  ];
  const start = new Chess().fen();

  it('plays their moves in proportion to frequency', () => {
    const book = buildBook(games, 'white');
    expect(bookMove(book, start, () => 0)).toEqual({ san: 'e4', count: 2, total: 3 });
    expect(bookMove(book, start, () => 0.9)?.san).toBe('d4');
    expect(bookMove(buildBook(games, 'black'), start)).toBeNull();
  });

  const options = { rating: 800, ply: 0, random: () => 0.5 };
  const candidates = [{ uci: 'e2e4', score: 50 }, { uci: 'd2d4', score: 30 }, { uci: 'g2g4', score: -400 }];

  it('errs only as often as the mistake rate says', () => {
    expect(chooseMove(start, candidates, { ...options, rate: 0 }).uci).not.toBe('g2g4');
    expect(chooseMove(start, candidates, { ...options, rate: 1 })).toEqual({ uci: 'g2g4', loss: 450 });
  });

  it('leans towards the squares they usually use', () => {
    const style = buildStyle([game({ moves: ['d4'] }), game({ moves: ['d4'] })], 'white');
    const pick = (s?: typeof style) => chooseMove(start, candidates, { ...options, rate: 0, style: s, random: () => 0.4 }).uci;
    expect(pick()).toBe('e2e4');
    expect(pick(style)).toBe('d2d4');
  });

  it('takes back a captured piece even when it would otherwise err', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    const recapture = [{ uci: 'd8d5', score: 20 }, { uci: 'a7a6', score: -200 }];
    expect(chooseMove(fen, recapture, { ...options, rate: 1, lastTo: 'd5' }).uci).toBe('d8d5');
  });

  it('finds the line they lose', () => {
    const lost = [...Array(4)].map(() => game({ color: 'black', result: 'loss', moves: ['e4', 'b6', 'd4', 'Bb7'] }));
    const [line] = weakLines(lost, 'black');
    expect(line).toMatchObject({ games: 4, score: 0 });
    expect(line.moves.slice(0, 2)).toEqual(['e4', 'b6']);
    expect(weakLines(lost, 'black')).toHaveLength(1);
  });
});

describe('captured material', () => {
  it('lists what each side took and who is ahead', () => {
    expect(material(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'])).toEqual({ white: ['p'], black: ['p'], lead: 0 });
    expect(material(['e4', 'd5', 'exd5', 'Nf6', 'Bb5+', 'Bd7', 'Bxd7+'])).toEqual({ white: ['p', 'b'], black: [], lead: 4 });
  });
});

describe('rating estimates', () => {
  it('rates a game against the opponent, capped, with the result', async () => {
    const { gameRating } = await import('../lib/rating');
    expect(gameRating(80, 80, 1500, 'draw')).toBe(1500);
    expect(gameRating(90, 80, 1500, 'draw')).toBe(1500 + 0.6 * 250);
    expect(gameRating(80, 80, 1500, 'win')).toBe(1500 + 0.4 * 400);
    expect(gameRating(100, 0, 1500, 'draw')).toBe(1500 + 0.6 * 500);
  });

  it('blends results and analyzed play into an expected rating', async () => {
    const { ratingOutlook, myGameRating } = await import('../lib/rating');
    const games = [...Array(10)].map((_, i) => game({ id: `g${i}`, date: i, result: 'draw', oppRating: 1500 }));
    const moves = (accuracy: number) => [{ color: 'white', accuracy }, { color: 'black', accuracy: 50 }];
    const analyses = new Map(games.slice(0, 4).map((g) => [g.id, { moves: moves(80) } as never]));
    expect(myGameRating(games[0], analyses.get('g0'))).toBe(1500 + 0.6 * 500);
    const o = ratingOutlook(games, analyses, 1450);
    expect(o.results).toEqual({ rating: 1500, games: 10 });
    expect(o.play?.games).toBe(4);
    // 10 games of results (weight 10) and 4 analyzed games (weight 8).
    expect(o.expected).toBe(Math.round((1500 * 10 + o.play!.rating * 8) / 18));
    expect(o.gap).toBe(o.expected! - 1450);
    expect(o.confidence).toBe('medium');
    expect(ratingOutlook([], new Map(), null).expected).toBeNull();
  });
});

import { gamesToReach, pointsPerGame } from '../lib/goal';
import { dailyPuzzles, dayKey, liveStreak, type Puzzle } from '../lib/daily';

describe('rating goal', () => {
  it('needs more games for a bigger climb, and none when already there', () => {
    const near = gamesToReach(400, 500, 700, 8)!;
    const far = gamesToReach(400, 600, 700, 8)!;
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near);
    expect(gamesToReach(600, 600, 700, 8)).toBe(0);
  });
  it('cannot pass the level you play at', () => {
    expect(gamesToReach(400, 600, 550, 8)).toBeNull();
  });
  it('climbs faster when the rating moves more per game', () => {
    expect(gamesToReach(400, 600, 650, 16)!).toBeLessThan(gamesToReach(400, 600, 650, 8)!);
  });
  it('reads points per game from the rating history', () => {
    const games = [400, 410, 402, 411, 419, 410].map((myRating, i) => ({ myRating, date: i }) as never);
    expect(pointsPerGame(games)).toBe(9);
  });
});

describe('daily training', () => {
  const puzzles = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, game: { date: i } }) as unknown as Puzzle);
  it('picks the same five all day and different ones the next day', () => {
    const today = dailyPuzzles(puzzles, '2026-12-06').map((p) => p.id);
    expect(today).toHaveLength(5);
    expect(new Set(today).size).toBe(5);
    expect(dailyPuzzles(puzzles, '2026-12-06').map((p) => p.id)).toEqual(today);
    expect(dailyPuzzles(puzzles, '2026-12-07').map((p) => p.id)).not.toEqual(today);
  });
  it('keeps a streak through yesterday and drops it after a missed day', () => {
    const now = new Date(2026, 11, 6, 12).getTime();
    const state = { day: dayKey(now), solved: [], streak: 4, best: 4, lastComplete: dayKey(now, -1) };
    expect(liveStreak(state, now)).toBe(4);
    expect(liveStreak({ ...state, lastComplete: dayKey(now, -2) }, now)).toBe(0);
  });
});

import { Chess as ExplainChess } from 'chess.js';
import { explainMove } from '../lib/explain';

/** A hand-made analysis: SAN moves, the evaluation after each ply, and labels. */
function fakeAnalysis(sans: string[], evals: { cp?: number; mate?: number; best?: string }[], labels: string[]) {
  const chess = new ExplainChess();
  const moves = sans.map((san, i) => {
    const fenBefore = chess.fen();
    const m = chess.move(san);
    return { ply: i, san, color: m.color === 'w' ? 'white' : 'black', fenBefore, uci: m.from + m.to, best: evals[i].best, label: labels[i], accuracy: 50 };
  });
  return { gameId: 't', depth: 10, version: 3, evals, moves } as never;
}

describe('move explanations', () => {
  it('names the hanging piece and the move that wins it', () => {
    const a = fakeAnalysis(
      ['e4', 'e5', 'Nf3', 'Qg5'],
      [{ cp: 30, best: 'e2e4' }, { cp: 30, best: 'e7e5' }, { cp: 30, best: 'g1f3' }, { cp: 30, best: 'b8c6' }, { cp: 900, best: 'f3g5' }],
      ['best', 'best', 'best', 'blunder'],
    );
    expect(explainMove(a, 3).text).toBe('Qg5 puts your queen where it can be taken: Nxg5 wins it. Better was Nc6.');
  });
  it('spots an allowed mate', () => {
    const a = fakeAnalysis(
      ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6'],
      [{ cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 0 }, { cp: 30 }, { cp: 30, best: 'g7g6' }, { mate: 1, best: 'h5f7' }],
      ['best', 'best', 'good', 'best', 'good', 'blunder'],
    );
    expect(explainMove(a, 5).text).toBe('Nf6 allows a forced mate in 1, starting with Qxf7#. Better was g6.');
  });
});

import type { Game, Rating, Result, TimeClass } from './types';
import { header, parseMovetext } from './pgn';

const API = 'https://api.chess.com/pub/player';
const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const TERMINATION: Record<string, string> = {
  checkmated: 'checkmate',
  resigned: 'resign',
  agreed: 'agreement',
  insufficient: 'insufficient material',
  '50move': '50-move rule',
  timevsinsufficient: 'timeout vs insufficient material',
};

async function get(url: string) {
  const res = await fetch(url);
  if (res.status === 404) throw new Error('Chess.com: player not found');
  if (res.status === 429) throw new Error('Chess.com is rate limiting requests. Wait a minute and retry.');
  if (!res.ok) throw new Error(`Chess.com request failed (${res.status})`);
  return res.json();
}

export async function fetchChesscomRatings(username: string): Promise<Rating[]> {
  const stats = await get(`${API}/${encodeURIComponent(username.toLowerCase())}/stats`);
  return (['bullet', 'blitz', 'rapid', 'daily'] as TimeClass[]).map((timeClass) => {
    const entry = stats[timeClass === 'daily' ? 'chess_daily' : `chess_${timeClass}`];
    return { timeClass, current: entry?.last?.rating, peak: entry?.best?.rating };
  });
}

/** Returns null for variants and unfinished or malformed entries. */
export function toGame(raw: any, username: string): Game | null {
  if (raw.rules !== 'chess' || !raw.pgn || header(raw.pgn, 'SetUp') === '1') return null;
  const color = raw.white.username.toLowerCase() === username.toLowerCase() ? 'white' : 'black';
  const me = raw[color];
  const opp = raw[color === 'white' ? 'black' : 'white'];
  const result: Result = me.result === 'win' ? 'win' : DRAWS.has(me.result) ? 'draw' : 'loss';
  const how: string = result === 'win' ? opp.result : me.result;
  const { moves, clocks } = parseMovetext(raw.pgn);
  const control = String(raw.time_control ?? '');
  return {
    id: `chesscom:${raw.url}`,
    site: 'chesscom',
    url: raw.url,
    date: raw.end_time * 1000,
    timeClass: raw.time_class,
    rated: !!raw.rated,
    color,
    result,
    myRating: me.rating,
    oppRating: opp.rating,
    oppName: opp.username,
    moves,
    clocks,
    baseSeconds: control.includes('/') ? 0 : parseInt(control, 10) || 0,
    termination: TERMINATION[how] ?? how,
    eco: header(raw.pgn, 'ECO'),
  };
}

/** Newest first. Stops at `limit` games, or once it reaches months older than `since`. */
export async function fetchChesscomGames(
  username: string,
  limit: number,
  since: number,
  onProgress: (count: number) => void,
): Promise<Game[]> {
  const { archives } = await get(`${API}/${encodeURIComponent(username.toLowerCase())}/games/archives`);
  const games: Game[] = [];
  for (const url of [...archives].reverse()) {
    if (games.length >= limit) break;
    const [year, month] = url.split('/').slice(-2).map(Number);
    if (since && Date.UTC(year, month, 1) <= since) break;
    const data = await get(url); // sequential on purpose: the PubAPI rate limits parallel requests
    for (const raw of [...data.games].reverse()) {
      const game = toGame(raw, username);
      if (game) games.push(game);
      if (games.length >= limit) break;
    }
    onProgress(games.length);
  }
  return games;
}

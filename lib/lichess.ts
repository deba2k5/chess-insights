import type { Color, Game, Rating, TimeClass } from './types';

const API = 'https://lichess.org/api';
const SPEEDS: Record<string, TimeClass> = {
  ultraBullet: 'bullet',
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  classical: 'classical',
  correspondence: 'daily',
};
const TERMINATION: Record<string, string> = {
  mate: 'checkmate',
  outoftime: 'timeout',
  timeout: 'abandoned',
};

async function get(url: string, accept = 'application/json') {
  const res = await fetch(url, { headers: { Accept: accept } });
  if (res.status === 404) throw new Error('Lichess: player not found');
  if (res.status === 429) throw new Error('Lichess is rate limiting requests. Wait a minute and retry.');
  if (!res.ok) throw new Error(`Lichess request failed (${res.status})`);
  return res;
}

export async function fetchLichessRatings(username: string): Promise<Rating[]> {
  const name = encodeURIComponent(username);
  const user = await (await get(`${API}/user/${name}`)).json();
  const ratings: Rating[] = [];
  // one request at a time, as Lichess asks
  for (const timeClass of ['bullet', 'blitz', 'rapid', 'classical', 'daily'] as TimeClass[]) {
    const key = timeClass === 'daily' ? 'correspondence' : timeClass;
    const perf = user.perfs?.[key];
    if (!perf?.games) {
      ratings.push({ timeClass });
      continue;
    }
    const detail = await (await get(`${API}/user/${name}/perf/${key}`)).json();
    ratings.push({ timeClass, current: perf.rating, peak: detail.stat?.highest?.int });
  }
  return ratings;
}

/** Returns null for variants, bot-level games and games still in progress. */
export function toGame(raw: any, username: string): Game | null {
  if (raw.variant !== 'standard' || raw.initialFen) return null;
  if (['created', 'started', 'aborted', 'noStart'].includes(raw.status)) return null;
  const mine = username.toLowerCase();
  const color: Color = raw.players.white.user?.name.toLowerCase() === mine ? 'white' : 'black';
  const me = raw.players[color];
  const opp = raw.players[color === 'white' ? 'black' : 'white'];
  if (!opp.user || !me.rating) return null;
  const moves: string[] = raw.moves ? raw.moves.split(' ') : [];
  const live = raw.speed !== 'correspondence';
  return {
    id: `lichess:${raw.id}`,
    site: 'lichess',
    url: `https://lichess.org/${raw.id}${color === 'black' ? '/black' : ''}`,
    date: raw.createdAt,
    timeClass: SPEEDS[raw.speed],
    rated: !!raw.rated,
    color,
    result: !raw.winner ? 'draw' : raw.winner === color ? 'win' : 'loss',
    myRating: me.rating,
    oppRating: opp.rating,
    oppName: opp.user.name,
    moves,
    clocks: moves.map((_, i) => (live && raw.clocks?.[i] != null ? raw.clocks[i] / 100 : null)),
    baseSeconds: raw.clock?.initial ?? 0,
    termination: TERMINATION[raw.status] ?? raw.status,
    eco: raw.opening?.eco,
    opening: raw.opening?.name,
  };
}

/** Newest first; reads the ndjson stream so progress shows while it downloads. */
export async function fetchLichessGames(
  username: string,
  limit: number,
  since: number,
  onProgress: (count: number) => void,
): Promise<Game[]> {
  const params = new URLSearchParams({ max: String(limit), clocks: 'true', opening: 'true' });
  if (since) params.set('since', String(since));
  const res = await get(`${API}/games/user/${encodeURIComponent(username)}?${params}`, 'application/x-ndjson');
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  const games: Game[] = [];
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    buffer += value ?? '';
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      const game = toGame(JSON.parse(line), username);
      if (game) games.push(game);
    }
    onProgress(games.length);
    if (done) return games;
  }
}

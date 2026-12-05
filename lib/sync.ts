import { fetchChesscomGames, fetchChesscomRatings } from './chesscom';
import { fetchLichessGames, fetchLichessRatings } from './lichess';
import { loadBook, nameOpenings } from './openings';
import { SITE_NAME, type Account, type Game, type Site } from './types';

/** Overlap on incremental syncs, to catch games that finished after the last one. */
const OVERLAP = 14 * 24 * 3600 * 1000;

export async function importAccount(
  site: Site,
  username: string,
  limit: number,
  previous: Account | undefined,
  onStatus: (text: string) => void,
): Promise<Account> {
  const name = username.trim();
  // Only fetch new games when the same player was imported with at least this cap.
  const reuse =
    previous && previous.username.toLowerCase() === name.toLowerCase() && previous.limit >= limit
      ? previous
      : undefined;
  const newest = reuse?.games[0]?.date;
  const since = newest ? newest - OVERLAP : 0;
  const progress = (n: number) => onStatus(`${SITE_NAME[site]}: ${n} games loaded…`);

  onStatus(`${SITE_NAME[site]}: reading ratings…`);
  const ratings = await (site === 'chesscom' ? fetchChesscomRatings : fetchLichessRatings)(name);
  const fetched = await (site === 'chesscom' ? fetchChesscomGames : fetchLichessGames)(name, limit, since, progress);

  onStatus(`${SITE_NAME[site]}: naming openings…`);
  const merged = new Map<string, Game>((reuse?.games ?? []).map((g) => [g.id, g]));
  for (const g of nameOpenings(fetched, await loadBook())) merged.set(g.id, g);

  return {
    site,
    username: name,
    ratings,
    games: [...merged.values()].sort((a, b) => b.date - a.date),
    limit: reuse ? reuse.limit : limit,
    syncedAt: Date.now(),
  };
}

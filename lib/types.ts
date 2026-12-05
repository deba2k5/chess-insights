export type Site = 'chesscom' | 'lichess';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';
export type Color = 'white' | 'black';
export type Result = 'win' | 'draw' | 'loss';

export const SITE_NAME: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' };
export const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'daily'];

/** One finished standard-chess game, seen from the imported player's side. */
export interface Game {
  id: string;
  site: Site;
  url: string;
  date: number;
  timeClass: TimeClass;
  rated: boolean;
  color: Color;
  result: Result;
  myRating: number;
  oppRating: number;
  oppName: string;
  /** SAN moves, both sides. */
  moves: string[];
  /** Seconds left on the mover's clock after each ply. */
  clocks: (number | null)[];
  /** Starting clock in seconds; 0 when the game has no live clock. */
  baseSeconds: number;
  /** How the game ended: checkmate, resign, timeout, ... */
  termination: string;
  eco?: string;
  opening?: string;
}

export interface Rating {
  timeClass: TimeClass;
  current?: number;
  peak?: number;
}

export interface Account {
  site: Site;
  username: string;
  ratings: Rating[];
  games: Game[];
  /** Per-site game cap used for the last import. */
  limit: number;
  syncedAt: number;
}

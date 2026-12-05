'use client';
import { Chess } from 'chess.js';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { defaultPieces } from 'react-chessboard';
import { GRADE } from '@/components/Grade';
import type { GameAnalysis, Label } from './analysis';
import { myGameRating as myGameRatingOf } from './rating';
import type { Color, Game } from './types';

/** Share cards: images drawn in the browser, sized for X (16:9). Nothing is uploaded. */
export const CARD_W = 1200;
export const CARD_H = 675;
const SCALE = 2;
export const SITE_URL = 'chess-insights-beta.vercel.app';

const C = {
  page: '#0c0b09',
  raised: '#1d1a16',
  line: '#3a332a',
  gold: '#e2c48c',
  goldDeep: '#b8925a',
  goldText: '#efd9a7',
  text: '#f5f0e6',
  muted: '#a8a092',
  fire: '#ffb35c',
  green: '#8fd18f',
  red: '#eb6263',
};

const fonts = () => {
  const display = getComputedStyle(document.querySelector('h1, h2') ?? document.body).fontFamily || 'Georgia, serif';
  const body = getComputedStyle(document.body).fontFamily || "'Segoe UI', system-ui, sans-serif";
  return { display, body };
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

type Ctx = CanvasRenderingContext2D & { f: ReturnType<typeof fonts> };

/** A card with the background, logo, brand and site link drawn; returns the context to draw on. */
async function base(eyebrow: string): Promise<{ canvas: HTMLCanvasElement; ctx: Ctx }> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W * SCALE;
  canvas.height = CARD_H * SCALE;
  const ctx = canvas.getContext('2d') as Ctx;
  ctx.scale(SCALE, SCALE);
  ctx.f = fonts();
  await document.fonts?.ready;

  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glow = ctx.createRadialGradient(CARD_W * 0.7, CARD_H * 0.35, 20, CARD_W * 0.7, CARD_H * 0.35, 700);
  glow.addColorStop(0, 'rgba(226,196,140,0.13)');
  glow.addColorStop(1, 'rgba(226,196,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = 'rgba(226,196,140,0.35)';
  ctx.lineWidth = 2;
  round(ctx, 14, 14, CARD_W - 28, CARD_H - 28, 22);
  ctx.stroke();

  try {
    const logo = await loadImage('/logo-ink.png');
    ctx.drawImage(logo, 48, 40, 50, (50 * logo.height) / logo.width);
  } catch {}
  text(ctx, 'Chess Insights', 112, 72, { size: 26, font: 'display', color: C.gold, weight: 600 });
  text(ctx, eyebrow.toUpperCase(), 113, 98, { size: 13, color: C.muted, weight: 700, spacing: 2 });

  text(ctx, SITE_URL, 48, CARD_H - 44, { size: 20, color: C.gold, weight: 600 });
  text(ctx, 'Free chess coach · Chess.com + Lichess', CARD_W - 48, CARD_H - 44, { size: 17, color: C.muted, align: 'right' });
  return { canvas, ctx };
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  o: { size: number; color?: string; font?: 'display' | 'body'; weight?: number; align?: CanvasTextAlign; spacing?: number },
) {
  ctx.font = `${o.weight ?? 400} ${o.size}px ${o.font === 'display' ? ctx.f.display : ctx.f.body}`;
  ctx.fillStyle = o.color ?? C.text;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${o.spacing ?? 0}px`;
  ctx.fillText(value, x, y);
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  return ctx.measureText(value).width;
}

function panel(ctx: Ctx, x: number, y: number, w: number, h: number, accent = false) {
  round(ctx, x, y, w, h, 16);
  ctx.fillStyle = accent ? 'rgba(226,196,140,0.10)' : C.raised;
  ctx.fill();
  ctx.strokeStyle = accent ? 'rgba(226,196,140,0.45)' : C.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** A labelled number in a panel. */
function stat(ctx: Ctx, x: number, y: number, w: number, label: string, value: string, note?: string, color = C.text) {
  panel(ctx, x, y, w, 112);
  text(ctx, label.toUpperCase(), x + 20, y + 32, { size: 12, color: C.muted, weight: 700, spacing: 1.5 });
  text(ctx, value, x + 20, y + 78, { size: 40, font: 'display', color, weight: 600 });
  if (note) text(ctx, note, x + 20, y + 100, { size: 14, color: C.muted });
}

function gradeChip(ctx: Ctx, x: number, y: number, label: Label, count: number) {
  const g = GRADE[label];
  ctx.beginPath();
  ctx.arc(x + 18, y, 18, 0, Math.PI * 2);
  ctx.fillStyle = g.color;
  ctx.fill();
  text(ctx, g.symbol, x + 18, y + 6, { size: 15, weight: 800, align: 'center', color: '#fff' });
  text(ctx, `${count}`, x + 46, y + 9, { size: 26, weight: 700, font: 'display' });
  text(ctx, g.name, x + 46, y + 30, { size: 13, color: C.muted });
}

const pieceCache = new Map<string, string>();
/** The app's own piece artwork as SVG markup. */
function pieceSvg(key: keyof typeof defaultPieces): string {
  let svg = pieceCache.get(key);
  if (!svg) {
    const holder = document.createElement('div');
    const root = createRoot(holder);
    flushSync(() => root.render(createElement(defaultPieces[key] as never, {})));
    svg = holder.innerHTML;
    root.unmount();
    pieceCache.set(key, svg);
  }
  return svg;
}

/** The board of `fen` from `orientation`, as an image, using the same pieces as the app. */
async function boardImage(fen: string, orientation: Color, size: number): Promise<HTMLImageElement> {
  const css = getComputedStyle(document.documentElement);
  const dark = css.getPropertyValue('--sq-dark').trim() || '#779556';
  const light = css.getPropertyValue('--sq-light').trim() || '#ebecd0';
  const sq = size / 8;
  const parts: string[] = [];
  const board = new Chess(fen).board();
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const row = orientation === 'white' ? r : 7 - r;
      const col = orientation === 'white' ? c : 7 - c;
      parts.push(`<rect x="${c * sq}" y="${r * sq}" width="${sq}" height="${sq}" fill="${(row + col) % 2 ? dark : light}"/>`);
      const piece = board[row][col];
      if (!piece) continue;
      const key = `${piece.color}${piece.type.toUpperCase()}` as keyof typeof defaultPieces;
      const svg = pieceSvg(key);
      // The artwork fills its container; place and size it on its square instead.
      const placed = svg.replace(/ (width|height)="[^"]*"/g, '').replace('<svg', `<svg x="${c * sq}" y="${r * sq}" width="${sq}" height="${sq}"`);
      parts.push(placed);
    }
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${parts.join('')}</svg>`;
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
}

/* ---------------- the four cards ---------------- */

export async function streakCard(o: { streak: number; best: number; username?: string }) {
  const { canvas, ctx } = await base('Daily training');
  const glow = ctx.createRadialGradient(300, 330, 10, 300, 330, 260);
  glow.addColorStop(0, 'rgba(255,140,50,0.35)');
  glow.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(40, 120, 520, 440);
  text(ctx, '🔥', 300, 400, { size: 200, align: 'center' });

  text(ctx, `${o.streak}`, 600, 330, { size: 150, font: 'display', color: C.fire, weight: 700 });
  text(ctx, `day streak`, 605, 385, { size: 40, weight: 600 });
  text(ctx, `Daily 5 solved ${o.streak} day${o.streak === 1 ? '' : 's'} in a row`, 605, 430, { size: 22, color: C.muted });
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(625 + i * 54, 482, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#2f6b3a';
    ctx.fill();
    ctx.strokeStyle = '#4f9a5c';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '✓', 625 + i * 54, 490, { size: 22, weight: 800, align: 'center' });
  }
  const who = o.username ? `${o.username} · ` : '';
  text(ctx, `${who}best streak ${Math.max(o.best, o.streak)} days`, 605, 545, { size: 18, color: C.goldText });
  return canvas;
}

export async function goalCard(o: {
  from: number;
  target: number;
  current: number;
  timeClass: string;
  gamesLeft: number;
  daysLeft: number;
  username?: string;
}) {
  const { canvas, ctx } = await base(`Rating goal · ${o.timeClass}`);
  const share = Math.max(0, Math.min(1, (o.current - o.from) / Math.max(1, o.target - o.from)));
  text(ctx, '🎯', 60, 250, { size: 70 });
  let x = 150;
  x += text(ctx, `${o.from}`, x, 255, { size: 96, font: 'display', color: C.gold, weight: 600 });
  x += text(ctx, '  →  ', x, 245, { size: 60, color: C.text });
  text(ctx, `${o.target}`, x, 255, { size: 96, font: 'display', color: C.gold, weight: 600 });

  // progress bar
  round(ctx, 60, 300, CARD_W - 120, 26, 13);
  ctx.fillStyle = C.raised;
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  if (share > 0) {
    const fill = ctx.createLinearGradient(60, 0, CARD_W - 60, 0);
    fill.addColorStop(0, C.goldDeep);
    fill.addColorStop(1, C.gold);
    round(ctx, 60, 300, Math.max(26, (CARD_W - 120) * share), 26, 13);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  text(ctx, `Now ${o.current}`, 60, 360, { size: 22, color: C.goldText, weight: 600 });
  text(ctx, `${Math.round(share * 100)}% there`, CARD_W - 60, 360, { size: 22, color: C.goldText, weight: 600, align: 'right' });

  const w = (CARD_W - 120 - 40) / 3;
  const reached = o.current >= o.target;
  stat(ctx, 60, 400, w, 'Points gained', `${o.current - o.from >= 0 ? '+' : ''}${o.current - o.from}`, `since setting the goal`, o.current >= o.from ? C.green : C.red);
  stat(ctx, 60 + w + 20, 400, w, reached ? 'Goal' : 'Games to go', reached ? 'Reached 🎉' : `~${o.gamesLeft}`, reached ? undefined : 'rated games, estimated');
  stat(ctx, 60 + 2 * (w + 20), 400, w, 'Days left', `${o.daysLeft}`, o.username ? `${o.username}'s goal` : undefined);
  return canvas;
}

export async function gameCard(o: { game: Game; analysis: GameAnalysis; gameRating: number | null; accuracy: number | null; username?: string }) {
  const { game, analysis } = o;
  const { canvas, ctx } = await base(`Game review · ${game.timeClass}`);
  const size = 470;
  const fen = analysis.moves.length ? new Chess(analysis.moves[analysis.moves.length - 1].fenBefore) : new Chess();
  const last = analysis.moves[analysis.moves.length - 1];
  if (last) fen.move({ from: last.uci.slice(0, 2), to: last.uci.slice(2, 4), promotion: last.uci[4] });
  try {
    const board = await boardImage(fen.fen(), game.color, size);
    ctx.save();
    round(ctx, 60, 125, size, size, 10);
    ctx.clip();
    ctx.drawImage(board, 60, 125, size, size);
    ctx.restore();
  } catch (e) {
    console.error("share card board", e);
  }

  const x = 580;
  const result = game.result === 'win' ? 'Won' : game.result === 'loss' ? 'Lost' : 'Drew';
  text(ctx, `${result} as ${game.color} vs ${game.oppName} (${game.oppRating})`, x, 160, { size: 22, color: C.muted });
  text(ctx, o.accuracy === null ? '—' : `${o.accuracy.toFixed(1)}%`, x, 250, { size: 92, font: 'display', color: C.gold, weight: 600 });
  text(ctx, 'accuracy', x + 4, 285, { size: 22, color: C.muted });
  if (o.gameRating !== null) {
    panel(ctx, x + 330, 180, 230, 100, true);
    text(ctx, 'GAME RATING', x + 350, 212, { size: 12, color: C.muted, weight: 700, spacing: 1.5 });
    text(ctx, `${o.gameRating}`, x + 350, 262, { size: 46, font: 'display', color: C.goldText, weight: 600 });
  }

  const mine = analysis.moves.filter((m) => m.color === game.color);
  const shown: Label[] = ['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'];
  shown.forEach((label, i) => {
    const count = mine.filter((m) => m.label === label).length;
    gradeChip(ctx, x + (i % 3) * 190, 345 + Math.floor(i / 3) * 80, label, count);
  });
  text(ctx, new Date(game.date).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) + ` · ${Math.ceil(game.moves.length / 2)} moves`, x, 560, { size: 18, color: C.muted });
  return canvas;
}

export async function monthCard(o: {
  month: string;
  games: number;
  score: number;
  ratingChange: { timeClass: string; change: number } | null;
  accuracy: number | null;
  accuracyChange: number | null;
  brilliant: number;
  best: { opp: string; rating: number } | null;
  username?: string;
}) {
  const { canvas, ctx } = await base('Monthly report');
  text(ctx, o.month, 60, 220, { size: 64, font: 'display', color: C.gold, weight: 600 });
  if (o.username) text(ctx, o.username, CARD_W - 60, 220, { size: 26, color: C.goldText, align: 'right', weight: 600 });
  const w = (CARD_W - 120 - 40) / 3;
  const signed = (n: number, digits = 0) => `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;
  stat(ctx, 60, 270, w, 'Games played', `${o.games}`, `${Math.round(o.score * 100)}% score`);
  stat(
    ctx, 60 + w + 20, 270, w,
    'Rating change',
    o.ratingChange ? signed(o.ratingChange.change) : '—',
    o.ratingChange ? o.ratingChange.timeClass : undefined,
    !o.ratingChange ? C.text : o.ratingChange.change >= 0 ? C.green : C.red,
  );
  stat(
    ctx, 60 + 2 * (w + 20), 270, w,
    'Avg accuracy',
    o.accuracy === null ? '—' : `${o.accuracy.toFixed(1)}%`,
    o.accuracyChange === null ? 'analyze games to see it' : `${signed(o.accuracyChange, 1)} vs last month`,
  );
  stat(ctx, 60, 412, w, 'Brilliant moves', `${o.brilliant}`, o.brilliant ? '!!' : 'next month 💪', o.brilliant ? '#1bada6' : C.text);
  panel(ctx, 60 + w + 20, 412, 2 * w + 20, 112, true);
  text(ctx, 'BEST GAME', 60 + w + 40, 444, { size: 12, color: C.muted, weight: 700, spacing: 1.5 });
  text(ctx, o.best ? `Played like a ${o.best.rating}` : 'Analyze games to find it', 60 + w + 40, 490, { size: 34, font: 'display', color: C.goldText, weight: 600 });
  if (o.best) text(ctx, `vs ${o.best.opp}`, 60 + w + 40, 514, { size: 15, color: C.muted });
  return canvas;
}

/** The last 30 days of an account, for the monthly card. */
export function monthSummary(games: Game[], analyses: Map<string, GameAnalysis>, username?: string, now = Date.now()) {
  const DAY = 86_400_000;
  const recent = games.filter((g) => g.date >= now - 30 * DAY).sort((a, b) => a.date - b.date);
  const before = games.filter((g) => g.date < now - 30 * DAY && g.date >= now - 60 * DAY);
  const score = recent.length ? recent.reduce((s, g) => s + (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0), 0) / recent.length : 0;

  // Rating change in the time control played most this month.
  const counts = new Map<string, Game[]>();
  for (const g of recent.filter((g) => g.rated)) counts.set(g.timeClass, [...(counts.get(g.timeClass) ?? []), g]);
  const main = [...counts].sort((a, b) => b[1].length - a[1].length)[0];
  const ratingChange = main && main[1].length > 1 ? { timeClass: main[0], change: main[1][main[1].length - 1].myRating - main[1][0].myRating } : null;

  const accuracyOf = (list: Game[]) => {
    const values = list
      .map((g) => {
        const mine = analyses.get(g.id)?.moves.filter((m) => m.color === g.color) ?? [];
        return mine.length ? mine.reduce((s, m) => s + m.accuracy, 0) / mine.length : null;
      })
      .filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  };
  const accuracy = accuracyOf(recent);
  const previous = accuracyOf(before);

  let brilliant = 0;
  let best: { opp: string; rating: number } | null = null;
  for (const g of recent) {
    const a = analyses.get(g.id);
    if (!a) continue;
    brilliant += a.moves.filter((m) => m.color === g.color && m.label === 'brilliant').length;
    const rating = myGameRatingOf(g, a);
    if (rating !== null && (!best || rating > best.rating)) best = { opp: `${g.oppName} (${g.oppRating})`, rating };
  }
  return {
    month: 'My last 30 days',
    games: recent.length,
    score,
    ratingChange,
    accuracy,
    accuracyChange: accuracy !== null && previous !== null ? accuracy - previous : null,
    brilliant,
    best,
    username,
  };
}

'use client';
import { defaultPieces, type SquareRenderer } from 'react-chessboard';
import type { Label } from '@/lib/analysis';
import type { Color } from '@/lib/types';
import { GRADE } from './Grade';

/** One player's name with everything they have captured; always shown, even when empty. */
export function PlayerStrip({ name, color, taken, lead }: { name: string; color: Color; taken: string[]; lead: number }) {
  const victim = color === 'white' ? 'b' : 'w';
  return (
    <div className="player">
      <strong>{name}</strong>
      <span className="taken" aria-label={`${name} captured ${taken.length} pieces`}>
        {taken.map((type, i) => {
          const Piece = defaultPieces[victim + type.toUpperCase()];
          return (
            <i key={i}>
              <Piece />
            </i>
          );
        })}
        {taken.length === 0 && <small>no captures yet</small>}
        {lead > 0 && <b>+{lead}</b>}
      </span>
    </div>
  );
}

/**
 * Vertical bar, your colour at the bottom. Shows percentages at both ends, or with `text`
 * (an evaluation such as "0.46") only at the end of the side that is ahead.
 */
export function WinBar({ chance, bottom, text }: { chance: number | null; bottom: Color; text?: string }) {
  const white = chance === null ? null : Math.round(chance * 100);
  const share = (color: Color) => (white === null ? null : color === 'white' ? white : 100 - white);
  const top: Color = bottom === 'white' ? 'black' : 'white';
  const label = (color: Color) => {
    if (chance === null) return '…';
    if (text === undefined) return `${share(color)}%`;
    return (color === 'white') === chance >= 0.5 ? text : '';
  };
  return (
    <div
      className="winbar"
      role="img"
      aria-label={white === null ? 'Calculating winning chances' : `Winning chances: White ${white}%, Black ${100 - white}%`}
    >
      {[top, bottom].map((color) => (
        <div key={color} className={color} style={{ height: `${share(color) ?? 50}%` }} />
      ))}
      <span className={`top on-${top}`}>{label(top)}</span>
      <span className={`bottom on-${bottom}`}>{label(bottom)}</span>
    </div>
  );
}

/** Board square renderer that pins a grade icon to the corner of one square, as Chess.com does. */
export function gradeIcon(square: string | undefined, label: Label | undefined, from?: string): SquareRenderer | undefined {
  if (!square || !label) return undefined;
  const color = GRADE[label].color;
  return markedSquares({ ...(from && { [from]: `${color}55` }), [square]: `${color}99` }, { square, label });
}

/**
 * Board square renderer that tints squares and can pin a grade icon to one of them.
 * A custom renderer drops squareStyles, so every tint is drawn here.
 */
export function markedSquares(tints: Record<string, string>, icon?: { square: string; label: Label }): SquareRenderer {
  function MarkedSquare({ square: here, children }: Parameters<SquareRenderer>[0]) {
    const background = tints[here];
    const grade = icon && here === icon.square ? GRADE[icon.label] : undefined;
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {background && <div style={{ position: 'absolute', inset: 0, background, pointerEvents: 'none' }} />}
        {children}
        {grade && (
          <span className="board-grade" style={{ '--grade': grade.color } as React.CSSProperties} title={grade.name}>
            {grade.symbol}
          </span>
        )}
      </div>
    );
  }
  return MarkedSquare;
}

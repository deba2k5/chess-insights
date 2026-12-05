'use client';
import { BOARD_THEMES, type BoardTheme } from '@/lib/theme';

export default function BoardPicker({ value, onChange }: { value: BoardTheme; onChange: (theme: BoardTheme) => void }) {
  return (
    <div className="board-picker" role="radiogroup" aria-label="Board colours">
      <span>Board</span>
      {BOARD_THEMES.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={t.id === value}
          aria-label={t.name}
          title={t.name}
          className={t.id === value ? 'on' : ''}
          style={{ background: `conic-gradient(${t.dark} 0 25%, ${t.light} 0 50%, ${t.dark} 0 75%, ${t.light} 0)` }}
          onClick={() => onChange(t.id)}
        />
      ))}
    </div>
  );
}

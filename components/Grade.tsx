import type { Label } from '@/lib/analysis';

/** Name, symbol and colour per grade. Colour is never the only cue: the name or symbol goes with it. */
export const GRADE: Record<Label, { name: string; symbol: string; color: string }> = {
  brilliant: { name: 'Brilliant', symbol: '!!', color: '#1bada6' },
  great: { name: 'Great', symbol: '!', color: '#5c8bb0' },
  best: { name: 'Best', symbol: '★', color: '#81b64c' },
  excellent: { name: 'Excellent', symbol: '+', color: '#96bc4b' },
  good: { name: 'Good', symbol: '✓', color: '#8a9a7b' },
  book: { name: 'Book', symbol: '≡', color: '#a88865' },
  inaccuracy: { name: 'Inaccuracy', symbol: '?!', color: '#d28e05' },
  mistake: { name: 'Mistake', symbol: '?', color: '#e76624' },
  miss: { name: 'Miss', symbol: '✕', color: '#e3607f' },
  blunder: { name: 'Blunder', symbol: '??', color: '#eb6263' },
};

export function Grade({ label, named = false }: { label: Label; named?: boolean }) {
  const g = GRADE[label];
  return (
    <span className="grade" style={{ '--grade': g.color } as React.CSSProperties} title={g.name}>
      <i aria-hidden>{g.symbol}</i>
      {named ? g.name : <span className="sr-only">{g.name}</span>}
    </span>
  );
}

/** "a brilliant move", "an inaccuracy" */
export function phrase(label: Label) {
  const noun = label === 'inaccuracy' || label === 'mistake' || label === 'blunder' || label === 'miss';
  const text = noun ? label : `${label} move`;
  return `${/^[aeiou]/.test(text) ? 'an' : 'a'} ${text}`;
}

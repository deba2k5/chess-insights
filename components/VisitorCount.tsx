'use client';
import { useEffect, useState } from 'react';

const SEEN = 'chess-insights-visited';
const format = (n: number) => n.toLocaleString('en');

/** "1,234 visitors · 5,678 visits" in the footer. Hidden until the counter answers. */
export default function VisitorCount() {
  const [totals, setTotals] = useState<{ visitors: number; views: number } | null>(null);

  useEffect(() => {
    let first = false;
    // A visit is counted once per browser tab session, so reloads and React's double effects
    // in development do not inflate it.
    let counted = false;
    try {
      first = !localStorage.getItem(SEEN);
      counted = sessionStorage.getItem(SEEN) === '1';
    } catch {}
    const request = counted
      ? fetch('/api/visits')
      : fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ first }) });
    try {
      sessionStorage.setItem(SEEN, '1');
    } catch {}
    request
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data.visitors !== 'number') return;
        setTotals(data);
        try {
          localStorage.setItem(SEEN, '1');
        } catch {}
      })
      .catch(() => {});
  }, []);

  if (!totals) return null;
  return (
    <span className="visitor-count" title="Each browser counts once as a visitor; visits count every time the app is opened.">
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
        <path d="M12 5C6.5 5 2.5 9.6 1.5 12c1 2.4 5 7 10.5 7s9.5-4.6 10.5-7C21.5 9.6 17.5 5 12 5Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z" fill="currentColor" />
      </svg>
      <b>{format(totals.visitors)}</b> visitors · <b>{format(totals.views)}</b> visits
    </span>
  );
}

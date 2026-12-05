/** Reads SAN moves and %clk times from a main-line PGN without replaying it. */
export function parseMovetext(pgn: string): { moves: string[]; clocks: (number | null)[] } {
  const body = pgn.replace(/^\s*\[.*\]\s*$/gm, '');
  const moves: string[] = [];
  const clocks: (number | null)[] = [];
  for (const [token, comment] of body.matchAll(/\{([^}]*)\}|[^\s{}]+/g)) {
    if (comment !== undefined) {
      const clk = comment.match(/%clk\s+(\d+):(\d+):([\d.]+)/);
      if (clk && moves.length) clocks[moves.length - 1] = +clk[1] * 3600 + +clk[2] * 60 + +clk[3];
      continue;
    }
    const san = token.replace(/^\d+\.+/, '').replace(/[!?]+$/, '');
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*|\$\d+)$/.test(san)) continue;
    moves.push(san);
    clocks.push(null);
  }
  return { moves, clocks };
}

export function header(pgn: string, name: string): string | undefined {
  return pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1];
}

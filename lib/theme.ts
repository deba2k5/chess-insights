/** Board colours come from CSS variables, so a theme change needs no re-render of the boards. */
export const BOARD = {
  darkSquareStyle: { backgroundColor: 'var(--sq-dark)' },
  lightSquareStyle: { backgroundColor: 'var(--sq-light)' },
  darkSquareNotationStyle: { color: 'var(--sq-light)', fontWeight: 600 },
  lightSquareNotationStyle: { color: 'var(--sq-dark)', fontWeight: 600 },
};

export const BOARD_THEMES = [
  { id: 'green', name: 'Green', dark: '#779954', light: '#e9edcc' },
  { id: 'walnut', name: 'Walnut', dark: '#b58863', light: '#f0d9b5' },
  { id: 'ocean', name: 'Ocean', dark: '#6b8fb5', light: '#e3eaf2' },
  { id: 'violet', name: 'Violet', dark: '#6f68a6', light: '#e7e4f4' },
] as const;
export type BoardTheme = (typeof BOARD_THEMES)[number]['id'];

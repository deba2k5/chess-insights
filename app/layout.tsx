import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// Downloaded at build time and served from this app, so visitors make no font requests elsewhere.
const body = Inter({ subsets: ['latin'], variable: '--font-body' });
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display' });

const description = 'Statistics and engine review for your Chess.com and Lichess games';

export const metadata: Metadata = {
  metadataBase: new URL('https://chess-insights-beta.vercel.app'),
  title: 'Chess Insights',
  description,
  openGraph: { title: 'Chess Insights', description, siteName: 'Chess Insights', type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Chess Insights', description },
};

// "cover" lets the bottom tab bar sit clear of the home indicator on phones.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0c0b09' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}

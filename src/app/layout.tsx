import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Obsidian Terminal — 30-Day 2-Hour Wilder RSI(14) Oversold Scanner',
  description:
    'Live US equities scanner tracking liquid $30–$200 stocks near the 30 oversold level on 14-period Wilder RSI(14) using a 30-day 2-hour chart.',
  openGraph: {
    title: 'Obsidian Terminal — 30D 2H Wilder RSI(14) Oversold Scanner',
    description:
      'Live US equities scanner for $30–$200 stocks touching or crossing the 30 level on 14-period Wilder RSI(14) with 30-day 2-hour charts, earnings warnings, and insider filings.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#040507] text-[#eef2f6] antialiased selection:bg-[#00d4ff]/25 selection:text-[#00d4ff]">
        {children}
      </body>
    </html>
  );
}

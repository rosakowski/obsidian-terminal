import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { SITE_NAME, SITE_URL } from '@/lib/site';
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
  metadataBase: new URL(SITE_URL),
  title: `${SITE_NAME} — 30-Day 2-Hour Wilder RSI(14) Stock Scanner`,
  description:
    'Live US equities scanner tracking 520 liquid $30–$200 stocks touching or crossing the 30 oversold line on 14-period Wilder RSI(14) using 30-day 2-hour consolidated SIP charts, earnings guardrails, SEC Form 4 insiders, and public MCP/API feeds.',
  keywords: [
    'Obsidian Terminal',
    'RSI-30 stock scanner',
    'Wilder RSI 14 scanner',
    '30-day 2-hour chart scanner',
    'oversold US stocks',
    'SEC Form 4 insider buying',
    'stock market MCP server',
  ],
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: `${SITE_URL}/`,
    types: {
      'text/markdown': `${SITE_URL}/api/signals?format=markdown`,
      'application/rss+xml': `${SITE_URL}/feed.xml`,
    },
  },
  openGraph: {
    title: `${SITE_NAME} — 30D 2H Wilder RSI(14) Oversold Stock Scanner`,
    description:
      'Live US equities scanner for $30–$200 stocks touching or crossing the 30 level on 14-period Wilder RSI(14) with 30-day 2-hour charts, earnings warnings, insider filings, and public MCP/API feeds.',
    url: `${SITE_URL}/`,
    siteName: SITE_NAME,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${SITE_NAME} — 30D 2H Wilder RSI(14) Stock Scanner`,
    description:
      'Live 30-day 2-hour Wilder RSI(14) US stock scanner with earnings warnings, SEC Form 4 insiders, and public MCP/API feeds.',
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

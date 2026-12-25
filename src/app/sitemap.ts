import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

const FEATURED_TICKERS = [
  'TLT',
  'LEN',
  'TGT',
  'HAS',
  'STZ',
  'ROST',
  'EBAY',
  'CAVA',
  'BLDR',
  'BBY',
  'AAPL',
  'MSFT',
  'NVDA',
  'AMD',
  'INTC',
  'SPY',
  'QQQ',
  'DIS',
  'NKE',
  'BA',
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const core: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${SITE_URL}/signals`, lastModified: now, changeFrequency: 'hourly', priority: 0.95 },
    { url: `${SITE_URL}/docs`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/developers`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${SITE_URL}/mcp`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];

  const tickers: MetadataRoute.Sitemap = FEATURED_TICKERS.map((sym) => ({
    url: `${SITE_URL}/ticker/${sym}`,
    lastModified: now,
    changeFrequency: 'hourly',
    priority: 0.75,
  }));

  return [...core, ...tickers];
}

import { NextResponse } from 'next/server';
import { getLiveSignals, renderSignalsRssXml } from '@/lib/signals';
import { PUBLIC_CORS_HEADERS } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const preset = url.searchParams.get('preset');
    const skipEr = url.searchParams.get('skipEr') === '1';
    const signals = await getLiveSignals({ preset, skipEr });
    const xml = renderSignalsRssXml(signals);

    return new NextResponse(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=120',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=120, stale-while-revalidate=120',
        ...PUBLIC_CORS_HEADERS,
      },
    });
  } catch (err) {
    console.error('[feed.xml] error:', err);
    return new NextResponse('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Obsidian Terminal</title></channel></rss>', {
      status: 503,
      headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
    });
  }
}

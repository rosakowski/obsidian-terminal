import { NextResponse } from 'next/server';
import { getCachedChart } from '@/lib/scanner-service';
import {
  getLiveSignals,
  renderSignalsMarkdown,
} from '@/lib/signals';
import { apiErrorJson, PUBLIC_CORS_HEADERS } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function wantsMarkdown(request: Request, formatParam: string | null): boolean {
  if (formatParam === 'markdown' || formatParam === 'md') return true;
  if (formatParam === 'json') return false;
  const accept = (request.headers.get('accept') || '').toLowerCase();
  return accept.includes('text/markdown');
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

/**
 * Primary autonomous-agent polling endpoint for Obsidian Terminal.
 * Returns deduplicated, actionable 30D 2H Wilder RSI(14) alerts, earnings warnings,
 * SEC Form 4 insider buying/selling, and recommended poll cadence.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';
    const preset = url.searchParams.get('preset');
    const format = url.searchParams.get('format');
    const skipEr = url.searchParams.get('skipEr') === '1' || url.searchParams.get('skipEr') === 'true';
    const rawMinP = url.searchParams.get('minP');
    const rawMaxP = url.searchParams.get('maxP');
    const minP = rawMinP !== null ? Math.max(0, Number(rawMinP) || 0) : undefined;
    const maxP = rawMaxP !== null ? Math.max((minP ?? 0) + 1, Number(rawMaxP) || 200) : undefined;

    const rawSym = (url.searchParams.get('sym') || '').trim().toUpperCase();
    const validSym = /^[A-Z]{1,5}([.-][A-Z])?$/.test(rawSym) ? rawSym : '';

    const [signals, focusChart] = await Promise.all([
      getLiveSignals({ preset, sessionMode, minP, maxP, skipEr }),
      validSym ? getCachedChart({ symbol: validSym, sessionMode }).catch(() => null) : Promise.resolve(null),
    ]);

    const cacheHeaders = {
      'Cache-Control': 'public, max-age=15, s-maxage=90, stale-while-revalidate=90',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=90, stale-while-revalidate=90',
      Vary: 'Accept',
      ...PUBLIC_CORS_HEADERS,
    };

    if (wantsMarkdown(request, format)) {
      const md = renderSignalsMarkdown(signals, focusChart);
      return new NextResponse(md, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          ...cacheHeaders,
        },
      });
    }

    if (format === 'text') {
      const text = [
        `${signals.site} — ${signals.marketStatus.label} (${signals.generatedAt})`,
        signals.summary,
        '',
        ...signals.actionableAlerts.map(
          (a) =>
            `[${a.priority.toUpperCase()}] ${a.symbol} $${a.price.toFixed(2)} (${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}%) RSI=${a.rsi.toFixed(2)} prev=${a.prevRsi.toFixed(2)} ${a.category}${a.erWithin7d ? ` ER:${a.earningsDate}` : ''} id=${a.alertId}`
        ),
        '',
        `Tickers: ${signals.tickers.join(', ')}`,
      ].join('\n');
      return new NextResponse(text, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          ...cacheHeaders,
        },
      });
    }

    return NextResponse.json(
      focusChart
        ? {
            ...signals,
            focusTicker: {
              symbol: focusChart.symbol,
              name: focusChart.name,
              sector: focusChart.sector,
              latestPrice: focusChart.latestPrice,
              prevClose: focusChart.prevClose,
              changePct: focusChart.changePct,
              latestRsi: focusChart.latestRsi,
              prevRsi: focusChart.prevRsi,
              vwap: focusChart.vwap[focusChart.vwap.length - 1]?.value ?? null,
              bbLower: focusChart.bbLower[focusChart.bbLower.length - 1]?.value ?? null,
              bbMiddle: focusChart.bbMiddle[focusChart.bbMiddle.length - 1]?.value ?? null,
              bbUpper: focusChart.bbUpper[focusChart.bbUpper.length - 1]?.value ?? null,
              donchianLower: focusChart.donchianLower[focusChart.donchianLower.length - 1]?.value ?? null,
              donchianUpper: focusChart.donchianUpper[focusChart.donchianUpper.length - 1]?.value ?? null,
              avgVolume: focusChart.avgVolume,
              cachedAt: focusChart.cachedAt,
            },
          }
        : signals,
      { status: 200, headers: cacheHeaders }
    );
  } catch (err) {
    console.error('[api/signals] error:', err);
    return apiErrorJson({
      status: 500,
      code: 'signals_unavailable',
      title: 'Live Signals Temporarily Unavailable',
      detail: 'Unable to compute actionable RSI-30 signals right now. Retry shortly.',
    });
  }
}

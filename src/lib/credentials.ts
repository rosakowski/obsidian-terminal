import type { DataSourceMode } from './types';

export interface ResolvedCredentials {
  alpacaKeyId: string | null;
  alpacaSecretKey: string | null;
  finnhubKey: string | null;
  hasAlpaca: boolean;
  hasFinnhub: boolean;
  isByok: boolean;
  dataMode: DataSourceMode;
}

/**
 * Resolves credentials strictly on the server:
 * 1. If the caller supplied custom `x-byok-*` headers (BYOK mode from user's localStorage),
 *    use those for this request only and disable shared caching (`private, no-store`).
 * 2. Otherwise use encrypted server environment variables (Shared Live mode).
 * 3. If neither Alpaca nor Finnhub keys are configured, seamlessly select Demo mode.
 */
export function resolveCredentials(request: Request): ResolvedCredentials {
  const byokAlpacaId = request.headers.get('x-byok-alpaca-key')?.trim() || '';
  const byokAlpacaSecret = request.headers.get('x-byok-alpaca-secret')?.trim() || '';
  const byokFinnhub = request.headers.get('x-byok-finnhub-key')?.trim() || '';

  const hasByokAlpaca = Boolean(byokAlpacaId && byokAlpacaSecret);
  const hasByokFinnhub = Boolean(byokFinnhub);
  const isByok = hasByokAlpaca || hasByokFinnhub;

  const envAlpacaId = process.env.APCA_API_KEY_ID?.trim() || '';
  const envAlpacaSecret = process.env.APCA_API_SECRET_KEY?.trim() || '';
  const envFinnhub = process.env.FINNHUB_API_KEY?.trim() || '';

  const alpacaKeyId = hasByokAlpaca ? byokAlpacaId : envAlpacaId || null;
  const alpacaSecretKey = hasByokAlpaca ? byokAlpacaSecret : envAlpacaSecret || null;
  const finnhubKey = hasByokFinnhub ? byokFinnhub : envFinnhub || null;

  const hasAlpaca = Boolean(alpacaKeyId && alpacaSecretKey);
  const hasFinnhub = Boolean(finnhubKey);

  let dataMode: DataSourceMode = 'demo';
  if (hasAlpaca) {
    dataMode = isByok ? 'byok' : 'shared_live';
  }

  return {
    alpacaKeyId,
    alpacaSecretKey,
    finnhubKey,
    hasAlpaca,
    hasFinnhub,
    isByok,
    dataMode,
  };
}

export function buildCacheHeaders(
  isByok: boolean,
  sMaxAgeSec: number,
  staleWhileRevalidateSec: number
): Record<string, string> {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
  };
  if (isByok) {
    return {
      'Cache-Control': 'private, no-store, max-age=0',
      ...cors,
    };
  }
  return {
    'Cache-Control': `public, max-age=15, s-maxage=${sMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`,
    'Vercel-CDN-Cache-Control': `public, s-maxage=${sMaxAgeSec}, stale-while-revalidate=${staleWhileRevalidateSec}`,
    ...cors,
  };
}

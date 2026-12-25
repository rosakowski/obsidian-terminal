import { SITE_URL } from './site';

export const UPSTREAM_HOP_HEADER = 'x-obsidian-upstream-hop';

/**
 * Resolves the upstream Obsidian Terminal proxy base URL used automatically
 * by forks or local clones that do not have their own Alpaca / Finnhub API keys yet.
 *
 * - Set `UPSTREAM_OBSIDIAN_URL=none` (or `off`) to disable proxying and force demo mode.
 * - Automatically disabled if this deployment IS the upstream host itself, or if the
 *   incoming request already carries `x-obsidian-upstream-hop: 1` (prevents loops).
 */
export function resolveUpstreamProxyUrl(request?: Request): string | null {
  if (request?.headers.get(UPSTREAM_HOP_HEADER) === '1') {
    return null;
  }

  const configured = process.env.UPSTREAM_OBSIDIAN_URL?.trim();
  if (
    configured &&
    (configured.toLowerCase() === 'none' ||
      configured.toLowerCase() === 'off' ||
      configured.toLowerCase() === 'false')
  ) {
    return null;
  }

  const base = (configured || SITE_URL).replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return null;

  // Never proxy to ourselves
  try {
    const targetHost = new URL(base).host.toLowerCase();
    const selfProdHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').toLowerCase();
    const selfUrlHost = (process.env.VERCEL_URL || '').toLowerCase();
    const reqHost = request ? new URL(request.url).host.toLowerCase() : '';
    if (
      (selfProdHost && selfProdHost === targetHost) ||
      (selfUrlHost && selfUrlHost === targetHost) ||
      (reqHost && reqHost === targetHost)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return base;
}

export async function fetchUpstreamJson<T>(
  pathWithQuery: string,
  options: {
    request?: Request;
    method?: 'GET' | 'POST';
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<T | null> {
  const base = resolveUpstreamProxyUrl(options.request);
  if (!base) return null;

  const url = `${base}${pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`}`;
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      [UPSTREAM_HOP_HEADER]: '1',
    };
    const init: RequestInit = {
      method: options.method ?? 'GET',
      headers,
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
      cache: 'no-store',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    const res = await fetch(url, init);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

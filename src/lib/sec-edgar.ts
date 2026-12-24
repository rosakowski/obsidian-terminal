import { getOrSetCache } from './cache';
import type { SecFilingItem } from './types';

const SEC_USER_AGENT = 'ObsidianTerminal/1.0 (contact: market-scanner@obsidian-terminal.app)';

const IMPORTANT_FORMS = new Set(['8-K', '10-Q', '10-K', '4', 'SC 13G', 'SC 13D']);

async function getTickerToCikMap(): Promise<Record<string, string>> {
  const cached = await getOrSetCache<Record<string, string>>(
    'sec:ticker-cik-map',
    86400,
    ['sec-cik'],
    async () => {
      const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
        headers: {
          'User-Agent': SEC_USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      });
      if (!res.ok) return {};
      const raw = (await res.json()) as Record<
        string,
        { cik_str: number; ticker: string }
      >;
      const map: Record<string, string> = {};
      for (const item of Object.values(raw)) {
        if (item?.ticker && item?.cik_str) {
          map[item.ticker.toUpperCase()] = String(item.cik_str).padStart(10, '0');
        }
      }
      return map;
    }
  );
  return cached.data;
}

/**
 * Keyless $0 official SEC EDGAR filings lookup (8-K material events, 10-Q/10-K, Form 4).
 */
export async function fetchSecRecentFilings(
  symbol: string
): Promise<SecFilingItem[]> {
  try {
    const map = await getTickerToCikMap();
    const cik = map[symbol.toUpperCase()];
    if (!cik) return [];

    const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    const recent = data?.filings?.recent;
    if (!recent?.form || !Array.isArray(recent.form)) return [];

    const cikNum = String(Number(cik));
    const filings: SecFilingItem[] = [];

    for (let i = 0; i < recent.form.length && filings.length < 6; i++) {
      const form = String(recent.form[i] ?? '');
      if (!IMPORTANT_FORMS.has(form)) continue;
      const accession = String(recent.accessionNumber?.[i] ?? '');
      const primaryDoc = String(recent.primaryDocument?.[i] ?? '');
      const filingDate = String(recent.filingDate?.[i] ?? '');
      const desc = String(
        recent.primaryDocDescription?.[i] ||
          recent.items?.[i]?.join?.(', ') ||
          `${form} Filing`
      );
      const cleanAcc = accession.replace(/-/g, '');
      const url =
        cleanAcc && primaryDoc
          ? `https://www.sec.gov/Archives/edgar/data/${cikNum}/${cleanAcc}/${primaryDoc}`
          : `https://www.sec.gov/edgar/browse/?CIK=${cik}`;

      filings.push({
        form,
        filingDate,
        description: desc || form,
        url,
      });
    }

    return filings;
  } catch (err) {
    console.error('[sec-edgar] fetch failed:', err);
    return [];
  }
}

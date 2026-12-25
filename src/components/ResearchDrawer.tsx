'use client';

import { useEffect } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  ExternalLink,
  FileText,
  Newspaper,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { ResearchResponse } from '@/lib/types';

interface ResearchDrawerProps {
  symbol: string | null;
  currentPrice?: number;
  currentRsi?: number;
  research: ResearchResponse | null;
  isLoading: boolean;
  onClose: () => void;
}

function formatMoney(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toLocaleString()}`;
}

function formatMarketCap(millions: number | null | undefined): string {
  if (!millions || !Number.isFinite(millions)) return '—';
  if (millions >= 1_000_000) return `$${(millions / 1_000_000).toFixed(2)}T`;
  if (millions >= 1_000) return `$${(millions / 1_000).toFixed(1)}B`;
  return `$${millions.toFixed(0)}M`;
}

function formatRelativeTime(unixSec: number): string {
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function ResearchDrawer({
  symbol,
  currentPrice,
  currentRsi,
  research,
  isLoading,
  onClose,
}: ResearchDrawerProps) {
  useEffect(() => {
    if (!symbol) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, onClose]);

  if (!symbol) return null;

  const totalBuysSells =
    (research?.insiders.buysCount ?? 0) + (research?.insiders.sellsCount ?? 0);
  const buyPct =
    totalBuysSells > 0
      ? Math.round(((research?.insiders.buysCount ?? 0) / totalBuysSells) * 100)
      : 50;

  const rec = research?.consensus;
  const totalRec = rec
    ? rec.strongBuy + rec.buy + rec.hold + rec.sell + rec.strongSell
    : 0;

  const low52 = research?.metrics.week52Low ?? null;
  const high52 = research?.metrics.week52High ?? null;
  const pos52Pct =
    low52 !== null &&
    high52 !== null &&
    high52 > low52 &&
    currentPrice !== undefined
      ? Math.max(0, Math.min(100, ((currentPrice - low52) / (high52 - low52)) * 100))
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${symbol} Risk and Catalyst Research`}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-l border-[#232b3a] bg-[#07090e] shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#1b212d] bg-[#0b0e15] px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-white">
                {symbol}
              </span>
              {currentPrice !== undefined ? (
                <span className="font-mono text-xs text-[#cfd8e6] tabular-nums">
                  ${currentPrice.toFixed(2)}
                </span>
              ) : null}
              {currentRsi !== undefined ? (
                <span className="rounded border border-[#00d4ff]/40 bg-[#00d4ff]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#00d4ff] tabular-nums">
                  RSI {currentRsi.toFixed(2)}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-[#8894a8]">
              {research?.name ?? 'Loading company profile…'}
              {research?.industry ? ` · ${research.industry}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close research drawer"
            className="rounded border border-[#232b3a] bg-[#0e121b] p-1.5 text-[#8c98ad] transition hover:border-[#3c4a64] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {isLoading && !research ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#1f2937] border-t-[#00d4ff]" />
              <span className="font-mono text-xs text-[#8d99ae]">
                Loading earnings, insider filings &amp; company news…
              </span>
            </div>
          ) : research ? (
            <>
              {/* 1. Earnings Guardrail Banner */}
              <div
                className={`rounded-lg border p-3 ${
                  research.erWithin7d
                    ? 'border-[#ffb300]/60 bg-[#ffb300]/10'
                    : 'border-[#1d2534] bg-[#0c1018]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {research.erWithin7d ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#ffb300]" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-[#00e676]" />
                    )}
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                      {research.erWithin7d
                        ? `Earnings Risk Alert (ER in ${research.earnings?.daysAway}d)`
                        : 'Earnings Catalyst Check'}
                    </span>
                  </div>
                  <Calendar className="h-3.5 w-3.5 text-[#7a869a]" />
                </div>

                {research.earnings ? (
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs">
                    <div>
                      <div className="text-[10px] text-[#7a869a]">NEXT REPORT</div>
                      <div className="font-semibold text-white">
                        {research.earnings.date}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7a869a]">TIMING</div>
                      <div className="font-semibold text-[#d6dfec] uppercase">
                        {research.earnings.hour || 'TBA'} · {research.earnings.daysAway}d away
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7a869a]">EPS EST.</div>
                      <div className="font-semibold text-[#00d4ff] tabular-nums">
                        {research.earnings.epsEstimate !== null &&
                        research.earnings.epsEstimate !== undefined
                          ? `$${research.earnings.epsEstimate.toFixed(2)}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-[#8d99ae]">
                    No earnings release scheduled within the next 90 days.
                  </p>
                )}

                {research.erWithin7d ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-[#ffd54f]">
                    Binary catalyst within 7 days. Technical RSI-30 mean-reversion entries carry elevated gap risk prior to earnings.
                  </p>
                ) : null}
              </div>

              {/* 2. Key Metrics & 52-Week Range */}
              <div className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9aa7bd]">
                  <Building2 className="h-3.5 w-3.5 text-[#00d4ff]" />
                  <span>Fundamental &amp; Range Context</span>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4">
                  <div className="rounded border border-[#161c27] bg-[#07090e] p-2">
                    <div className="text-[10px] text-[#6d798f]">MKT CAP</div>
                    <div className="mt-0.5 font-semibold text-white">
                      {formatMarketCap(research.metrics.marketCapMillion)}
                    </div>
                  </div>
                  <div className="rounded border border-[#161c27] bg-[#07090e] p-2">
                    <div className="text-[10px] text-[#6d798f]">P/E (TTM)</div>
                    <div className="mt-0.5 font-semibold text-white tabular-nums">
                      {research.metrics.peRatio
                        ? `${research.metrics.peRatio.toFixed(1)}x`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded border border-[#161c27] bg-[#07090e] p-2">
                    <div className="text-[10px] text-[#6d798f]">BETA</div>
                    <div className="mt-0.5 font-semibold text-white tabular-nums">
                      {research.metrics.beta
                        ? research.metrics.beta.toFixed(2)
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded border border-[#161c27] bg-[#07090e] p-2">
                    <div className="text-[10px] text-[#6d798f]">10D VOL</div>
                    <div className="mt-0.5 font-semibold text-white tabular-nums">
                      {research.metrics.avgVolume10dMillion
                        ? `${research.metrics.avgVolume10dMillion.toFixed(1)}M`
                        : '—'}
                    </div>
                  </div>
                </div>

                {low52 !== null && high52 !== null ? (
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[#7c889e] tabular-nums">
                      <span>52W Low ${low52.toFixed(2)}</span>
                      <span>52W Range</span>
                      <span>52W High ${high52.toFixed(2)}</span>
                    </div>
                    <div className="relative h-1.5 w-full rounded-full bg-[#1a2232]">
                      {pos52Pct !== null ? (
                        <div
                          style={{ left: `${pos52Pct}%` }}
                          className="absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#00d4ff] shadow-[0_0_8px_#00d4ff]"
                        />
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {rec && totalRec > 0 ? (
                  <div className="mt-3 border-t border-[#161c27] pt-2.5">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-[#7c889e]">
                      <span>WALL ST CONSENSUS ({totalRec} ANALYSTS)</span>
                      <span>
                        Buy {Math.round(((rec.strongBuy + rec.buy) / totalRec) * 100)}% · Hold{' '}
                        {Math.round((rec.hold / totalRec) * 100)}% · Sell{' '}
                        {Math.round(((rec.sell + rec.strongSell) / totalRec) * 100)}%
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#151b27]">
                      <div
                        style={{ width: `${((rec.strongBuy + rec.buy) / totalRec) * 100}%` }}
                        className="bg-[#00e676]"
                      />
                      <div
                        style={{ width: `${(rec.hold / totalRec) * 100}%` }}
                        className="bg-[#ffb300]"
                      />
                      <div
                        style={{ width: `${((rec.sell + rec.strongSell) / totalRec) * 100}%` }}
                        className="bg-[#ff3b5c]"
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {/* 3. SEC Form 4 Insider Transactions */}
              <div className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9aa7bd]">
                    {research.insiders.netShares >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 text-[#00e676]" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 text-[#ff3b5c]" />
                    )}
                    <span>SEC Form 4 Insider Activity</span>
                  </div>
                  <span className="font-mono text-[10px] text-[#7c889e]">
                    Trailing 6 Mo · Open-Market P &amp; S
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono text-xs">
                  <div className="rounded border border-[#00e676]/25 bg-[#00e676]/[0.06] p-2">
                    <div className="text-[10px] text-[#7ed6a7]">
                      INSIDER BUYS ({research.insiders.buysCount})
                    </div>
                    <div className="mt-0.5 font-bold text-[#00e676] tabular-nums">
                      {formatMoney(research.insiders.buyValue)}
                    </div>
                  </div>
                  <div className="rounded border border-[#ff3b5c]/25 bg-[#ff3b5c]/[0.06] p-2">
                    <div className="text-[10px] text-[#f48b9c]">
                      INSIDER SELLS ({research.insiders.sellsCount})
                    </div>
                    <div className="mt-0.5 font-bold text-[#ff5c77] tabular-nums">
                      {formatMoney(research.insiders.sellValue)}
                    </div>
                  </div>
                </div>

                {totalBuysSells > 0 ? (
                  <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[#1a2232]">
                    <div style={{ width: `${buyPct}%` }} className="bg-[#00e676]" />
                    <div style={{ width: `${100 - buyPct}%` }} className="bg-[#ff3b5c]" />
                  </div>
                ) : null}

                {research.insiders.transactions.length === 0 ? (
                  <p className="mt-2.5 text-xs text-[#6d798f]">
                    No recent SEC Form 4 non-derivative transactions returned.
                  </p>
                ) : (
                  <div className="mt-2.5 max-h-52 overflow-y-auto">
                    <table className="w-full border-collapse font-mono text-[11px]">
                      <thead className="sticky top-0 bg-[#0b0e15] text-[10px] text-[#6d798f]">
                        <tr className="border-b border-[#1b2230]">
                          <th className="py-1 text-left">Insider</th>
                          <th className="py-1 text-center">Action</th>
                          <th className="py-1 text-right">Shares</th>
                          <th className="py-1 text-right">Price</th>
                          <th className="py-1 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#141923]">
                        {research.insiders.transactions.slice(0, 15).map((t, idx) => {
                          const actionLabel =
                            t.type === 'buy'
                              ? 'BUY'
                              : t.type === 'sell'
                                ? 'SELL'
                                : t.transactionCode === 'A'
                                  ? 'GRANT'
                                  : t.transactionCode === 'M'
                                    ? 'OPT'
                                    : t.transactionCode;
                          return (
                            <tr key={`${t.name}-${t.transactionDate}-${idx}`}>
                              <td className="max-w-[140px] truncate py-1.5 pr-2 font-sans text-[#d5deeb]">
                                {t.name}
                              </td>
                              <td className="py-1.5 text-center">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    t.type === 'buy'
                                      ? 'bg-[#00e676]/15 text-[#00e676]'
                                      : t.type === 'sell'
                                        ? 'bg-[#ff3b5c]/15 text-[#ff5c77]'
                                        : 'bg-[#1f2736] text-[#9aa7bd]'
                                  }`}
                                >
                                  {actionLabel}
                                </span>
                              </td>
                            <td
                              className={`py-1.5 text-right tabular-nums ${
                                t.change > 0
                                  ? 'text-[#00e676]'
                                  : t.change < 0
                                    ? 'text-[#ff5c77]'
                                    : 'text-[#8c97aa]'
                              }`}
                            >
                              {t.change > 0 ? '+' : ''}
                              {t.change.toLocaleString()}
                            </td>
                            <td className="py-1.5 text-right text-[#b6c2d4] tabular-nums">
                              {t.transactionPrice > 0
                                ? `$${t.transactionPrice.toFixed(2)}`
                                : '—'}
                            </td>
                              <td className="py-1.5 text-right text-[#768399] tabular-nums">
                                {t.transactionDate.slice(5)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 4. Latest Company News */}
              <div className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3">
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9aa7bd]">
                  <Newspaper className="h-3.5 w-3.5 text-[#00d4ff]" />
                  <span>Latest Company Headlines</span>
                </div>
                {research.news.length === 0 ? (
                  <p className="text-xs text-[#6d798f]">
                    No recent company news headlines found in the trailing 14 days.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {research.news.slice(0, 8).map((item) => (
                      <li
                        key={item.id}
                        className="border-b border-[#141923] pb-2 last:border-b-0 last:pb-0"
                      >
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-start justify-between gap-2 text-xs leading-snug text-[#dfe7f2] transition hover:text-[#00d4ff]"
                        >
                          <span>{item.headline}</span>
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-40 group-hover:opacity-100" />
                        </a>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-[#6d798f]">
                          <span>{item.source}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(item.datetime)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 5. Official SEC EDGAR Filings (Keyless $0 Bonus) */}
              {research.secFilings.length > 0 ? (
                <div className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9aa7bd]">
                    <FileText className="h-3.5 w-3.5 text-[#00d4ff]" />
                    <span>SEC EDGAR Official Filings</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {research.secFilings.map((f, i) => (
                      <a
                        key={`${f.form}-${f.filingDate}-${i}`}
                        href={f.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded border border-[#222a38] bg-[#07090e] px-2 py-1 font-mono text-[11px] text-[#cdd7e5] transition hover:border-[#00d4ff]/50 hover:text-[#00d4ff]"
                      >
                        <span className="font-bold text-[#00d4ff]">{f.form}</span>
                        <span className="text-[#78859b]">{f.filingDate}</span>
                        <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

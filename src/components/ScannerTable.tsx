'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileSearch,
} from 'lucide-react';
import type { ScanRow } from '@/lib/types';

type SortKey =
  | 'distanceTo30'
  | 'symbol'
  | 'price'
  | 'changePct'
  | 'rsi'
  | 'insiders'
  | 'avgVolume';

interface ScannerTableProps {
  rows: ScanRow[];
  totalNear30: number;
  totalEarningsFlagged: number;
  hiddenByPriceCount: number;
  touchMin: number;
  touchMax: number;
  selectedSymbol: string;
  isLoading: boolean;
  onSelectSymbol: (symbol: string) => void;
  onOpenResearch: (symbol: string) => void;
  onShowClosest30?: () => void;
  onShowAllPrices?: () => void;
}

function formatVolume(vol: number): string {
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(1)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(1)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(0)}K`;
  return String(vol);
}

function formatCompactDollars(val: number): string {
  const abs = Math.abs(val);
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return `${sign}$${abs}`;
}

function insiderSortScore(row: ScanRow): number {
  const s = row.insiderSummary;
  if (!s) return -1e18; // still loading -> always at bottom
  if (s.status === 'etf') return -1e17; // ETFs below equities with filings
  // Prioritize net dollar flow; tie-break by (buysCount - sellsCount)
  if (s.netValue !== 0) return s.netValue;
  return (s.buysCount - s.sellsCount) * 1000;
}

function RsiSparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 52;
  const h = 18;
  const minVal = 15;
  const maxVal = 75;
  const clamp = (v: number) => Math.max(minVal, Math.min(maxVal, v));
  const yOf = (v: number) => h - ((clamp(v) - minVal) / (maxVal - minVal)) * h;
  const y30 = yOf(30);

  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      return `${x.toFixed(1)},${yOf(v).toFixed(1)}`;
    })
    .join(' ');

  const last = values[values.length - 1];
  const stroke =
    last <= 32 && last >= 28
      ? '#00d4ff'
      : last < 28
        ? '#ff3b5c'
        : '#8ca0ba';

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="hidden shrink-0 sm:block"
      aria-hidden="true"
    >
      <line
        x1={0}
        y1={y30}
        x2={w}
        y2={y30}
        stroke="#00d4ff"
        strokeOpacity={0.35}
        strokeWidth={0.8}
        strokeDasharray="2,2"
      />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={1.3}
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts}
      />
    </svg>
  );
}

function SignalBadge({
  row,
  touchMin,
  touchMax,
}: {
  row: ScanRow;
  touchMin: number;
  touchMax: number;
}) {
  if (row.signal === 'crossed_above') {
    return (
      <span className="inline-flex whitespace-nowrap items-center rounded border border-[#00e676]/40 bg-[#00e676]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#00e676]">
        CROSS ↑30
      </span>
    );
  }
  if (row.signal === 'crossed_below') {
    return (
      <span className="inline-flex whitespace-nowrap items-center rounded border border-[#ff3b5c]/45 bg-[#ff3b5c]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#ff5c77]">
        CROSS ↓30
      </span>
    );
  }
  if (row.rsi >= touchMin && row.rsi <= touchMax) {
    return (
      <span className="inline-flex whitespace-nowrap items-center rounded border border-[#00d4ff]/45 bg-[#00d4ff]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#00d4ff]">
        TOUCH 30
      </span>
    );
  }
  if (row.isOnDeck) {
    return (
      <span className="inline-flex whitespace-nowrap items-center rounded border border-[#2a3448] bg-[#121722] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#9aa7bd]">
        NEAR 30
      </span>
    );
  }
  return (
    <span className="font-mono text-[10px] text-[#5c677a]">—</span>
  );
}

export function ScannerTable({
  rows,
  totalNear30,
  totalEarningsFlagged,
  hiddenByPriceCount,
  touchMin,
  touchMax,
  selectedSymbol,
  isLoading,
  onSelectSymbol,
  onOpenResearch,
  onShowClosest30,
  onShowAllPrices,
}: ScannerTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('distanceTo30');
  const [sortAsc, setSortAsc] = useState(true);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      // Default Insiders sort to DESC (highest net insider buying at top!)
      setSortAsc(key === 'symbol' || key === 'distanceTo30' || key === 'rsi');
    }
  };

  const sortedRows = useMemo(() => {
    const dir = sortAsc ? 1 : -1;
    return rows.toSorted((a, b) => {
      switch (sortKey) {
        case 'symbol':
          return a.symbol.localeCompare(b.symbol) * dir;
        case 'price':
          return (a.price - b.price) * dir;
        case 'changePct':
          return (a.changePct - b.changePct) * dir;
        case 'rsi':
          return (a.rsi - b.rsi) * dir;
        case 'insiders': {
          // Keep ETFs and still-loading rows cleanly at bottom regardless of sort direction
          const aLoaded = a.insiderSummary?.status === 'ready';
          const bLoaded = b.insiderSummary?.status === 'ready';
          if (aLoaded !== bLoaded) return aLoaded ? -1 : 1;
          return (insiderSortScore(a) - insiderSortScore(b)) * dir;
        }
        case 'avgVolume':
          return (a.avgVolume - b.avgVolume) * dir;
        case 'distanceTo30':
        default: {
          // Pin exact RSI-30 touches/crosses at the very top, then rank closest to 30 / lowest RSI
          const rankOf = (r: ScanRow) =>
            r.signal === 'touching' ||
            r.signal === 'crossed_below' ||
            r.signal === 'crossed_above'
              ? 0
              : 1;
          const rDiff = rankOf(a) - rankOf(b);
          if (rDiff !== 0) return rDiff;
          return (Math.abs(a.distanceTo30) - Math.abs(b.distanceTo30)) * dir;
        }
      }
    });
  }, [rows, sortKey, sortAsc]);

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) {
      return <ArrowUpDown className="h-3 w-3 opacity-35" />;
    }
    return sortAsc ? (
      <ArrowUp className="h-3 w-3 text-[#00d4ff]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#00d4ff]" />
    );
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col overflow-hidden rounded-lg border border-[#1b212d] bg-[#080a0f]">
      {/* Table Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1b212d] bg-[#0b0e15] px-3 py-2">
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="font-semibold tracking-wider text-white uppercase">
            Scanner Results
          </span>
          <span className="text-[#6d798f]">|</span>
          <span className="text-[#8e9ab0]">
            Showing <strong className="text-[#00d4ff] tabular-nums">{rows.length}</strong>
          </span>
          <span className="hidden text-[#8e9ab0] sm:inline">
            Near 30 (22–38):{' '}
            <strong className="text-[#d6dfec] tabular-nums">{totalNear30}</strong>
          </span>
          {totalEarningsFlagged > 0 ? (
            <span className="inline-flex items-center gap-1 text-[#ffb300]">
              <AlertTriangle className="h-3 w-3" />
              <span className="tabular-nums">{totalEarningsFlagged} ER&lt;7d</span>
            </span>
          ) : null}
          {hiddenByPriceCount > 0 && onShowAllPrices ? (
            <button
              type="button"
              onClick={onShowAllPrices}
              className="rounded border border-[#2a3448] bg-[#111622] px-1.5 py-0.5 text-[10px] text-[#00d4ff] transition hover:border-[#00d4ff]/50"
            >
              +{hiddenByPriceCount} outside price range · Show All
            </button>
          ) : null}
        </div>
        <span className="font-mono text-[10px] text-[#5e6a7e]">
          Click any stock for 30D 2H chart
        </span>
      </div>

      {/* Scrollable Table */}
      <div className="flex-1 overflow-auto">
        {isLoading && rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#1e293b] border-t-[#00d4ff]" />
            <div className="font-mono text-xs text-[#9aa7bd]">
              Scanning liquid US equities for 30D 2H RSI(14) setups…
            </div>
          </div>
        ) : sortedRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <p className="font-mono text-sm text-[#b3bece]">
              No stocks currently in this narrow RSI band
            </p>
            <p className="max-w-sm text-xs text-[#6d798f]">
              Switch to <strong className="text-[#00d4ff]">Closest to 30</strong> to view the most oversold equities right now.
            </p>
            {onShowClosest30 ? (
              <button
                type="button"
                onClick={onShowClosest30}
                className="mt-1 rounded border border-[#00d4ff]/50 bg-[#00d4ff]/12 px-3 py-1.5 font-mono text-xs font-semibold text-[#00d4ff] transition hover:bg-[#00d4ff]/20"
              >
                Show Closest to 30
              </button>
            ) : null}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 border-b border-[#1b212d] bg-[#0b0e15] font-mono text-[10px] uppercase tracking-wider text-[#78859b]">
              <tr>
                <th className="px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('symbol')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Ticker <SortIcon col="symbol" />
                  </button>
                </th>
                <th className="px-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Price <SortIcon col="price" />
                  </button>
                </th>
                <th className="px-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('changePct')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Chg % <SortIcon col="changePct" />
                  </button>
                </th>
                <th className="px-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('rsi')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    RSI(14) <SortIcon col="rsi" />
                  </button>
                </th>
                <th className="px-2 py-2">
                  <button
                    type="button"
                    onClick={() => toggleSort('distanceTo30')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Signal <SortIcon col="distanceTo30" />
                  </button>
                </th>
                <th className="px-2 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('insiders')}
                    title="Sort by 6-month open-market SEC Form 4 insider buys vs sells"
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Insiders <SortIcon col="insiders" />
                  </button>
                </th>
                <th className="hidden px-2 py-2 text-right xl:table-cell">
                  <button
                    type="button"
                    onClick={() => toggleSort('avgVolume')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Avg Vol <SortIcon col="avgVolume" />
                  </button>
                </th>
                <th className="px-2 py-2 text-right">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141923] font-mono text-xs">
              {sortedRows.map((row) => {
                const isSelected = row.symbol === selectedSymbol;
                const chgColor =
                  row.changePct > 0
                    ? 'text-[#00e676]'
                    : row.changePct < 0
                      ? 'text-[#ff3b5c]'
                      : 'text-[#8e9ab0]';

                const rsiTextColor =
                  row.rsi <= 30.5 && row.rsi >= 27.5
                    ? 'text-[#00d4ff]'
                    : row.rsi < 27.5
                      ? 'text-[#ff5c77]'
                      : 'text-[#dce4f0]';

                return (
                  <tr
                    key={row.symbol}
                    onClick={() => onSelectSymbol(row.symbol)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#00d4ff]/[0.09] shadow-[inset_3px_0_0_#00d4ff]'
                        : 'hover:bg-[#111622]'
                    }`}
                  >
                    {/* Symbol & Name */}
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold tracking-wide text-white">
                          {row.symbol}
                        </span>
                        {row.liveStitched ? (
                          <span
                            title="Forming 2H candle live-stitched via IEX/Finnhub"
                            className="h-1.5 w-1.5 rounded-full bg-[#00e676]"
                          />
                        ) : null}
                      </div>
                      <div className="max-w-[125px] truncate font-sans text-[10px] text-[#6d798f]">
                        {row.name}
                      </div>
                    </td>

                    {/* Price */}
                    <td className="px-2 py-2 text-right font-medium text-[#edf2f7] tabular-nums">
                      ${row.price.toFixed(2)}
                    </td>

                    {/* % Chg */}
                    <td className={`px-2 py-2 text-right tabular-nums ${chgColor}`}>
                      {row.changePct > 0 ? '+' : ''}
                      {row.changePct.toFixed(2)}%
                    </td>

                    {/* RSI(14) + Sparkline */}
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <RsiSparkline values={row.sparkline} />
                        <div className="text-right">
                          <div className={`font-bold tabular-nums ${rsiTextColor}`}>
                            {row.rsi.toFixed(2)}
                          </div>
                          <div className="text-[10px] text-[#606c80] tabular-nums">
                            {row.rsiDelta >= 0 ? '+' : ''}
                            {row.rsiDelta.toFixed(1)}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Signal */}
                    <td className="px-2 py-2">
                      <SignalBadge
                        row={row}
                        touchMin={touchMin}
                        touchMax={touchMax}
                      />
                    </td>

                    {/* Insiders (6m Buy vs Sell) */}
                    <td className="px-2 py-2 text-right">
                      {!row.insiderSummary ? (
                        <span
                          title="Loading 6-month Form 4 insider activity…"
                          className="inline-block h-2 w-8 animate-pulse rounded bg-[#1b2230]"
                        />
                      ) : row.insiderSummary.status === 'etf' ? (
                        <span className="font-mono text-[10px] text-[#4e596c]">
                          ETF
                        </span>
                      ) : row.insiderSummary.buysCount === 0 &&
                        row.insiderSummary.sellsCount === 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenResearch(row.symbol);
                          }}
                          title="No open-market Form 4 buys or sells in trailing 6 months"
                          className="font-mono text-[10px] text-[#556175] hover:text-[#9aa7bd]"
                        >
                          0B / 0S
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenResearch(row.symbol);
                          }}
                          title={`6-Month Open-Market Form 4: ${row.insiderSummary.buysCount} Buys (${formatCompactDollars(row.insiderSummary.buyValue)}) vs ${row.insiderSummary.sellsCount} Sells (${formatCompactDollars(-row.insiderSummary.sellValue)})`}
                          className="inline-flex flex-col items-end text-right transition hover:opacity-85"
                        >
                          <span className="whitespace-nowrap font-mono text-[11px] font-semibold tabular-nums">
                            <span
                              className={
                                row.insiderSummary.buysCount > 0
                                  ? 'text-[#00e676]'
                                  : 'text-[#606c80]'
                              }
                            >
                              {row.insiderSummary.buysCount}B
                            </span>
                            <span className="mx-0.5 text-[#475366]">/</span>
                            <span
                              className={
                                row.insiderSummary.sellsCount > 0
                                  ? 'text-[#ff5c77]'
                                  : 'text-[#606c80]'
                              }
                            >
                              {row.insiderSummary.sellsCount}S
                            </span>
                          </span>
                          {row.insiderSummary.netValue !== 0 ? (
                            <span
                              className={`whitespace-nowrap font-mono text-[9px] tabular-nums ${
                                row.insiderSummary.netValue > 0
                                  ? 'text-[#00e676]/85'
                                  : 'text-[#ff5c77]/85'
                              }`}
                            >
                              {formatCompactDollars(row.insiderSummary.netValue)}
                            </span>
                          ) : null}
                        </button>
                      )}
                    </td>

                    {/* Avg Vol */}
                    <td className="hidden px-2 py-2 text-right text-[#9aa7bd] tabular-nums xl:table-cell">
                      {formatVolume(row.avgVolume)}
                    </td>

                    {/* Risk & Research Trigger */}
                    <td className="px-2 py-2 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {row.erWithin7d ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenResearch(row.symbol);
                            }}
                            title={`Earnings Warning: Reports ${row.earnings?.date} (in ${row.earnings?.daysAway}d). Click for catalysts.`}
                            className="inline-flex items-center gap-1 rounded border border-[#ffb300]/55 bg-[#ffb300]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#ffb300] transition hover:bg-[#ffb300]/25"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            <span>ER&lt;7d</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenResearch(row.symbol);
                          }}
                          title={`Open Risk, Earnings, SEC Form 4 Insiders & News for ${row.symbol}`}
                          className="inline-flex items-center justify-center rounded border border-[#222a38] bg-[#0e121b] p-1 text-[#8c98ad] transition hover:border-[#00d4ff]/50 hover:text-[#00d4ff]"
                          aria-label={`Research ${row.symbol}`}
                        >
                          <FileSearch className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

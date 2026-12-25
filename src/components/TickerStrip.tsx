'use client';

import { useState } from 'react';
import { Check, Copy, Download, List } from 'lucide-react';
import type { ScanRow } from '@/lib/types';

interface TickerStripProps {
  matchingRows: ScanRow[];
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onNotify: (msg: string) => void;
}

export function TickerStrip({
  matchingRows,
  selectedSymbol,
  onSelectSymbol,
  onNotify,
}: TickerStripProps) {
  const [copiedMode, setCopiedMode] = useState<'comma' | 'newline' | null>(null);

  const symbols = matchingRows.map((r) => r.symbol);

  const handleCopy = async (mode: 'comma' | 'newline') => {
    if (symbols.length === 0) {
      onNotify('No tickers shown to copy.');
      return;
    }
    const text = mode === 'comma' ? symbols.join(', ') : symbols.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      onNotify(
        mode === 'comma'
          ? `Copied ${symbols.length} ticker${symbols.length === 1 ? '' : 's'} (comma-separated)`
          : `Copied ${symbols.length} ticker${symbols.length === 1 ? '' : 's'} (one per line for brokerage watchlists)`
      );
      setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      onNotify('Clipboard access blocked by browser.');
    }
  };

  const handleExportCsv = () => {
    if (matchingRows.length === 0) {
      onNotify('No tickers shown to export.');
      return;
    }
    const headers = [
      'Symbol',
      'Name',
      'Sector',
      'Price',
      'ChangePct',
      'WilderRSI14',
      'PrevRSI14',
      'Signal',
      'AvgDailyVolume',
      'EarningsDate',
      'EarningsWithin7d',
    ];
    const lines = [
      headers.join(','),
      ...matchingRows.map((r) =>
        [
          r.symbol,
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.sector}"`,
          r.price.toFixed(2),
          r.changePct.toFixed(2),
          r.rsi.toFixed(2),
          r.prevRsi.toFixed(2),
          r.signal,
          r.avgVolume,
          r.earnings?.date ?? '',
          r.erWithin7d ? 'YES' : 'NO',
        ].join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `obsidian-rsi30-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${matchingRows.length} tickers as CSV.`);
  };

  return (
    <section
      aria-label="Matching ticker symbols"
      className="border-b border-[#1b212d] bg-[#080a0f]"
    >
      <div className="mx-auto flex max-w-[1920px] flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1.5 rounded border border-[#1f2937] bg-[#0d111a] px-2 py-1 font-mono text-[11px]">
            <span className="font-semibold text-[#00d4ff] tabular-nums">
              {symbols.length}
            </span>
            <span className="uppercase tracking-wider text-[#8a95a8]">
              Targets
            </span>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
            {matchingRows.length === 0 ? (
              <span className="font-mono text-xs text-[#647084]">
                No tickers in this narrow band — switch to Closest to 30.
              </span>
            ) : (
              matchingRows.slice(0, 40).map((row) => {
                const active = row.symbol === selectedSymbol;
                const rsiColor =
                  row.signal === 'crossed_above'
                    ? 'text-[#00e676]'
                    : row.signal === 'crossed_below'
                      ? 'text-[#ff3b5c]'
                      : 'text-[#00d4ff]';

                return (
                  <button
                    key={row.symbol}
                    type="button"
                    onClick={() => onSelectSymbol(row.symbol)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2 py-1 font-mono text-[11px] transition ${
                      active
                        ? 'border-[#00d4ff] bg-[#00d4ff]/15 text-white shadow-[0_0_10px_rgba(0,212,255,0.2)]'
                        : 'border-[#202736] bg-[#0d1018] text-[#dbe3ee] hover:border-[#334155] hover:bg-[#131824]'
                    }`}
                  >
                    <span className="font-semibold">{row.symbol}</span>
                    <span className={`text-[10px] tabular-nums ${rsiColor}`}>
                      {row.rsi.toFixed(1)}
                    </span>
                    {row.erWithin7d ? (
                      <span
                        title={`Earnings in ${row.earnings?.daysAway}d`}
                        className="h-1.5 w-1.5 rounded-full bg-[#ffb300]"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
            {matchingRows.length > 40 ? (
              <span className="shrink-0 font-mono text-[11px] text-[#7c8799]">
                +{matchingRows.length - 40} more
              </span>
            ) : null}
          </div>
        </div>

        {/* Plain-English One-Click Copy & Download Actions */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleCopy('comma')}
            title="Copy matching symbols separated by commas (e.g. TLT, LEN, TGT)"
            className="inline-flex items-center gap-1.5 rounded border border-[#00d4ff]/40 bg-[#00d4ff]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00d4ff] transition hover:bg-[#00d4ff]/20"
          >
            {copiedMode === 'comma' ? (
              <Check className="h-3.5 w-3.5 text-[#00e676]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>Copy Tickers</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('newline')}
            title="Copy one symbol per line — ready to paste into TradingView, thinkorswim, or Excel watchlists"
            className="inline-flex items-center gap-1.5 rounded border border-[#263042] bg-[#0f131c] px-2.5 py-1 font-mono text-[11px] font-medium text-[#d6dfec] transition hover:border-[#3b4a66] hover:text-white"
          >
            {copiedMode === 'newline' ? (
              <Check className="h-3.5 w-3.5 text-[#00e676]" />
            ) : (
              <List className="h-3.5 w-3.5 text-[#9ca7ba]" />
            )}
            <span>Copy Column</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            title="Download full table with prices, RSI(14), volume, and earnings dates as CSV"
            className="inline-flex items-center gap-1.5 rounded border border-[#263042] bg-[#0f131c] px-2.5 py-1 font-mono text-[11px] font-medium text-[#d6dfec] transition hover:border-[#3b4a66] hover:text-white"
          >
            <Download className="h-3.5 w-3.5 text-[#9ca7ba]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    </section>
  );
}

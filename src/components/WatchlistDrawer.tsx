'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Plus, Search, Sparkles, X } from 'lucide-react';
import { WATCHLIST_PRESETS, type WatchlistPreset } from '@/lib/presets';
import { DEFAULT_UNIVERSE, parseCustomTickers } from '@/lib/universe';

interface WatchlistDrawerProps {
  open: boolean;
  activePresetId: string;
  customSymbols: string[];
  onClose: () => void;
  onSelectPreset: (preset: WatchlistPreset) => void;
  onApplyCustomSymbols: (symbols: string[]) => void;
}

const POPULAR_PICKS = [
  'AAPL', 'NVDA', 'AMD', 'TSLA', 'META', 'AMZN', 'MSFT', 'PLTR',
  'NKE', 'SBUX', 'DIS', 'PYPL', 'TGT', 'LEN', 'TLT', 'SPY', 'QQQ', 'COIN',
];

export function WatchlistDrawer({
  open,
  activePresetId,
  customSymbols,
  onClose,
  onSelectPreset,
  onApplyCustomSymbols,
}: WatchlistDrawerProps) {
  const [draftSymbols, setDraftSymbols] = useState<string[]>(customSymbols);
  const [inputVal, setInputVal] = useState('');

  useEffect(() => {
    if (open) {
      setDraftSymbols(customSymbols);
      setInputVal('');
    }
  }, [open, customSymbols]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const suggestions = useMemo(() => {
    const q = inputVal.trim().toUpperCase();
    if (!q) return [];
    return DEFAULT_UNIVERSE.filter(
      (item) =>
        (item.symbol.startsWith(q) || item.name.toUpperCase().includes(q)) &&
        !draftSymbols.includes(item.symbol)
    ).slice(0, 6);
  }, [inputVal, draftSymbols]);

  if (!open) return null;

  const addSymbolsFromInput = (raw: string) => {
    const parsed = parseCustomTickers(raw, 30);
    if (parsed.length === 0) return;
    setDraftSymbols((prev) => {
      const next = [...prev];
      for (const s of parsed) {
        if (!next.includes(s) && next.length < 30) next.push(s);
      }
      return next;
    });
    setInputVal('');
  };

  const toggleChip = (sym: string) => {
    setDraftSymbols((prev) =>
      prev.includes(sym)
        ? prev.filter((s) => s !== sym)
        : prev.length < 30
          ? [...prev, sym]
          : prev
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choose Watchlist or Tickers"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-[#232b3a] bg-[#07090e] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1b212d] bg-[#0b0e15] px-4 py-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#00d4ff]" />
            <span className="font-mono text-sm font-bold tracking-wider text-white uppercase">
              Choose Watchlist
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close watchlist picker"
            className="rounded border border-[#232b3a] bg-[#0e121b] p-1.5 text-[#8c98ad] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* 1. One-Click Preselected Watchlists */}
          <section>
            <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9aa7bd]">
              <Sparkles className="h-3.5 w-3.5 text-[#00d4ff]" />
              <span>One-Click Preset Watchlists</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {WATCHLIST_PRESETS.map((preset) => {
                const isActive =
                  activePresetId === preset.id && customSymbols.length === 0;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(preset);
                      onClose();
                    }}
                    className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                      isActive
                        ? 'border-[#00d4ff] bg-[#00d4ff]/10 shadow-[0_0_12px_rgba(0,212,255,0.12)]'
                        : 'border-[#1d2433] bg-[#0b0e15] hover:border-[#34425c] hover:bg-[#101521]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-white">
                        {preset.name}
                      </span>
                      {isActive ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#00d4ff]" />
                      ) : (
                        <span className="font-mono text-[10px] text-[#6d798f]">
                          {preset.symbols.length === 0
                            ? '534'
                            : `${preset.symbols.length}`}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#7e8ba1]">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Interactive Custom Ticker Builder */}
          <section className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                Build Your Own List
              </span>
              <span className="font-mono text-[10px] text-[#7c889e]">
                {draftSymbols.length}/30 selected
              </span>
            </div>

            <p className="mt-1 text-xs text-[#8894a8]">
              Search by ticker or company name, tap popular stocks below, or paste a list of symbols.
            </p>

            {/* Search / Add Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSymbolsFromInput(inputVal);
              }}
              className="relative mt-2.5"
            >
              <div className="flex items-center gap-1.5 rounded border border-[#242d3e] bg-[#05070b] px-2.5 py-1.5 focus-within:border-[#00d4ff]/60">
                <Search className="h-3.5 w-3.5 text-[#677489]" />
                <input
                  type="text"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  placeholder="Type a ticker or company (e.g. AMD, Apple) and press Enter…"
                  className="flex-1 bg-transparent font-mono text-xs text-white placeholder-[#4f5b70] outline-none"
                />
                <button
                  type="submit"
                  disabled={!inputVal.trim()}
                  className="inline-flex items-center gap-1 rounded bg-[#00d4ff]/15 px-2 py-1 font-mono text-[10px] font-semibold text-[#00d4ff] transition hover:bg-[#00d4ff]/25 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              </div>

              {/* Autocomplete Suggestions */}
              {suggestions.length > 0 ? (
                <div className="mt-1.5 divide-y divide-[#161d2a] overflow-hidden rounded border border-[#263042] bg-[#080b12]">
                  {suggestions.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => {
                        toggleChip(item.symbol);
                        setInputVal('');
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition hover:bg-[#121826]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#00d4ff]">
                          {item.symbol}
                        </span>
                        <span className="truncate text-[#cbd5e1]">{item.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[#6d798f]">
                        {item.sector}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </form>

            {/* Quick-Tap Popular Tickers */}
            <div className="mt-3">
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#6d798f]">
                Quick Add Popular Tickers
              </div>
              <div className="flex flex-wrap gap-1.5">
                {POPULAR_PICKS.map((sym) => {
                  const selected = draftSymbols.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleChip(sym)}
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition ${
                        selected
                          ? 'border-[#00d4ff] bg-[#00d4ff]/15 text-[#00d4ff]'
                          : 'border-[#222a38] bg-[#07090e] text-[#a5b1c5] hover:border-[#3b4a66] hover:text-white'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Custom Chips */}
            {draftSymbols.length > 0 ? (
              <div className="mt-3 rounded border border-[#1a2232] bg-[#06080c] p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#8c97aa]">
                    Your Selected Tickers
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftSymbols([])}
                    className="font-mono text-[10px] text-[#7c889e] hover:text-[#ff5c77]"
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftSymbols.map((sym) => (
                    <span
                      key={sym}
                      className="inline-flex items-center gap-1 rounded border border-[#00d4ff]/40 bg-[#00d4ff]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-white"
                    >
                      {sym}
                      <button
                        type="button"
                        onClick={() => toggleChip(sym)}
                        aria-label={`Remove ${sym}`}
                        className="text-[#8ea1b8] hover:text-[#ff5c77]"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="mt-3.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectPreset(WATCHLIST_PRESETS[0]);
                  onClose();
                }}
                className="rounded border border-[#263042] bg-[#0f131c] px-2.5 py-1.5 font-mono text-[11px] text-[#9aa7bd] hover:text-white"
              >
                Use All US (~534)
              </button>
              <button
                type="button"
                disabled={draftSymbols.length === 0}
                onClick={() => {
                  onApplyCustomSymbols(draftSymbols);
                  onClose();
                }}
                className="rounded border border-[#00d4ff]/55 bg-[#00d4ff]/15 px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#00d4ff] transition hover:bg-[#00d4ff]/25 disabled:opacity-40"
              >
                Scan {draftSymbols.length || ''} Selected Ticker{draftSymbols.length === 1 ? '' : 's'}
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

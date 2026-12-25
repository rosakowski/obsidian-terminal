'use client';

import { AlertTriangle, Search } from 'lucide-react';
import { WATCHLIST_PRESETS, type WatchlistPreset } from '@/lib/presets';
import type { RsiFilterMode, SessionMode } from '@/lib/types';

export interface FilterState {
  priceMin: number;
  priceMax: number;
  rsiMode: RsiFilterMode;
  rsiMin: number;
  rsiMax: number;
  minVolume: number;
  sessionMode: SessionMode;
  hideEarningsRisk: boolean;
  searchQuery: string;
}

interface FilterBarProps {
  filters: FilterState;
  activePresetId: string;
  hasCustomSymbols: boolean;
  onChange: (patch: Partial<FilterState>) => void;
  onSelectPreset: (preset: WatchlistPreset) => void;
  onJumpToTicker: (symbol: string) => void;
  onResetDefaults: () => void;
}

const RSI_MODES: Array<{ id: RsiFilterMode; label: string; short: string }> = [
  { id: 'oversold_radar', label: 'Closest to 30', short: 'Closest 30' },
  { id: 'touching', label: 'Touching 30 (28–32)', short: 'Touch 30' },
  { id: 'crossed_below', label: 'Crossed ↓30', short: 'Cross ↓30' },
  { id: 'crossed_above', label: 'Crossed ↑30', short: 'Cross ↑30' },
  { id: 'all_on_deck', label: 'Near 30 (< 38)', short: '< 38' },
];

const VOL_OPTIONS = [
  { value: 0, label: 'Volume: Any' },
  { value: 500_000, label: 'Vol ≥ 500K' },
  { value: 1_000_000, label: 'Vol ≥ 1M' },
  { value: 2_000_000, label: 'Vol ≥ 2M' },
  { value: 5_000_000, label: 'Vol ≥ 5M' },
];

export function FilterBar({
  filters,
  activePresetId,
  hasCustomSymbols,
  onChange,
  onSelectPreset,
  onJumpToTicker,
  onResetDefaults,
}: FilterBarProps) {
  return (
    <section
      aria-label="Scanner filters"
      className="border-b border-[#1b212d] bg-[#0a0d13]"
    >
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
        {/* Quick Watchlist Preset Selector */}
        <select
          aria-label="Quick watchlist preset"
          value={hasCustomSymbols ? 'custom' : activePresetId}
          onChange={(e) => {
            const found = WATCHLIST_PRESETS.find((p) => p.id === e.target.value);
            if (found) onSelectPreset(found);
          }}
          className="rounded border border-[#1f2634] bg-[#06080c] px-2 py-1.5 font-mono text-[11px] font-medium text-[#e2e8f0] outline-none transition focus:border-[#00d4ff]/50"
        >
          {WATCHLIST_PRESETS.map((p) => (
            <option key={p.id} value={p.id} className="bg-[#0a0d13]">
              {p.shortName}
            </option>
          ))}
          {hasCustomSymbols ? (
            <option value="custom" className="bg-[#0a0d13]">
              Custom List
            </option>
          ) : null}
        </select>

        {/* Price Filter */}
        <div className="flex items-center gap-1.5 rounded border border-[#1f2634] bg-[#06080c] px-2 py-1">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7a869a]">
            Price
          </span>
          <span className="font-mono text-[11px] text-[#5e6a7e]">$</span>
          <input
            type="number"
            min={0}
            max={10000}
            step={5}
            aria-label="Minimum price"
            value={filters.priceMin}
            onChange={(e) =>
              onChange({ priceMin: Math.max(0, Number(e.target.value) || 0) })
            }
            className="w-12 bg-transparent font-mono text-xs text-white outline-none tabular-nums"
          />
          <span className="text-[#4a5568]">–</span>
          <span className="font-mono text-[11px] text-[#5e6a7e]">$</span>
          <input
            type="number"
            min={1}
            max={10000}
            step={10}
            aria-label="Maximum price"
            value={filters.priceMax}
            onChange={(e) =>
              onChange({ priceMax: Math.max(1, Number(e.target.value) || 200) })
            }
            className="w-14 bg-transparent font-mono text-xs text-white outline-none tabular-nums"
          />
        </div>

        {/* RSI Mode Segmented Control — defaults to Closest to 30 */}
        <div
          role="group"
          aria-label="RSI filter mode"
          className="flex flex-wrap items-center rounded border border-[#1f2634] bg-[#06080c] p-0.5"
        >
          {RSI_MODES.map((m) => {
            const active = filters.rsiMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange({ rsiMode: m.id })}
                className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition ${
                  active
                    ? 'bg-[#00d4ff]/15 text-[#00d4ff] shadow-[inset_0_0_0_1px_rgba(0,212,255,0.4)]'
                    : 'text-[#8c97aa] hover:text-white'
                }`}
              >
                <span className="hidden xl:inline">{m.label}</span>
                <span className="xl:hidden">{m.short}</span>
              </button>
            );
          })}
        </div>

        {/* Custom Touch Band Inputs when Touching 30 mode is active */}
        {filters.rsiMode === 'touching' ? (
          <div className="flex items-center gap-1 rounded border border-[#1f2634] bg-[#06080c] px-2 py-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#7a869a]">
              Band
            </span>
            <input
              type="number"
              min={5}
              max={60}
              step={1}
              aria-label="RSI minimum"
              value={filters.rsiMin}
              onChange={(e) =>
                onChange({ rsiMin: Math.max(0, Math.min(99, Number(e.target.value) || 0)) })
              }
              className="w-9 bg-transparent text-center font-mono text-xs text-[#00d4ff] outline-none tabular-nums"
            />
            <span className="text-[#4a5568]">–</span>
            <input
              type="number"
              min={5}
              max={95}
              step={1}
              aria-label="RSI maximum"
              value={filters.rsiMax}
              onChange={(e) =>
                onChange({ rsiMax: Math.max(1, Math.min(100, Number(e.target.value) || 32)) })
              }
              className="w-9 bg-transparent text-center font-mono text-xs text-[#00d4ff] outline-none tabular-nums"
            />
          </div>
        ) : null}

        {/* Min Volume Filter */}
        <select
          aria-label="Minimum average daily volume"
          value={filters.minVolume}
          onChange={(e) => onChange({ minVolume: Number(e.target.value) || 0 })}
          className="rounded border border-[#1f2634] bg-[#06080c] px-2 py-1.5 font-mono text-[11px] text-[#cfd8e6] outline-none transition focus:border-[#00d4ff]/50"
        >
          {VOL_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-[#0a0d13]">
              {opt.label}
            </option>
          ))}
        </select>

        {/* Regular Hours vs Extended Hours Toggle */}
        <div
          role="group"
          aria-label="Trading hours"
          className="flex items-center rounded border border-[#1f2634] bg-[#06080c] p-0.5"
        >
          <button
            type="button"
            onClick={() => onChange({ sessionMode: 'rth' })}
            title="Regular market hours (9:30 AM – 4:00 PM ET)"
            className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition ${
              filters.sessionMode === 'rth'
                ? 'bg-[#1a2232] text-white'
                : 'text-[#7c8799] hover:text-white'
            }`}
          >
            Regular
          </button>
          <button
            type="button"
            onClick={() => onChange({ sessionMode: 'ext' })}
            title="Include pre-market & after-hours (4:00 AM – 8:00 PM ET)"
            className={`rounded px-2 py-1 font-mono text-[11px] font-semibold transition ${
              filters.sessionMode === 'ext'
                ? 'bg-[#1a2232] text-[#ffb300]'
                : 'text-[#7c8799] hover:text-white'
            }`}
          >
            Extended
          </button>
        </div>

        {/* Skip Earnings < 7d toggle */}
        <button
          type="button"
          onClick={() => onChange({ hideEarningsRisk: !filters.hideEarningsRisk })}
          title="Hide stocks reporting earnings within the next 7 days"
          className={`inline-flex items-center gap-1.5 rounded border px-2 py-1.5 font-mono text-[11px] transition ${
            filters.hideEarningsRisk
              ? 'border-[#ffb300]/55 bg-[#ffb300]/15 text-[#ffb300]'
              : 'border-[#1f2634] bg-[#06080c] text-[#8c97aa] hover:border-[#344057] hover:text-white'
          }`}
        >
          <AlertTriangle className="h-3 w-3" />
          <span>Skip Earnings</span>
        </button>

        {/* Search / Direct Ticker Jump */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = filters.searchQuery.trim().toUpperCase();
            if (/^[A-Z]{1,5}([.-][A-Z])?$/.test(clean)) {
              onJumpToTicker(clean);
            }
          }}
          className="ml-auto flex items-center gap-1.5 rounded border border-[#1f2634] bg-[#06080c] px-2 py-1 focus-within:border-[#00d4ff]/50"
        >
          <Search className="h-3.5 w-3.5 text-[#677489]" />
          <input
            type="text"
            placeholder="Find or chart ticker…"
            aria-label="Filter table or jump to ticker"
            value={filters.searchQuery}
            onChange={(e) => onChange({ searchQuery: e.target.value })}
            className="w-36 bg-transparent font-mono text-xs text-white placeholder-[#596478] outline-none sm:w-44"
          />
          {filters.searchQuery ? (
            <button
              type="button"
              onClick={() => onChange({ searchQuery: '' })}
              className="font-mono text-[10px] text-[#7c8799] hover:text-white"
            >
              ×
            </button>
          ) : null}
        </form>

        <button
          type="button"
          onClick={onResetDefaults}
          className="font-mono text-[11px] text-[#6d798d] underline-offset-2 transition hover:text-[#00d4ff] hover:underline"
        >
          Reset
        </button>
      </div>
    </section>
  );
}

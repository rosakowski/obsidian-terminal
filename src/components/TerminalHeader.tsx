'use client';

import {
  Activity,
  Bell,
  BellOff,
  Radio,
  RefreshCw,
  Settings,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DataSourceMode, MarketStatus } from '@/lib/types';

interface TerminalHeaderProps {
  marketStatus: MarketStatus | null;
  dataMode: DataSourceMode;
  scannedCount: number;
  deepScannedCount?: number;
  universeSize: number;
  cacheAgeSec: number;
  isScanning: boolean;
  simulatorOn: boolean;
  audioEnabled: boolean;
  notificationsEnabled: boolean;
  usedCustomUniverse: boolean;
  onRefresh: () => void;
  onToggleSimulator: () => void;
  onToggleAudio: () => void;
  onToggleNotifications: () => void;
  onShareUrl: () => void;
  onOpenSettings: () => void;
}

export function TerminalHeader({
  marketStatus,
  dataMode,
  scannedCount,
  deepScannedCount,
  universeSize,
  cacheAgeSec,
  isScanning,
  simulatorOn,
  audioEnabled,
  notificationsEnabled,
  usedCustomUniverse,
  onRefresh,
  onToggleSimulator,
  onToggleAudio,
  onToggleNotifications,
  onShareUrl,
  onOpenSettings,
}: TerminalHeaderProps) {
  const phase = marketStatus?.phase ?? 'closed';
  const statusDotClass =
    phase === 'open'
      ? 'bg-[#00e676] shadow-[0_0_8px_#00e676]'
      : phase === 'pre_market' || phase === 'after_hours'
        ? 'bg-[#ffb300] shadow-[0_0_8px_#ffb300]'
        : 'bg-[#6b7688]';

  const modeBadge =
    dataMode === 'byok'
      ? { label: 'BYOK LIVE', cls: 'border-[#00d4ff]/40 bg-[#00d4ff]/10 text-[#00d4ff]' }
      : dataMode === 'shared_live'
        ? { label: 'SHARED SIP+IEX', cls: 'border-[#00e676]/35 bg-[#00e676]/10 text-[#00e676]' }
        : { label: 'DEMO FALLBACK', cls: 'border-[#ffb300]/40 bg-[#ffb300]/10 text-[#ffb300]' };

  return (
    <header className="sticky top-0 z-30 border-b border-[#1b212d] bg-[#06080c]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        {/* Brand & Market Telemetry */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded border border-[#273042] bg-black shadow-[inset_0_0_12px_rgba(0,212,255,0.18)]">
              <Activity className="h-4 w-4 text-[#00d4ff]" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold tracking-[0.14em] text-white">
                  OBSIDIAN TERMINAL
                </span>
                <span className="hidden rounded border border-[#222a38] bg-[#0d1118] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#00d4ff] sm:inline-block">
                  30D · 2H · RSI(14)
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#7c8799]">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} />
                  <span className="truncate max-w-[260px] sm:max-w-none">
                    {marketStatus?.label ?? 'Connecting to market feed…'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="hidden h-5 w-px bg-[#1b212d] xl:block" />

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider ${modeBadge.cls}`}
            >
              {modeBadge.label}
            </span>
            {usedCustomUniverse ? (
              <span className="rounded border border-[#a78bfa]/40 bg-[#a78bfa]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#c4b5fd]">
                CUSTOM ({universeSize})
              </span>
            ) : null}
            <span className="hidden font-mono text-[11px] text-[#6d788b] md:inline">
              {scannedCount > 0
                ? `${scannedCount}/${universeSize} screened${deepScannedCount ? ` · ${deepScannedCount} deep 2H` : ''} · ${cacheAgeSec === 0 ? 'fresh' : `${cacheAgeSec}s ago`}`
                : 'Warming scanner…'}
            </span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isScanning}
            title="Force refresh scanner sweep"
            className="inline-flex items-center gap-1.5 rounded border border-[#242c3b] bg-[#0d1017] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#d3dce8] transition hover:border-[#37435a] hover:bg-[#141925] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#00d4ff] ${isScanning ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isScanning ? 'Scanning' : 'Rescan'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSimulator}
            title="Simulate live 2H forming ticks & RSI-30 crosses anytime (great when markets are closed)"
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-mono text-[11px] font-medium transition ${
              simulatorOn
                ? 'border-[#00d4ff]/60 bg-[#00d4ff]/15 text-[#00d4ff]'
                : 'border-[#242c3b] bg-[#0d1017] text-[#98a3b5] hover:border-[#37435a] hover:text-white'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${simulatorOn ? 'animate-pulse text-[#00d4ff]' : ''}`} />
            <span className="hidden md:inline">{simulatorOn ? 'Sim Active' : 'Tick Sim'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            title={audioEnabled ? 'Disable RSI-30 chime' : 'Enable Web Audio RSI-30 chime'}
            className={`inline-flex items-center justify-center rounded border p-1.5 transition ${
              audioEnabled
                ? 'border-[#00e676]/50 bg-[#00e676]/12 text-[#00e676]'
                : 'border-[#242c3b] bg-[#0d1017] text-[#8a95a8] hover:border-[#37435a] hover:text-white'
            }`}
            aria-label="Toggle alert sound"
          >
            {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onToggleNotifications}
            title={
              notificationsEnabled
                ? 'Disable desktop notifications'
                : 'Enable browser desktop notifications on RSI-30 hits'
            }
            className={`inline-flex items-center justify-center rounded border p-1.5 transition ${
              notificationsEnabled
                ? 'border-[#00e676]/50 bg-[#00e676]/12 text-[#00e676]'
                : 'border-[#242c3b] bg-[#0d1017] text-[#8a95a8] hover:border-[#37435a] hover:text-white'
            }`}
            aria-label="Toggle desktop notifications"
          >
            {notificationsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onShareUrl}
            title="Copy shareable URL with your active filters"
            className="inline-flex items-center gap-1.5 rounded border border-[#242c3b] bg-[#0d1017] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#d3dce8] transition hover:border-[#00d4ff]/50 hover:text-[#00d4ff]"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="BYOK API Keys & Custom Universe Paste / CSV"
            className="inline-flex items-center gap-1.5 rounded border border-[#242c3b] bg-[#0d1017] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#d3dce8] transition hover:border-[#37435a] hover:bg-[#141925]"
          >
            <Settings className="h-3.5 w-3.5 text-[#9aa6ba]" />
            <span className="hidden sm:inline">Keys & List</span>
          </button>
        </div>
      </div>
    </header>
  );
}

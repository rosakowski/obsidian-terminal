'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  playAlertChime,
  requestNotificationPermission,
  sendDesktopAlert,
} from '@/lib/alerts';
import {
  classifyRsiSignal,
  computeLiveWilderRsiFromState,
  computeWilderRsiSeries,
  round2,
} from '@/lib/indicators';
import { getPresetById, WATCHLIST_PRESETS, type WatchlistPreset } from '@/lib/presets';
import type {
  ChartResponse,
  InsiderSummary,
  QuotesResponse,
  ResearchResponse,
  RsiFilterMode,
  ScanResponse,
  ScanRow,
  SessionMode,
} from '@/lib/types';
import { FilterBar, type FilterState } from './FilterBar';
import { FooterDisclaimer } from './FooterDisclaimer';
import { ResearchDrawer } from './ResearchDrawer';
import { ScannerTable } from './ScannerTable';
import { TerminalHeader } from './TerminalHeader';
import { TickerStrip } from './TickerStrip';
import { WatchlistDrawer } from './WatchlistDrawer';

const ObsidianChart = dynamic(
  () => import('./ObsidianChart').then((m) => m.ObsidianChart),
  { ssr: false }
);

export interface InitialChartSummary {
  symbol: string;
  name: string;
  sector: string;
  sessionMode: SessionMode;
  marketStatusLabel: string;
  latestPrice: number;
  prevClose: number;
  changePct: number;
  latestRsi: number | null;
  prevRsi: number | null;
  vwap: number | null;
  bbLower: number | null;
  bbMiddle: number | null;
  bbUpper: number | null;
  donchianLower: number | null;
  donchianUpper: number | null;
  low30d: number | null;
  high30d: number | null;
  avgVolume: number;
  lastBar: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null;
  cachedAt: string;
}

const DEFAULT_FILTERS: FilterState = {
  priceMin: 30,
  priceMax: 200,
  rsiMode: 'oversold_radar',
  rsiMin: 28,
  rsiMax: 32,
  minVolume: 0,
  sessionMode: 'rth',
  hideEarningsRisk: false,
  searchQuery: '',
};

function parseInitialFilters(sp: Record<string, string>): FilterState {
  const num = (key: string, fallback: number) => {
    const raw = sp[key];
    if (raw === undefined || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const rawMode = sp.mode;
  const rsiMode: RsiFilterMode =
    rawMode === 'oversold_radar' ||
    rawMode === 'touching' ||
    rawMode === 'crossed_below' ||
    rawMode === 'crossed_above' ||
    rawMode === 'all_on_deck'
      ? rawMode
      : DEFAULT_FILTERS.rsiMode;

  const sessionMode: SessionMode = sp.session === 'ext' ? 'ext' : 'rth';

  return {
    priceMin: Math.max(0, num('minP', DEFAULT_FILTERS.priceMin)),
    priceMax: Math.max(1, num('maxP', DEFAULT_FILTERS.priceMax)),
    rsiMode,
    rsiMin: Math.max(0, Math.min(100, num('rMin', DEFAULT_FILTERS.rsiMin))),
    rsiMax: Math.max(0, Math.min(100, num('rMax', DEFAULT_FILTERS.rsiMax))),
    minVolume: Math.max(0, num('minVol', DEFAULT_FILTERS.minVolume)),
    sessionMode,
    hideEarningsRisk: sp.hideEr === '1',
    searchQuery: '',
  };
}

interface ObsidianTerminalAppProps {
  initialScanData?: ScanResponse | null;
  initialChartSummary?: InitialChartSummary | null;
  initialSymbol?: string;
  initialParams?: Record<string, string>;
}

export function ObsidianTerminalApp({
  initialScanData = null,
  initialChartSummary = null,
  initialSymbol = '',
  initialParams = {},
}: ObsidianTerminalAppProps) {
  const [filters, setFilters] = useState<FilterState>(() =>
    parseInitialFilters(initialParams)
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => initialParams.sym?.trim().toUpperCase() || initialSymbol
  );

  // Watchlist preset & custom chip selection state
  const [activePresetId, setActivePresetId] = useState<string>(
    () => getPresetById(initialParams.preset).id
  );
  const [customSymbols, setCustomSymbols] = useState<string[]>([]);

  // Market data state (hydrated immediately from SSR compact preview, then full 56-row background sync)
  const [scanData, setScanData] = useState<ScanResponse | null>(initialScanData);
  const [liveRowsOverride, setLiveRowsOverride] = useState<ScanRow[] | null>(null);
  const [insiderSummaries, setInsiderSummaries] = useState<
    Record<string, InsiderSummary>
  >({});
  const [isScanning, setIsScanning] = useState(!initialScanData);
  const [scanError, setScanError] = useState<string | null>(null);

  const [chartData, setChartData] = useState<ChartResponse | null>(null);
  const [isLoadingChart, setIsLoadingChart] = useState(false);

  const isCompleteSsrScan = Boolean(
    initialScanData &&
      initialScanData.rows.length >=
        (initialScanData.deepScannedCount ?? initialScanData.rows.length) &&
      initialScanData.rows.every((r) => r.sparkline.length > 0)
  );
  const skippedInitialScanRef = useRef(isCompleteSsrScan);

  // Drawers & alerts
  const [researchSymbol, setResearchSymbol] = useState<string | null>(null);
  const [researchData, setResearchData] = useState<ResearchResponse | null>(null);
  const [isLoadingResearch, setIsLoadingResearch] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);

  const [audioEnabled, setAudioEnabled] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const seenMatchesRef = useRef<Set<string>>(new Set());
  const hasSeededAlertsRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const activePreset = useMemo(
    () => getPresetById(activePresetId),
    [activePresetId]
  );

  const targetSymbols = useMemo(() => {
    if (customSymbols.length > 0) return customSymbols;
    return activePreset.symbols; // empty = default full S&P 500 + Nasdaq-100 universe
  }, [customSymbols, activePreset]);

  const activeWatchlistLabel =
    customSymbols.length > 0
      ? `Custom (${customSymbols.length})`
      : activePreset.shortName;

  // Sync active filters, preset & selected ticker to URL query parameters
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (activePresetId !== 'all' && customSymbols.length === 0) {
      params.set('preset', activePresetId);
    }
    if (filters.priceMin !== DEFAULT_FILTERS.priceMin) {
      params.set('minP', String(filters.priceMin));
    }
    if (filters.priceMax !== DEFAULT_FILTERS.priceMax) {
      params.set('maxP', String(filters.priceMax));
    }
    if (filters.rsiMode !== DEFAULT_FILTERS.rsiMode) {
      params.set('mode', filters.rsiMode);
    }
    if (filters.rsiMin !== DEFAULT_FILTERS.rsiMin) {
      params.set('rMin', String(filters.rsiMin));
    }
    if (filters.rsiMax !== DEFAULT_FILTERS.rsiMax) {
      params.set('rMax', String(filters.rsiMax));
    }
    if (filters.minVolume !== DEFAULT_FILTERS.minVolume) {
      params.set('minVol', String(filters.minVolume));
    }
    if (filters.sessionMode !== DEFAULT_FILTERS.sessionMode) {
      params.set('session', filters.sessionMode);
    }
    if (filters.hideEarningsRisk) {
      params.set('hideEr', '1');
    }
    if (selectedSymbol) {
      params.set('sym', selectedSymbol);
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [filters, selectedSymbol, activePresetId, customSymbols.length]);

  // Primary Scanner Fetch
  const fetchScan = useCallback(
    async (forceRefresh = false) => {
      setIsScanning(true);
      setScanError(null);
      try {
        let res: Response;

        if (targetSymbols.length > 0) {
          res = await fetch('/api/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              session: filters.sessionMode,
              symbols: targetSymbols,
            }),
          });
        } else {
          const qs = new URLSearchParams({
            session: filters.sessionMode,
          });
          if (forceRefresh) qs.set('refresh', '1');
          res = await fetch(`/api/scan?${qs.toString()}`);
        }

        if (!res.ok) {
          throw new Error(`Scanner responded with HTTP ${res.status}`);
        }
        const json = (await res.json()) as ScanResponse;
        setScanData(json);
        setLiveRowsOverride(null);
      } catch (err) {
        console.error('[ObsidianTerminal] scan fetch failed:', err);
        setScanError('Unable to refresh scanner. Click Refresh to retry.');
      } finally {
        setIsScanning(false);
      }
    },
    [targetSymbols, filters.sessionMode]
  );

  // Trigger scan whenever watchlist or session mode changes (skip duplicate first fetch if SSR hydrated)
  useEffect(() => {
    if (skippedInitialScanRef.current) {
      skippedInitialScanRef.current = false;
      return;
    }
    fetchScan(false);
  }, [fetchScan]);

  // Periodic background sweep refresh during active market hours only
  useEffect(() => {
    if (!scanData) return;
    const isMarketActive =
      scanData.marketStatus.isOpen ||
      (filters.sessionMode === 'ext' &&
        (scanData.marketStatus.phase === 'pre_market' ||
          scanData.marketStatus.phase === 'after_hours'));
    if (!isMarketActive) return;

    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchScan(false);
      }
    }, 125_000);
    return () => clearInterval(id);
  }, [scanData, filters.sessionMode, fetchScan]);

  // Stage-2 Live Quote Polling during active market hours (every 20s)
  useEffect(() => {
    if (!scanData) return;
    const isLiveMarket =
      scanData.marketStatus.isOpen ||
      (filters.sessionMode === 'ext' &&
        (scanData.marketStatus.phase === 'pre_market' ||
          scanData.marketStatus.phase === 'after_hours'));

    if (!isLiveMarket) return;

    const pollTargets = scanData.onDeckSymbols.slice(0, 50);
    if (pollTargets.length === 0) return;

    const pollQuotes = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const qs = new URLSearchParams({ symbols: pollTargets.join(',') });
        const res = await fetch(`/api/quotes?${qs.toString()}`);
        if (!res.ok) return;
        const patch = (await res.json()) as QuotesResponse;
        const qMap = patch.quotes;
        if (!qMap || Object.keys(qMap).length === 0) return;

        setLiveRowsOverride((prev) => {
          const base = prev ?? scanData.rows;
          return base.map((row) => {
            const q = qMap[row.symbol];
            if (!q || !q.price) return row;
            // Exact O(1) Wilder RSI(14) from saved prior-bar smoothing state (zero approximation!)
            const exactRsi = row.rsiState
              ? computeLiveWilderRsiFromState(row.rsiState, q.price, 14)
              : row.rsi;
            const liveChangePct =
              row.prevClose > 0
                ? round2(((q.price - row.prevClose) / row.prevClose) * 100)
                : q.changePct || row.changePct;
            return {
              ...row,
              price: q.price,
              changePct: liveChangePct,
              rsi: exactRsi,
              rsiDelta: round2(exactRsi - row.prevRsi),
              distanceTo30: round2(exactRsi - 30),
              signal: classifyRsiSignal(exactRsi, row.prevRsi),
              liveStitched: true,
              quoteSource: q.source,
            };
          });
        });

        const liveSelected = selectedSymbol ? qMap[selectedSymbol] : undefined;
        if (liveSelected && liveSelected.price > 0) {
          setChartData((prevChart) => {
            if (
              !prevChart ||
              prevChart.symbol !== selectedSymbol ||
              prevChart.bars.length < 16
            ) {
              return prevChart;
            }
            const bars = prevChart.bars.slice();
            const last = { ...bars[bars.length - 1] };
            last.close = liveSelected.price;
            last.high = round2(Math.max(last.high, liveSelected.price));
            last.low = round2(Math.min(last.low, liveSelected.price));
            last.isForming = true;
            bars[bars.length - 1] = last;

            const recomputed = computeWilderRsiSeries(bars, 14);
            const liveRsi = recomputed[recomputed.length - 1];
            const nextRsi = prevChart.rsi.slice();
            if (nextRsi.length > 0 && liveRsi !== null) {
              nextRsi[nextRsi.length - 1] = { time: last.time, value: liveRsi };
            }

            return {
              ...prevChart,
              bars,
              rsi: nextRsi,
              latestPrice: liveSelected.price,
              changePct:
                liveSelected.changePct ||
                (prevChart.prevClose > 0
                  ? round2(
                      ((liveSelected.price - prevChart.prevClose) /
                        prevChart.prevClose) *
                        100
                    )
                  : prevChart.changePct),
              latestRsi: liveRsi ?? prevChart.latestRsi,
              liveStitched: true,
            };
          });
        }
      } catch {
        // Silent retry on next poll
      }
    };

    const timer = setInterval(pollQuotes, 20_000);
    return () => clearInterval(timer);
  }, [scanData, filters.sessionMode, selectedSymbol]);

  const activeRows = useMemo(() => {
    const base = liveRowsOverride ?? scanData?.rows ?? [];
    if (Object.keys(insiderSummaries).length === 0) return base;
    return base.map((row) =>
      row.insiderSummary
        ? row
        : insiderSummaries[row.symbol]
          ? { ...row, insiderSummary: insiderSummaries[row.symbol] }
          : row
    );
  }, [liveRowsOverride, scanData, insiderSummaries]);

  // Progressive 12-hour cached SEC Form 4 insider Buy/Sell hydration for visible scanner rows
  useEffect(() => {
    const base = scanData?.rows ?? [];
    if (base.length === 0) return;

    const missing = base
      .filter((r) => !r.insiderSummary && !insiderSummaries[r.symbol])
      .map((r) => r.symbol);

    if (missing.length === 0) return;

    let cancelled = false;

    (async () => {
      let queue = missing.slice(0, 60);
      let passes = 0;
      while (queue.length > 0 && passes < 3 && !cancelled) {
        passes++;
        try {
          const qs = new URLSearchParams({ symbols: queue.join(',') });
          const res = await fetch(`/api/insiders?${qs.toString()}`);
          if (!res.ok) break;
          const json = (await res.json()) as {
            summaries?: Record<string, InsiderSummary>;
            pendingSymbols?: string[];
          };
          if (cancelled) break;
          if (json.summaries && Object.keys(json.summaries).length > 0) {
            setInsiderSummaries((prev) => ({ ...prev, ...json.summaries }));
          }
          queue = json.pendingSymbols ?? [];
          if (queue.length > 0 && !cancelled) {
            await new Promise((r) => setTimeout(r, 1500));
          }
        } catch {
          break;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scanData]);

  // Filter rows according to active scanner controls
  const { matchingRows, hiddenByPriceCount } = useMemo(() => {
    const q = filters.searchQuery.trim().toUpperCase();
    const rLow = Math.min(filters.rsiMin, filters.rsiMax);
    const rHigh = Math.max(filters.rsiMin, filters.rsiMax);

    let hiddenByPrice = 0;

    const passesNonPrice = (row: ScanRow) => {
      if (filters.minVolume > 0 && row.avgVolume < filters.minVolume) {
        return false;
      }
      if (filters.hideEarningsRisk && row.erWithin7d) {
        return false;
      }
      if (q) {
        const hit =
          row.symbol.includes(q) ||
          row.name.toUpperCase().includes(q) ||
          row.sector.toUpperCase().includes(q);
        if (!hit) return false;
      }

      switch (filters.rsiMode) {
        case 'oversold_radar':
          return true;
        case 'touching':
          return (
            (row.rsi >= rLow && row.rsi <= rHigh) ||
            row.signal === 'crossed_below' ||
            row.signal === 'crossed_above'
          );
        case 'crossed_below':
          return row.signal === 'crossed_below';
        case 'crossed_above':
          return row.signal === 'crossed_above';
        case 'all_on_deck':
          return row.rsi < 38;
        default:
          return true;
      }
    };

    const out: ScanRow[] = [];
    for (const row of activeRows) {
      if (!passesNonPrice(row)) continue;
      if (row.price < filters.priceMin || row.price > filters.priceMax) {
        hiddenByPrice++;
        continue;
      }
      out.push(row);
    }

    return {
      matchingRows: out,
      hiddenByPriceCount: targetSymbols.length > 0 ? hiddenByPrice : 0,
    };
  }, [activeRows, filters, targetSymbols.length]);

  const totalNear30 = useMemo(
    () =>
      activeRows.filter(
        (r) =>
          r.price >= filters.priceMin &&
          r.price <= filters.priceMax &&
          r.rsi >= 22 &&
          r.rsi <= 38
      ).length,
    [activeRows, filters.priceMin, filters.priceMax]
  );

  const totalEarningsFlagged = useMemo(
    () => matchingRows.filter((r) => r.erWithin7d).length,
    [matchingRows]
  );

  // Auto-select top visible symbol when scan data changes or current symbol isn't set
  useEffect(() => {
    if (activeRows.length === 0) return;
    const stillInList =
      selectedSymbol &&
      (matchingRows.some((r) => r.symbol === selectedSymbol) ||
        activeRows.some((r) => r.symbol === selectedSymbol));

    if (stillInList) return;

    if (matchingRows.length > 0) {
      setSelectedSymbol(matchingRows[0].symbol);
      return;
    }
    const inPrice = activeRows
      .filter((r) => r.price >= filters.priceMin && r.price <= filters.priceMax)
      .sort((a, b) => Math.abs(a.distanceTo30) - Math.abs(b.distanceTo30));
    setSelectedSymbol(inPrice[0]?.symbol ?? activeRows[0].symbol);
  }, [selectedSymbol, activeRows, matchingRows, filters.priceMin, filters.priceMax]);

  // Alert detector for newly entering RSI-30 hits
  useEffect(() => {
    if (!scanData) return;
    const rsi30Hits = activeRows.filter(
      (r) =>
        r.price >= filters.priceMin &&
        r.price <= filters.priceMax &&
        (r.signal === 'touching' ||
          r.signal === 'crossed_below' ||
          r.signal === 'crossed_above')
    );
    const currentSet = new Set(rsi30Hits.map((r) => r.symbol));
    if (!hasSeededAlertsRef.current) {
      seenMatchesRef.current = currentSet;
      hasSeededAlertsRef.current = true;
      return;
    }

    const newlyEntered = rsi30Hits.filter(
      (r) => !seenMatchesRef.current.has(r.symbol)
    );
    seenMatchesRef.current = currentSet;

    if (newlyEntered.length > 0 && (audioEnabled || notificationsEnabled)) {
      const top = newlyEntered[0];
      if (audioEnabled) playAlertChime();
      if (notificationsEnabled) {
        const label =
          top.signal === 'crossed_above'
            ? 'Crossed Above RSI 30'
            : top.signal === 'crossed_below'
              ? 'Crossed Below RSI 30'
              : 'Touching RSI 30';
        sendDesktopAlert(top.symbol, top.price, top.rsi, label);
      }
      notify(
        `RSI-30 Alert: ${top.symbol} ($${top.price.toFixed(2)}, RSI ${top.rsi.toFixed(2)})`
      );
    }
  }, [activeRows, scanData, filters.priceMin, filters.priceMax, audioEnabled, notificationsEnabled, notify]);

  // Load 30D 2H Interactive Chart for selected symbol
  useEffect(() => {
    if (!selectedSymbol) return;
    let cancelled = false;
    setIsLoadingChart(true);

    (async () => {
      try {
        const res = await fetch(
          `/api/chart/${encodeURIComponent(selectedSymbol)}?session=${filters.sessionMode}`
        );
        if (!res.ok) throw new Error(`Chart HTTP ${res.status}`);
        const json = (await res.json()) as ChartResponse;
        if (!cancelled) setChartData(json);
      } catch (err) {
        console.error('[ObsidianTerminal] chart load failed:', err);
      } finally {
        if (!cancelled) setIsLoadingChart(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, filters.sessionMode]);

  // Load Ticker Research Drawer data on demand
  useEffect(() => {
    if (!researchSymbol) {
      setResearchData(null);
      return;
    }
    let cancelled = false;
    setIsLoadingResearch(true);
    setResearchData(null);

    (async () => {
      try {
        const res = await fetch(
          `/api/research/${encodeURIComponent(researchSymbol)}`
        );
        if (!res.ok) throw new Error(`Research HTTP ${res.status}`);
        const json = (await res.json()) as ResearchResponse;
        if (!cancelled) setResearchData(json);
      } catch (err) {
        console.error('[ObsidianTerminal] research fetch failed:', err);
      } finally {
        if (!cancelled) setIsLoadingResearch(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [researchSymbol]);

  // Keyboard ↑ / ↓ navigation across visible rows
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (matchingRows.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = matchingRows.findIndex((r) => r.symbol === selectedSymbol);
        const nextIdx =
          e.key === 'ArrowDown'
            ? idx < 0 || idx >= matchingRows.length - 1
              ? 0
              : idx + 1
            : idx <= 0
              ? matchingRows.length - 1
              : idx - 1;
        setSelectedSymbol(matchingRows[nextIdx].symbol);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [matchingRows, selectedSymbol]);

  const handleSelectPreset = useCallback(
    (preset: WatchlistPreset) => {
      setActivePresetId(preset.id);
      setCustomSymbols([]);
      setSelectedSymbol('');
      if (preset.id === 'all') {
        setFilters((prev) => ({ ...prev, priceMin: 30, priceMax: 200 }));
        notify('Switched to All Liquid US Equities ($30–$200).');
      } else if (preset.defaultAllPrices) {
        setFilters((prev) => ({ ...prev, priceMin: 0, priceMax: 2000 }));
        notify(`Loaded ${preset.name} (${preset.symbols.length} tickers · all prices).`);
      } else {
        notify(`Loaded ${preset.name} (${preset.symbols.length} tickers).`);
      }
    },
    [notify]
  );

  const handleApplyCustomSymbols = useCallback(
    (symbols: string[]) => {
      setCustomSymbols(symbols);
      setSelectedSymbol('');
      if (symbols.length > 0) {
        setFilters((prev) => ({ ...prev, priceMin: 0, priceMax: 2000 }));
        notify(`Scanning your ${symbols.length} selected ticker${symbols.length === 1 ? '' : 's'}…`);
      } else {
        setActivePresetId('all');
        setFilters((prev) => ({ ...prev, priceMin: 30, priceMax: 200 }));
        notify('Switched back to All Liquid US Equities.');
      }
    },
    [notify]
  );

  const handleToggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      notify('Desktop RSI-30 alerts turned off.');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      setNotificationsEnabled(true);
      notify('Desktop alerts enabled for RSI-30 hits.');
    } else if (perm === 'unsupported') {
      notify('Desktop notifications are not supported in this browser.');
    } else {
      notify('Browser blocked notification permission.');
    }
  };

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (next) {
      playAlertChime();
      notify('Sound chime enabled for RSI-30 hits.');
    } else {
      notify('Sound chime muted.');
    }
  };

  const handleShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Copied shareable link with your active filters.');
    } catch {
      notify('Copy link from browser address bar.');
    }
  };

  const selectedRowForDrawer = useMemo(
    () => activeRows.find((r) => r.symbol === researchSymbol) ?? null,
    [activeRows, researchSymbol]
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#040507] text-[#eef2f6]">
      <TerminalHeader
        marketStatus={scanData?.marketStatus ?? null}
        dataMode={scanData?.dataMode ?? 'shared_live'}
        scannedCount={scanData?.scannedCount ?? 0}
        cacheAgeSec={scanData?.cacheAgeSec ?? 0}
        isScanning={isScanning}
        audioEnabled={audioEnabled}
        notificationsEnabled={notificationsEnabled}
        activeWatchlistLabel={activeWatchlistLabel}
        isCustomWatchlist={activePresetId !== 'all' || customSymbols.length > 0}
        onRefresh={() => fetchScan(true)}
        onToggleAudio={handleToggleAudio}
        onToggleNotifications={handleToggleNotifications}
        onShareUrl={handleShareUrl}
        onOpenWatchlist={() => setWatchlistOpen(true)}
      />

      <TickerStrip
        matchingRows={matchingRows}
        selectedSymbol={selectedSymbol}
        onSelectSymbol={setSelectedSymbol}
        onNotify={notify}
      />

      <FilterBar
        filters={filters}
        activePresetId={activePresetId}
        hasCustomSymbols={customSymbols.length > 0}
        onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
        onSelectPreset={handleSelectPreset}
        onJumpToTicker={(sym) => {
          setSelectedSymbol(sym);
          notify(`Loaded ${sym} 30D 2H chart`);
        }}
        onResetDefaults={() => {
          setActivePresetId(WATCHLIST_PRESETS[0].id);
          setCustomSymbols([]);
          setFilters(DEFAULT_FILTERS);
          notify('Reset to All US Equities ($30–$200 · Closest to 30).');
        }}
      />

      {scanError ? (
        <div className="mx-auto mt-2 w-full max-w-[1920px] px-3 sm:px-4">
          <div className="flex items-center justify-between rounded border border-[#ff3b5c]/45 bg-[#ff3b5c]/10 px-3 py-2 font-mono text-xs text-[#ff8aa0]">
            <span>{scanError}</span>
            <button
              type="button"
              onClick={() => fetchScan(true)}
              className="rounded border border-[#ff3b5c]/50 px-2 py-0.5 text-[11px] hover:bg-[#ff3b5c]/20"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Split Institutional Workspace */}
      <main className="mx-auto grid w-full max-w-[1920px] flex-1 grid-cols-1 gap-3 p-3 sm:p-4 lg:grid-cols-12">
        {/* Left: Scanner Table */}
        <div className="lg:col-span-5 xl:col-span-5 lg:h-[calc(100vh-235px)] lg:min-h-[560px]">
          <ScannerTable
            rows={matchingRows}
            totalNear30={totalNear30}
            totalEarningsFlagged={totalEarningsFlagged}
            hiddenByPriceCount={hiddenByPriceCount}
            touchMin={Math.min(filters.rsiMin, filters.rsiMax)}
            touchMax={Math.max(filters.rsiMin, filters.rsiMax)}
            selectedSymbol={selectedSymbol}
            isLoading={isScanning}
            onSelectSymbol={setSelectedSymbol}
            onOpenResearch={(sym) => setResearchSymbol(sym)}
            onShowClosest30={() =>
              setFilters((prev) => ({ ...prev, rsiMode: 'oversold_radar' }))
            }
            onShowAllPrices={() =>
              setFilters((prev) => ({ ...prev, priceMin: 0, priceMax: 2000 }))
            }
          />
        </div>

        {/* Right: Pure #000000 30D 2H Interactive Chart + RSI(14) Sub-Pane */}
        <div className="lg:col-span-7 xl:col-span-7 lg:h-[calc(100vh-235px)] lg:min-h-[560px]">
          {chartData ? (
            <ObsidianChart
              chartData={chartData}
              isLoading={isLoadingChart}
              sessionMode={filters.sessionMode}
              onChangeSessionMode={(mode) =>
                setFilters((prev) => ({ ...prev, sessionMode: mode }))
              }
              onOpenResearch={(sym) => setResearchSymbol(sym)}
            />
          ) : initialChartSummary ? (
            <section
              aria-label={`${initialChartSummary.symbol} 30-day 2-hour technical snapshot`}
              className="flex h-full min-h-[540px] flex-col justify-between rounded-lg border border-[#1b212d] bg-black p-5 font-mono text-xs text-[#dce4f0]"
            >
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1b212d] pb-3">
                  <div>
                    <h1 className="text-lg font-bold text-white">
                      {initialChartSummary.symbol} — {initialChartSummary.name}
                    </h1>
                    <p className="mt-0.5 text-[11px] text-[#7c8799]">
                      {initialChartSummary.sector} · 30-Day 2-Hour 14-Period Wilder RSI(14) ·{' '}
                      {initialChartSummary.sessionMode === 'ext'
                        ? 'Extended Hours (4:00–20:00 ET)'
                        : 'Regular Trading Hours (9:30–16:00 ET)'}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-bold text-white tabular-nums">
                      ${initialChartSummary.latestPrice.toFixed(2)}
                    </div>
                    <div
                      className={`text-xs tabular-nums ${
                        initialChartSummary.changePct >= 0
                          ? 'text-[#00e676]'
                          : 'text-[#ff3b5c]'
                      }`}
                    >
                      {initialChartSummary.changePct >= 0 ? '+' : ''}
                      {initialChartSummary.changePct.toFixed(2)}% vs prev close $
                      {initialChartSummary.prevClose.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded border border-[#19202e] bg-[#070a10] p-3">
                    <div className="text-[10px] uppercase text-[#7c8799]">
                      2H Wilder RSI(14)
                    </div>
                    <div className="mt-1 text-lg font-bold text-[#00d4ff] tabular-nums">
                      {initialChartSummary.latestRsi !== null
                        ? initialChartSummary.latestRsi.toFixed(2)
                        : '—'}
                    </div>
                    <div className="text-[11px] text-[#7c8799]">
                      Previous 2H bar:{' '}
                      {initialChartSummary.prevRsi !== null
                        ? initialChartSummary.prevRsi.toFixed(2)
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded border border-[#19202e] bg-[#070a10] p-3">
                    <div className="text-[10px] uppercase text-[#7c8799]">
                      Session VWAP
                    </div>
                    <div className="mt-1 text-lg font-bold text-white tabular-nums">
                      {initialChartSummary.vwap !== null
                        ? `$${initialChartSummary.vwap.toFixed(2)}`
                        : '—'}
                    </div>
                    <div className="text-[11px] text-[#7c8799]">
                      20D Avg Vol: {initialChartSummary.avgVolume.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded border border-[#19202e] bg-[#070a10] p-3">
                    <div className="text-[10px] uppercase text-[#7c8799]">
                      30-Day 2H Range
                    </div>
                    <div className="mt-1 text-sm font-bold text-white tabular-nums">
                      {initialChartSummary.low30d !== null &&
                      initialChartSummary.high30d !== null
                        ? `$${initialChartSummary.low30d.toFixed(2)} – $${initialChartSummary.high30d.toFixed(2)}`
                        : '—'}
                    </div>
                    <div className="text-[11px] text-[#7c8799]">
                      {initialChartSummary.marketStatusLabel}
                    </div>
                  </div>
                </div>

                <ul className="mt-4 space-y-1.5 text-xs text-[#b9c4d6]">
                  {initialChartSummary.lastBar ? (
                    <li>
                      Latest 2H Candle OHLCV: Open $
                      {initialChartSummary.lastBar.open.toFixed(2)}, High $
                      {initialChartSummary.lastBar.high.toFixed(2)}, Low $
                      {initialChartSummary.lastBar.low.toFixed(2)}, Close $
                      {initialChartSummary.lastBar.close.toFixed(2)}, Volume{' '}
                      {initialChartSummary.lastBar.volume.toLocaleString()}
                    </li>
                  ) : null}
                  {initialChartSummary.bbLower !== null &&
                  initialChartSummary.bbMiddle !== null &&
                  initialChartSummary.bbUpper !== null ? (
                    <li>
                      Bollinger Bands (20, 2): Lower $
                      {initialChartSummary.bbLower.toFixed(2)} · Middle $
                      {initialChartSummary.bbMiddle.toFixed(2)} · Upper $
                      {initialChartSummary.bbUpper.toFixed(2)}
                    </li>
                  ) : null}
                  {initialChartSummary.donchianLower !== null &&
                  initialChartSummary.donchianUpper !== null ? (
                    <li>
                      Donchian Channels (20): Lower $
                      {initialChartSummary.donchianLower.toFixed(2)} · Upper $
                      {initialChartSummary.donchianUpper.toFixed(2)}
                    </li>
                  ) : null}
                  <li>
                    Indicator Definition: 14-period Wilder smoothed RSI(14)
                    evaluated on 30-day 2-hour candlesticks, scanning liquid
                    $30–$200 US equities touching or crossing the 30 oversold line.
                  </li>
                  <li>Data Updated: {initialChartSummary.cachedAt}</li>
                </ul>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#19202e] pt-3 text-[11px] text-[#7c8799]">
                <span>
                  Direct pages:{' '}
                  <a
                    href={`/ticker/${initialChartSummary.symbol}`}
                    className="text-[#00d4ff] hover:underline"
                  >
                    /ticker/{initialChartSummary.symbol}
                  </a>{' '}
                  ·{' '}
                  <a href="/signals" className="text-[#00d4ff] hover:underline">
                    /signals
                  </a>{' '}
                  ·{' '}
                  <a href="/docs" className="text-[#00d4ff] hover:underline">
                    Agent API &amp; MCP Docs
                  </a>
                </span>
                <span>Interactive candlestick canvas ready in browser</span>
              </div>
            </section>
          ) : (
            <ObsidianChart
              chartData={null}
              isLoading={isLoadingChart}
              sessionMode={filters.sessionMode}
              onChangeSessionMode={(mode) =>
                setFilters((prev) => ({ ...prev, sessionMode: mode }))
              }
              onOpenResearch={(sym) => setResearchSymbol(sym)}
            />
          )}
        </div>
      </main>

      <FooterDisclaimer />

      {/* Slide-out Earnings, Insiders & News Drawer */}
      <ResearchDrawer
        symbol={researchSymbol}
        currentPrice={selectedRowForDrawer?.price ?? chartData?.latestPrice}
        currentRsi={selectedRowForDrawer?.rsi ?? chartData?.latestRsi ?? undefined}
        research={researchData}
        isLoading={isLoadingResearch}
        onClose={() => setResearchSymbol(null)}
      />

      {/* Slide-out Preselected Watchlist & Visual Ticker Picker */}
      <WatchlistDrawer
        open={watchlistOpen}
        activePresetId={activePresetId}
        customSymbols={customSymbols}
        onClose={() => setWatchlistOpen(false)}
        onSelectPreset={handleSelectPreset}
        onApplyCustomSymbols={handleApplyCustomSymbols}
      />

      {/* Crisp Floating Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-4 z-50 rounded-md border border-[#00d4ff]/50 bg-[#080c14]/95 px-3.5 py-2 font-mono text-xs text-[#e6f7ff] shadow-[0_8px_30px_rgba(0,0,0,0.75)] backdrop-blur-md"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}

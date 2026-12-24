'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  playAlertChime,
  requestNotificationPermission,
  sendDesktopAlert,
} from '@/lib/alerts';
import { classifyRsiSignal, computeWilderRsiSeries, round2 } from '@/lib/indicators';
import type {
  ByokCredentials,
  ChartResponse,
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
import { SettingsDrawer } from './SettingsDrawer';
import { TerminalHeader } from './TerminalHeader';
import { TickerStrip } from './TickerStrip';

const ObsidianChart = dynamic(
  () => import('./ObsidianChart').then((m) => m.ObsidianChart),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[540px] items-center justify-center rounded-lg border border-[#1b212d] bg-black font-mono text-xs text-[#6e7b91]">
        Initializing pure-black 30D 2H chart engine…
      </div>
    ),
  }
);

const BYOK_STORAGE_KEY = 'obsidian_byok_v1';

const DEFAULT_FILTERS: FilterState = {
  priceMin: 30,
  priceMax: 200,
  rsiMode: 'touching',
  rsiMin: 28,
  rsiMax: 32,
  minVolume: 0,
  sessionMode: 'rth',
  hideEarningsRisk: false,
  searchQuery: '',
};

function parseInitialFilters(sp: URLSearchParams): FilterState {
  const num = (key: string, fallback: number) => {
    const raw = sp.get(key);
    if (raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const rawMode = sp.get('mode');
  const rsiMode: RsiFilterMode =
    rawMode === 'touching' ||
    rawMode === 'crossed_below' ||
    rawMode === 'crossed_above' ||
    rawMode === 'all_on_deck'
      ? rawMode
      : DEFAULT_FILTERS.rsiMode;

  const sessionMode: SessionMode =
    sp.get('session') === 'ext' ? 'ext' : 'rth';

  return {
    priceMin: Math.max(0, num('minP', DEFAULT_FILTERS.priceMin)),
    priceMax: Math.max(1, num('maxP', DEFAULT_FILTERS.priceMax)),
    rsiMode,
    rsiMin: Math.max(0, Math.min(100, num('rMin', DEFAULT_FILTERS.rsiMin))),
    rsiMax: Math.max(0, Math.min(100, num('rMax', DEFAULT_FILTERS.rsiMax))),
    minVolume: Math.max(0, num('minVol', DEFAULT_FILTERS.minVolume)),
    sessionMode,
    hideEarningsRisk: sp.get('hideEr') === '1',
    searchQuery: '',
  };
}

function buildByokHeaders(byok: ByokCredentials): Record<string, string> {
  const headers: Record<string, string> = {};
  if (byok.alpacaKeyId && byok.alpacaSecretKey) {
    headers['x-byok-alpaca-key'] = byok.alpacaKeyId;
    headers['x-byok-alpaca-secret'] = byok.alpacaSecretKey;
  }
  if (byok.finnhubKey) {
    headers['x-byok-finnhub-key'] = byok.finnhubKey;
  }
  return headers;
}

export function ObsidianTerminalApp() {
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<FilterState>(() =>
    parseInitialFilters(searchParams)
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => searchParams.get('sym')?.trim().toUpperCase() || ''
  );

  // BYOK & custom universe state
  const [byok, setByok] = useState<ByokCredentials>({});
  const [byokLoaded, setByokLoaded] = useState(false);
  const [customSymbols, setCustomSymbols] = useState<string[]>([]);

  // Market data state
  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [liveRowsOverride, setLiveRowsOverride] = useState<ScanRow[] | null>(null);
  const [isScanning, setIsScanning] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);

  const [chartData, setChartData] = useState<ChartResponse | null>(null);
  const [isLoadingChart, setIsLoadingChart] = useState(false);

  // Drawers & alerts
  const [researchSymbol, setResearchSymbol] = useState<string | null>(null);
  const [researchData, setResearchData] = useState<ResearchResponse | null>(null);
  const [isLoadingResearch, setIsLoadingResearch] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [simulatorOn, setSimulatorOn] = useState(false);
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

  // Hydrate optional BYOK keys strictly from browser localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ByokCredentials;
        setByok(parsed || {});
      }
    } catch {
      // Ignore storage restrictions
    } finally {
      setByokLoaded(true);
    }
  }, []);

  // Sync active filters & selected ticker to URL query parameters (Shareable Filter URLs)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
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
  }, [filters, selectedSymbol]);

  // Primary Scanner Fetch
  const fetchScan = useCallback(
    async (forceRefresh = false) => {
      setIsScanning(true);
      setScanError(null);
      try {
        const headers = buildByokHeaders(byok);
        let res: Response;

        if (customSymbols.length > 0) {
          res = await fetch('/api/scan', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...headers,
            },
            body: JSON.stringify({
              session: filters.sessionMode,
              symbols: customSymbols,
            }),
          });
        } else {
          const qs = new URLSearchParams({
            session: filters.sessionMode,
          });
          if (forceRefresh) qs.set('refresh', '1');
          res = await fetch(`/api/scan?${qs.toString()}`, { headers });
        }

        if (!res.ok) {
          throw new Error(`Scanner responded with HTTP ${res.status}`);
        }
        const json = (await res.json()) as ScanResponse;
        setScanData(json);
        setLiveRowsOverride(null);
      } catch (err) {
        console.error('[ObsidianTerminal] scan fetch failed:', err);
        setScanError('Unable to refresh market sweep. Click Rescan to retry.');
      } finally {
        setIsScanning(false);
      }
    },
    [byok, customSymbols, filters.sessionMode]
  );

  // Trigger initial scan once BYOK localStorage has been read (and when session/custom list/BYOK changes)
  useEffect(() => {
    if (!byokLoaded) return;
    fetchScan(false);
  }, [byokLoaded, fetchScan]);

  // Periodic background sweep refresh during active market hours only
  // (pauses automatically when market is closed so zero free-tier quota is wasted overnight/weekends)
  useEffect(() => {
    if (!byokLoaded || !scanData) return;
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
  }, [byokLoaded, scanData, filters.sessionMode, fetchScan]);

  // Stage-2 Live Quote Polling for top-50 On-Deck stocks (every 20s during active market)
  // Shares ONE single batched Alpaca IEX snapshot request across all visitors (3 req/min total)
  // and updates BOTH the scanner table AND the active chart's forming 2H candle + exact Wilder RSI(14).
  useEffect(() => {
    if (!scanData || simulatorOn) return;
    const isLiveMarket =
      scanData.marketStatus.isOpen ||
      (filters.sessionMode === 'ext' &&
        (scanData.marketStatus.phase === 'pre_market' ||
          scanData.marketStatus.phase === 'after_hours'));

    if (!isLiveMarket) return;

    // Keep pollTargets identical across all shared visitors so everyone shares ONE 20s cached IEX call!
    const pollTargets = scanData.onDeckSymbols.slice(0, 50);

    if (pollTargets.length === 0) return;

    const pollQuotes = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const qs = new URLSearchParams({
          symbols: pollTargets.join(','),
        });
        const res = await fetch(`/api/quotes?${qs.toString()}`, {
          headers: buildByokHeaders(byok),
        });
        if (!res.ok) return;
        const patch = (await res.json()) as QuotesResponse;
        const qMap = patch.quotes;
        if (!qMap || Object.keys(qMap).length === 0) return;

        setLiveRowsOverride((prev) => {
          const base = prev ?? scanData.rows;
          return base.map((row) => {
            const q = qMap[row.symbol];
            if (!q || !q.price) return row;
            const pctMove = row.price > 0 ? (q.price - row.price) / row.price : 0;
            const estRsi = round2(
              Math.max(1, Math.min(99, row.rsi + pctMove * 180))
            );
            return {
              ...row,
              price: q.price,
              changePct: q.changePct || row.changePct,
              rsi: estRsi,
              rsiDelta: round2(estRsi - row.prevRsi),
              distanceTo30: round2(estRsi - 30),
              signal: classifyRsiSignal(estRsi, row.prevRsi),
              liveStitched: true,
              quoteSource: q.source,
            };
          });
        });

        // Live-stitch the currently displayed chart's forming 2H candle & exact Wilder RSI(14)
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
  }, [scanData, simulatorOn, filters.sessionMode, selectedSymbol, byok]);

  // Optional Live Tick Simulator (runs smoothly even when markets are closed)
  useEffect(() => {
    if (!simulatorOn || !scanData) {
      if (!simulatorOn) setLiveRowsOverride(null);
      return;
    }

    const tick = setInterval(() => {
      setLiveRowsOverride((prev) => {
        const base = prev ?? scanData.rows;
        return base.map((row) => {
          if (!row.isOnDeck && row.symbol !== selectedSymbol) return row;
          const jitter = (Math.random() - 0.5) * 0.0045;
          const nextPrice = round2(Math.max(1, row.price * (1 + jitter)));
          const rsiStep = jitter * 220 + (30 - row.rsi) * 0.04;
          const nextRsi = round2(Math.max(12, Math.min(85, row.rsi + rsiStep)));
          const nextChangePct =
            row.prevClose > 0
              ? round2(((nextPrice - row.prevClose) / row.prevClose) * 100)
              : row.changePct;
          return {
            ...row,
            price: nextPrice,
            changePct: nextChangePct,
            prevRsi: row.rsi,
            rsi: nextRsi,
            rsiDelta: round2(nextRsi - row.rsi),
            distanceTo30: round2(nextRsi - 30),
            signal: classifyRsiSignal(nextRsi, row.rsi),
            liveStitched: true,
          };
        });
      });

      // Also live-nudge the currently displayed chart's forming candle & Wilder RSI
      setChartData((prevChart) => {
        if (!prevChart || prevChart.bars.length < 16) return prevChart;
        const bars = prevChart.bars.slice();
        const last = { ...bars[bars.length - 1] };
        const pct = (Math.random() - 0.5) * 0.004;
        const nextClose = round2(Math.max(1, last.close * (1 + pct)));
        last.close = nextClose;
        last.high = round2(Math.max(last.high, nextClose));
        last.low = round2(Math.min(last.low, nextClose));
        last.volume = Math.round(last.volume + Math.random() * 12000);
        last.isForming = true;
        bars[bars.length - 1] = last;

        const recomputed = computeWilderRsiSeries(bars, 14);
        const latestSimRsi = recomputed[recomputed.length - 1];
        const nextRsi = prevChart.rsi.slice();
        if (nextRsi.length > 0 && latestSimRsi !== null) {
          nextRsi[nextRsi.length - 1] = {
            time: last.time,
            value: latestSimRsi,
          };
        }

        return {
          ...prevChart,
          bars,
          rsi: nextRsi,
          latestPrice: nextClose,
          changePct:
            prevChart.prevClose > 0
              ? round2(((nextClose - prevChart.prevClose) / prevChart.prevClose) * 100)
              : prevChart.changePct,
          latestRsi: latestSimRsi ?? prevChart.latestRsi,
          liveStitched: true,
        };
      });
    }, 2500);

    return () => clearInterval(tick);
  }, [simulatorOn, scanData, selectedSymbol]);

  const activeRows = useMemo(
    () => liveRowsOverride ?? scanData?.rows ?? [],
    [liveRowsOverride, scanData]
  );

  // Filter rows according to active scanner controls
  const matchingRows = useMemo(() => {
    const q = filters.searchQuery.trim().toUpperCase();
    const rLow = Math.min(filters.rsiMin, filters.rsiMax);
    const rHigh = Math.max(filters.rsiMin, filters.rsiMax);

    return activeRows.filter((row) => {
      if (row.price < filters.priceMin || row.price > filters.priceMax) {
        return false;
      }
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
          return row.rsi >= rLow && row.rsi <= rHigh;
      }
    });
  }, [activeRows, filters]);

  const totalOnDeck = useMemo(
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

  // Auto-select best initial symbol once rows arrive
  useEffect(() => {
    if (selectedSymbol || activeRows.length === 0) return;
    if (matchingRows.length > 0) {
      setSelectedSymbol(matchingRows[0].symbol);
      return;
    }
    // Fallback to nearest $30-$200 equity to RSI 30 so chart is always populated
    const inPrice = activeRows
      .filter((r) => r.price >= filters.priceMin && r.price <= filters.priceMax)
      .sort((a, b) => Math.abs(a.distanceTo30) - Math.abs(b.distanceTo30));
    if (inPrice.length > 0) {
      setSelectedSymbol(inPrice[0].symbol);
    } else {
      setSelectedSymbol(activeRows[0].symbol);
    }
  }, [selectedSymbol, activeRows, matchingRows, filters.priceMin, filters.priceMax]);

  // Alert detector for newly entering RSI-30 touch matches
  useEffect(() => {
    if (!scanData) return;
    const currentSet = new Set(matchingRows.map((r) => r.symbol));
    if (!hasSeededAlertsRef.current) {
      seenMatchesRef.current = currentSet;
      hasSeededAlertsRef.current = true;
      return;
    }

    const newlyEntered = matchingRows.filter(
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
  }, [matchingRows, scanData, audioEnabled, notificationsEnabled, notify]);

  // Load 30D 2H Interactive Chart for selected symbol
  useEffect(() => {
    if (!selectedSymbol || !byokLoaded) return;
    let cancelled = false;
    setIsLoadingChart(true);

    (async () => {
      try {
        const res = await fetch(
          `/api/chart/${encodeURIComponent(selectedSymbol)}?session=${filters.sessionMode}`,
          { headers: buildByokHeaders(byok) }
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
  }, [selectedSymbol, filters.sessionMode, byok, byokLoaded]);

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
          `/api/research/${encodeURIComponent(researchSymbol)}`,
          { headers: buildByokHeaders(byok) }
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
  }, [researchSymbol, byok]);

  // Keyboard ↑ / ↓ navigation across matching scanner rows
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

  const handleToggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      notify('Desktop RSI-30 notifications disabled.');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      setNotificationsEnabled(true);
      notify('Desktop RSI-30 alerts enabled.');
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
      notify('Audio chime enabled for new RSI-30 touches.');
    } else {
      notify('Audio chime muted.');
    }
  };

  const handleShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Copied shareable terminal URL with active filters.');
    } catch {
      notify('Copy link from browser address bar.');
    }
  };

  const handleSaveByok = (nextCreds: ByokCredentials) => {
    setByok(nextCreds);
    try {
      if (
        !nextCreds.alpacaKeyId &&
        !nextCreds.alpacaSecretKey &&
        !nextCreds.finnhubKey
      ) {
        window.localStorage.removeItem(BYOK_STORAGE_KEY);
        notify('Cleared personal BYOK keys — switched back to Shared Feed.');
      } else {
        window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(nextCreds));
        notify('Saved personal BYOK keys in browser localStorage.');
      }
    } catch {
      notify('Updated BYOK keys for this session.');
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
        deepScannedCount={scanData?.deepScannedCount}
        universeSize={scanData?.universeSize ?? 534}
        cacheAgeSec={scanData?.cacheAgeSec ?? 0}
        isScanning={isScanning}
        simulatorOn={simulatorOn}
        audioEnabled={audioEnabled}
        notificationsEnabled={notificationsEnabled}
        usedCustomUniverse={customSymbols.length > 0}
        onRefresh={() => fetchScan(true)}
        onToggleSimulator={() => {
          setSimulatorOn((v) => {
            const next = !v;
            notify(
              next
                ? 'Live Tick Simulator active — forming 2H bars ticking every 2.5s.'
                : 'Tick Simulator stopped — displaying latest market feed.'
            );
            return next;
          });
        }}
        onToggleAudio={handleToggleAudio}
        onToggleNotifications={handleToggleNotifications}
        onShareUrl={handleShareUrl}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <TickerStrip
        matchingRows={matchingRows}
        selectedSymbol={selectedSymbol}
        onSelectSymbol={setSelectedSymbol}
        onNotify={notify}
      />

      <FilterBar
        filters={filters}
        onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
        onJumpToTicker={(sym) => {
          setSelectedSymbol(sym);
          notify(`Charting ${sym} (30D 2H ${filters.sessionMode.toUpperCase()})`);
        }}
        onResetDefaults={() => {
          setFilters(DEFAULT_FILTERS);
          notify('Reset filters to default ($30–$200 · RSI 28–32 · RTH).');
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
            totalOnDeck={totalOnDeck}
            totalEarningsFlagged={totalEarningsFlagged}
            selectedSymbol={selectedSymbol}
            isLoading={isScanning}
            onSelectSymbol={setSelectedSymbol}
            onOpenResearch={(sym) => setResearchSymbol(sym)}
            onShowOnDeck={() =>
              setFilters((prev) => ({ ...prev, rsiMode: 'all_on_deck' }))
            }
          />
        </div>

        {/* Right: Pure #000000 30D 2H Interactive Chart + RSI(14) Sub-Pane */}
        <div className="lg:col-span-7 xl:col-span-7 lg:h-[calc(100vh-235px)] lg:min-h-[560px]">
          <ObsidianChart
            chartData={chartData}
            isLoading={isLoadingChart}
            sessionMode={filters.sessionMode}
            onChangeSessionMode={(mode) =>
              setFilters((prev) => ({ ...prev, sessionMode: mode }))
            }
            onOpenResearch={(sym) => setResearchSymbol(sym)}
          />
        </div>
      </main>

      <FooterDisclaimer />

      {/* Slide-out Ticker Research & Risk Guardrails Drawer */}
      <ResearchDrawer
        symbol={researchSymbol}
        currentPrice={selectedRowForDrawer?.price ?? chartData?.latestPrice}
        currentRsi={selectedRowForDrawer?.rsi ?? chartData?.latestRsi ?? undefined}
        research={researchData}
        isLoading={isLoadingResearch}
        onClose={() => setResearchSymbol(null)}
      />

      {/* Slide-out BYOK & Custom Universe Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        byok={byok}
        customSymbols={customSymbols}
        onClose={() => setSettingsOpen(false)}
        onSaveByok={handleSaveByok}
        onApplyCustomUniverse={(syms) => {
          setCustomSymbols(syms);
          notify(
            syms.length > 0
              ? `Scanning custom universe (${syms.length} symbols)…`
              : 'Switched back to curated S&P 500 + Nasdaq-100 universe.'
          );
        }}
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

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { FileSearch, Layers } from 'lucide-react';
import type { Bar, ChartResponse, IndicatorPoint, SessionMode } from '@/lib/types';

interface OverlayState {
  bb: boolean;
  donchian: boolean;
  vwap: boolean;
}

interface ObsidianChartProps {
  chartData: ChartResponse | null;
  isLoading: boolean;
  sessionMode: SessionMode;
  onChangeSessionMode: (mode: SessionMode) => void;
  onOpenResearch: (symbol: string) => void;
}

interface HudReadout {
  timeLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  rsi: number | null;
  bbUpper?: number;
  bbLower?: number;
  dcUpper?: number;
  dcLower?: number;
  vwap?: number;
}

const etTimestampFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatEtTime(unixSec: number): string {
  return `${etTimestampFormatter.format(new Date(unixSec * 1000))} ET`;
}

function formatCompactVol(vol: number): string {
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
}

function toLineData(points: IndicatorPoint[]) {
  return points.map((p) => ({
    time: p.time as UTCTimestamp,
    value: p.value,
  }));
}

export function ObsidianChart({
  chartData,
  isLoading,
  sessionMode,
  onChangeSessionMode,
  onOpenResearch,
}: ObsidianChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [overlays, setOverlays] = useState<OverlayState>({
    bb: true,
    donchian: false,
    vwap: true,
  });
  const [hoveredHud, setHoveredHud] = useState<HudReadout | null>(null);

  // Build O(1) lookup maps for crisp crosshair readouts
  const lookupMaps = useMemo(() => {
    const barsMap = new Map<number, Bar>();
    const rsiMap = new Map<number, number>();
    const bbUMap = new Map<number, number>();
    const bbLMap = new Map<number, number>();
    const dcUMap = new Map<number, number>();
    const dcLMap = new Map<number, number>();
    const vwapMap = new Map<number, number>();

    if (chartData) {
      for (const b of chartData.bars) barsMap.set(b.time, b);
      for (const p of chartData.rsi) rsiMap.set(p.time, p.value);
      for (const p of chartData.bbUpper) bbUMap.set(p.time, p.value);
      for (const p of chartData.bbLower) bbLMap.set(p.time, p.value);
      for (const p of chartData.donchianUpper) dcUMap.set(p.time, p.value);
      for (const p of chartData.donchianLower) dcLMap.set(p.time, p.value);
      for (const p of chartData.vwap) vwapMap.set(p.time, p.value);
    }
    return { barsMap, rsiMap, bbUMap, bbLMap, dcUMap, dcLMap, vwapMap };
  }, [chartData]);

  const latestHud = useMemo<HudReadout | null>(() => {
    if (!chartData || chartData.bars.length === 0) return null;
    const last = chartData.bars[chartData.bars.length - 1];
    return {
      timeLabel: formatEtTime(last.time),
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
      volume: last.volume,
      rsi: lookupMaps.rsiMap.get(last.time) ?? chartData.latestRsi,
      bbUpper: lookupMaps.bbUMap.get(last.time),
      bbLower: lookupMaps.bbLMap.get(last.time),
      dcUpper: lookupMaps.dcUMap.get(last.time),
      dcLower: lookupMaps.dcLMap.get(last.time),
      vwap: lookupMaps.vwapMap.get(last.time),
    };
  }, [chartData, lookupMaps]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chartData || chartData.bars.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: '#000000' },
        textColor: '#8d99ae',
        fontFamily: 'var(--font-mono), ui-monospace, monospace',
        fontSize: 11,
        panes: {
          separatorColor: '#1b2230',
          separatorHoverColor: '#00d4ff',
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: '#0c1018' },
        horzLines: { color: '#0c1018' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#374760',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#111827',
        },
        horzLine: {
          color: '#374760',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#111827',
        },
      },
      rightPriceScale: {
        borderColor: '#1b2230',
        scaleMargins: { top: 0.08, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#1b2230',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 8,
        tickMarkFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          const d = new Date(time * 1000);
          return new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            month: 'short',
            day: 'numeric',
          }).format(d);
        },
      },
      localization: {
        timeFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          return formatEtTime(time);
        },
      },
    });

    chartRef.current = chart;

    // Pane 0: Candlesticks
    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor: '#00e676',
        downColor: '#ff3b5c',
        borderVisible: false,
        wickUpColor: '#00e676',
        wickDownColor: '#ff3b5c',
        priceLineColor: '#00d4ff',
        priceLineWidth: 1,
        priceLineStyle: LineStyle.Dotted,
      },
      0
    );
    candleSeries.setData(
      chartData.bars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    // Pane 0: Subtle Volume Histogram at bottom
    const volSeries = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
        lastValueVisible: false,
        priceLineVisible: false,
      },
      0
    );
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });
    volSeries.setData(
      chartData.bars.map((b) => ({
        time: b.time as UTCTimestamp,
        value: b.volume,
        color:
          b.close >= b.open
            ? 'rgba(0, 230, 118, 0.22)'
            : 'rgba(255, 59, 92, 0.22)',
      }))
    );

    // Optional Overlays on Pane 0
    if (overlays.bb && chartData.bbUpper.length > 0) {
      const bbUp = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(167, 139, 250, 0.85)',
          lineWidth: 1,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      const bbMid = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(167, 139, 250, 0.45)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      const bbLow = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(167, 139, 250, 0.85)',
          lineWidth: 1,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      bbUp.setData(toLineData(chartData.bbUpper));
      bbMid.setData(toLineData(chartData.bbMiddle));
      bbLow.setData(toLineData(chartData.bbLower));
    }

    if (overlays.donchian && chartData.donchianUpper.length > 0) {
      const dcUp = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(56, 189, 248, 0.8)',
          lineWidth: 1,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      const dcMid = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(56, 189, 248, 0.35)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      const dcLow = chart.addSeries(
        LineSeries,
        {
          color: 'rgba(56, 189, 248, 0.8)',
          lineWidth: 1,
          lastValueVisible: false,
          priceLineVisible: false,
          crosshairMarkerVisible: false,
        },
        0
      );
      dcUp.setData(toLineData(chartData.donchianUpper));
      dcMid.setData(toLineData(chartData.donchianMiddle));
      dcLow.setData(toLineData(chartData.donchianLower));
    }

    if (overlays.vwap && chartData.vwap.length > 0) {
      const vwapSeries = chart.addSeries(
        LineSeries,
        {
          color: '#ffb300',
          lineWidth: 1,
          lastValueVisible: true,
          priceLineVisible: false,
          title: 'VWAP',
          crosshairMarkerVisible: false,
        },
        0
      );
      vwapSeries.setData(toLineData(chartData.vwap));
    }

    // Pane 1: Dedicated Wilder's RSI(14) Sub-Pane
    const rsiSeries: ISeriesApi<'Line'> = chart.addSeries(
      LineSeries,
      {
        color: '#00d4ff',
        lineWidth: 2,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
        lastValueVisible: true,
        priceLineVisible: false,
        title: 'RSI(14)',
        autoscaleInfoProvider: () => ({
          priceRange: { minValue: 12, maxValue: 82 },
        }),
      },
      1
    );
    rsiSeries.setData(toLineData(chartData.rsi));

    // Bright RSI 30 trigger line + 28/32 touch band guides + 70 overbought reference
    rsiSeries.createPriceLine({
      price: 30,
      color: '#00d4ff',
      lineWidth: 2,
      lineStyle: LineStyle.Solid,
      axisLabelVisible: true,
      title: '30',
    });
    rsiSeries.createPriceLine({
      price: 32,
      color: 'rgba(255, 179, 0, 0.32)',
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: false,
      title: '',
    });
    rsiSeries.createPriceLine({
      price: 28,
      color: 'rgba(255, 179, 0, 0.32)',
      lineWidth: 1,
      lineStyle: LineStyle.Dotted,
      axisLabelVisible: false,
      title: '',
    });
    rsiSeries.createPriceLine({
      price: 70,
      color: 'rgba(255, 59, 92, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '70',
    });

    // Set 72% price / 28% RSI pane ratio
    const panes = chart.panes();
    if (panes.length >= 2) {
      panes[0].setStretchFactor(0.72);
      panes[1].setStretchFactor(0.28);
    }

    chart.timeScale().fitContent();

    // Crosshair hover HUD sync
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredHud(null);
        return;
      }
      const ts = param.time;
      const bar = lookupMaps.barsMap.get(ts);
      if (!bar) {
        setHoveredHud(null);
        return;
      }
      setHoveredHud({
        timeLabel: formatEtTime(ts),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        rsi: lookupMaps.rsiMap.get(ts) ?? null,
        bbUpper: lookupMaps.bbUMap.get(ts),
        bbLower: lookupMaps.bbLMap.get(ts),
        dcUpper: lookupMaps.dcUMap.get(ts),
        dcLower: lookupMaps.dcLMap.get(ts),
        vwap: lookupMaps.vwapMap.get(ts),
      });
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [chartData, overlays, lookupMaps]);

  const activeHud = hoveredHud ?? latestHud;
  const chgColor =
    (chartData?.changePct ?? 0) > 0
      ? 'text-[#00e676]'
      : (chartData?.changePct ?? 0) < 0
        ? 'text-[#ff3b5c]'
        : 'text-[#8e9ab0]';

  const latestRsi = chartData?.latestRsi ?? null;
  const rsiBadgeClass =
    latestRsi !== null && latestRsi >= 28 && latestRsi <= 32
      ? 'border-[#00d4ff]/60 bg-[#00d4ff]/15 text-[#00d4ff]'
      : latestRsi !== null && latestRsi < 28
        ? 'border-[#ff3b5c]/60 bg-[#ff3b5c]/15 text-[#ff5c77]'
        : 'border-[#252e40] bg-[#0e121b] text-[#cfd8e6]';

  return (
    <div className="flex h-full min-h-[540px] flex-col overflow-hidden rounded-lg border border-[#1b212d] bg-black">
      {/* Chart Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1b212d] bg-[#080a0f] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-baseline gap-2">
            <h2 className="font-mono text-base font-bold tracking-wider text-white">
              {chartData?.symbol ?? '—'}
            </h2>
            <span className="max-w-[180px] truncate text-xs text-[#8d99ae]">
              {chartData?.name ?? 'Select a ticker'}
            </span>
          </div>

          {chartData ? (
            <>
              <span className="hidden rounded border border-[#1f2634] bg-[#0d1119] px-1.5 py-0.5 font-mono text-[10px] text-[#7c889e] sm:inline">
                {chartData.sector}
              </span>
              <div className="flex items-baseline gap-1.5 font-mono">
                <span className="text-sm font-bold text-white tabular-nums">
                  ${chartData.latestPrice.toFixed(2)}
                </span>
                <span className={`text-xs font-medium tabular-nums ${chgColor}`}>
                  {chartData.changePct > 0 ? '+' : ''}
                  {chartData.changePct.toFixed(2)}%
                </span>
              </div>
              {latestRsi !== null ? (
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${rsiBadgeClass}`}
                >
                  RSI {latestRsi.toFixed(2)}
                </span>
              ) : null}
            </>
          ) : null}
        </div>

        {/* Overlay Toggles & Research Button */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="hidden items-center gap-1 font-mono text-[10px] text-[#5e6a7e] xl:inline-flex">
            <Layers className="h-3 w-3" />
          </span>

          <button
            type="button"
            onClick={() => setOverlays((o) => ({ ...o, bb: !o.bb }))}
            title="Toggle Bollinger Bands (20, 2)"
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              overlays.bb
                ? 'border-[#a78bfa]/60 bg-[#a78bfa]/15 text-[#c4b5fd]'
                : 'border-[#202736] bg-[#0c1018] text-[#6d798f] hover:text-white'
            }`}
          >
            Bollinger
          </button>

          <button
            type="button"
            onClick={() => setOverlays((o) => ({ ...o, donchian: !o.donchian }))}
            title="Toggle 20-period Donchian Channels"
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              overlays.donchian
                ? 'border-[#38bdf8]/60 bg-[#38bdf8]/15 text-[#7dd3fc]'
                : 'border-[#202736] bg-[#0c1018] text-[#6d798f] hover:text-white'
            }`}
          >
            Donchian
          </button>

          <button
            type="button"
            onClick={() => setOverlays((o) => ({ ...o, vwap: !o.vwap }))}
            title="Toggle Session VWAP"
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              overlays.vwap
                ? 'border-[#ffb300]/60 bg-[#ffb300]/15 text-[#ffd54f]'
                : 'border-[#202736] bg-[#0c1018] text-[#6d798f] hover:text-white'
            }`}
          >
            VWAP
          </button>

          <div className="mx-0.5 h-4 w-px bg-[#1b212d]" />

          <button
            type="button"
            onClick={() =>
              onChangeSessionMode(sessionMode === 'rth' ? 'ext' : 'rth')
            }
            title="Switch between Regular Hours (9:30–16:00 ET) and Extended Hours candles"
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              sessionMode === 'ext'
                ? 'border-[#ffb300]/50 bg-[#ffb300]/12 text-[#ffb300]'
                : 'border-[#242c3b] bg-[#0c1018] text-[#cbd5e1] hover:border-[#3c4a64]'
            }`}
          >
            {sessionMode === 'rth' ? 'Regular 2H' : 'Extended 2H'}
          </button>

          {chartData ? (
            <button
              type="button"
              onClick={() => onOpenResearch(chartData.symbol)}
              className="inline-flex items-center gap-1 rounded border border-[#00d4ff]/45 bg-[#00d4ff]/10 px-2 py-1 font-mono text-[10px] font-semibold text-[#00d4ff] transition hover:bg-[#00d4ff]/20"
            >
              <FileSearch className="h-3 w-3" />
              <span>Earnings &amp; Insiders</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Pure #000000 Canvas Wrapper */}
      <div className="relative flex-1 bg-black">
        {/* Live Crosshair OHLCV + Indicator HUD */}
        {activeHud ? (
          <div className="pointer-events-none absolute top-2 left-2.5 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded bg-black/80 px-2 py-1 font-mono text-[10px] backdrop-blur-xs">
            <span className="text-[#8e9ab0]">{activeHud.timeLabel}</span>
            <span className="text-[#94a3b8] tabular-nums">
              O <strong className="text-white">{activeHud.open.toFixed(2)}</strong>
            </span>
            <span className="text-[#94a3b8] tabular-nums">
              H <strong className="text-[#00e676]">{activeHud.high.toFixed(2)}</strong>
            </span>
            <span className="text-[#94a3b8] tabular-nums">
              L <strong className="text-[#ff5c77]">{activeHud.low.toFixed(2)}</strong>
            </span>
            <span className="text-[#94a3b8] tabular-nums">
              C <strong className="text-white">{activeHud.close.toFixed(2)}</strong>
            </span>
            <span className="text-[#94a3b8] tabular-nums">
              V <strong className="text-[#cbd5e1]">{formatCompactVol(activeHud.volume)}</strong>
            </span>
            {activeHud.rsi !== null ? (
              <span className="text-[#00d4ff] tabular-nums">
                RSI(14) <strong>{activeHud.rsi.toFixed(2)}</strong>
              </span>
            ) : null}
            {overlays.vwap && activeHud.vwap !== undefined ? (
              <span className="hidden text-[#ffb300] tabular-nums sm:inline">
                VWAP {activeHud.vwap.toFixed(2)}
              </span>
            ) : null}
            {overlays.bb &&
            activeHud.bbUpper !== undefined &&
            activeHud.bbLower !== undefined ? (
              <span className="hidden text-[#c4b5fd] tabular-nums xl:inline">
                BB {activeHud.bbLower.toFixed(2)}–{activeHud.bbUpper.toFixed(2)}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Loading Overlay */}
        {isLoading ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75">
            <div className="flex items-center gap-2.5 rounded border border-[#1f2736] bg-[#0a0d14] px-3.5 py-2 font-mono text-xs text-[#00d4ff]">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#1f2937] border-t-[#00d4ff]" />
              <span>Loading 30D 2H chart…</span>
            </div>
          </div>
        ) : null}

        <div
          ref={containerRef}
          className="h-full min-h-[480px] w-full bg-black"
          data-testid="obsidian-chart-canvas"
        />
      </div>
    </div>
  );
}

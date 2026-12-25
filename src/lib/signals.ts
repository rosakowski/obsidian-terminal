import { getPresetById } from './presets';
import { getCachedChart, getCachedScan } from './scanner-service';
import { formatCompactUsd, SITE_NAME, SITE_URL } from './site';
import type {
  ChartResponse,
  MarketStatus,
  ResearchResponse,
  ScanResponse,
  ScanRow,
  SessionMode,
} from './types';

export type AlertCategory =
  | 'crossed_above_30'
  | 'crossed_below_30'
  | 'touching_30'
  | 'insider_oversold';

export type AlertPriority = 'high' | 'medium' | 'watch';

export interface ActionableAlert {
  /** Stable deduplication key per ticker, signal category, and 2H bar timestamp */
  alertId: string;
  priority: AlertPriority;
  category: AlertCategory;
  symbol: string;
  name: string;
  sector: string;
  price: number;
  changePct: number;
  rsi: number;
  prevRsi: number;
  rsiDelta: number;
  signal: ScanRow['signal'];
  erWithin7d: boolean;
  earningsDate: string | null;
  earningsDaysAway: number | null;
  insiderBuys: number | null;
  insiderSells: number | null;
  insiderNetUsd: number | null;
  avgVolume: number;
  lastBarTimeIso: string;
  actionHint: string;
  tickerUrl: string;
  chartApiUrl: string;
  researchApiUrl: string;
}

export interface CompactTarget {
  symbol: string;
  name: string;
  price: number;
  changePct: number;
  rsi: number;
  prevRsi: number;
  signal: ScanRow['signal'];
  erWithin7d: boolean;
  insiderBuys: number | null;
  insiderSells: number | null;
  insiderNetUsd: number | null;
  tickerUrl: string;
}

export interface SignalsPayload {
  site: string;
  url: string;
  indicatorDefinition: string;
  generatedAt: string;
  cacheAgeSec: number;
  sessionMode: SessionMode;
  filters: {
    preset: string;
    minP: number;
    maxP: number;
    skipEr: boolean;
  };
  marketStatus: MarketStatus;
  pollRecommendation: {
    recommendedIntervalSec: number;
    reason: string;
    deduplicationHint: string;
  };
  summary: string;
  counts: {
    universeScanned: number;
    matchingPriceBand: number;
    actionableAlerts: number;
    crossedAbove30: number;
    crossedBelow30: number;
    touching30: number;
    near30OnDeck: number;
  };
  actionableAlerts: ActionableAlert[];
  topTargets: CompactTarget[];
  tickers: string[];
  endpoints: {
    mcp: string;
    signalsJson: string;
    signalsMarkdown: string;
    signalsHtml: string;
    tickersText: string;
    rssFeed: string;
    openApi: string;
    docs: string;
  };
}

function buildAlertFromRow(
  row: ScanRow,
  category: AlertCategory,
  priority: AlertPriority
): ActionableAlert {
  const ins = row.insiderSummary;
  const insiderBuys = ins?.status === 'ready' ? ins.buysCount : null;
  const insiderSells = ins?.status === 'ready' ? ins.sellsCount : null;
  const insiderNetUsd = ins?.status === 'ready' ? ins.netValue : null;

  const erNote = row.erWithin7d
    ? ` CAUTION: Earnings in ${row.earnings?.daysAway}d (${row.earnings?.date}) — high gap risk.`
    : '';
  const insNote =
    insiderNetUsd && insiderNetUsd > 500_000
      ? ` Notable 6M insider buying (${insiderBuys}B/${insiderSells}S, ${formatCompactUsd(insiderNetUsd)}).`
      : '';

  let actionHint = '';
  if (category === 'crossed_above_30') {
    actionHint = `Confirmed oversold reversal: 2H Wilder RSI(14) crossed UP above 30 (${row.prevRsi.toFixed(1)} → ${row.rsi.toFixed(1)}) at $${row.price.toFixed(2)}.${insNote}${erNote}`;
  } else if (category === 'crossed_below_30') {
    actionHint = `Fresh oversold breakdown: 2H Wilder RSI(14) crossed DOWN below 30 (${row.prevRsi.toFixed(1)} → ${row.rsi.toFixed(1)}) at $${row.price.toFixed(2)}. Watch for stabilization before entry.${insNote}${erNote}`;
  } else if (category === 'touching_30') {
    actionHint = `In RSI-30 touch zone (RSI ${row.rsi.toFixed(2)}, prev ${row.prevRsi.toFixed(2)}) at $${row.price.toFixed(2)}.${insNote}${erNote}`;
  } else {
    actionHint = `Oversold watch (RSI ${row.rsi.toFixed(2)}) with heavy 6M open-market insider accumulation (${insiderBuys}B/${insiderSells}S, ${formatCompactUsd(insiderNetUsd ?? 0)}).${erNote}`;
  }

  return {
    alertId: `${row.symbol}:${category}:${row.lastBarTime}`,
    priority,
    category,
    symbol: row.symbol,
    name: row.name,
    sector: row.sector,
    price: row.price,
    changePct: row.changePct,
    rsi: row.rsi,
    prevRsi: row.prevRsi,
    rsiDelta: row.rsiDelta,
    signal: row.signal,
    erWithin7d: row.erWithin7d,
    earningsDate: row.earnings?.date ?? null,
    earningsDaysAway: row.earnings?.daysAway ?? null,
    insiderBuys,
    insiderSells,
    insiderNetUsd,
    avgVolume: row.avgVolume,
    lastBarTimeIso: new Date(row.lastBarTime * 1000).toISOString(),
    actionHint,
    tickerUrl: `${SITE_URL}/ticker/${row.symbol}`,
    chartApiUrl: `${SITE_URL}/api/chart/${row.symbol}?session=rth`,
    researchApiUrl: `${SITE_URL}/api/research/${row.symbol}`,
  };
}

export function buildSignalsPayload(
  scan: ScanResponse,
  opts: {
    presetId?: string;
    minP?: number;
    maxP?: number;
    skipEr?: boolean;
  } = {}
): SignalsPayload {
  const minP = opts.minP ?? 30;
  const maxP = opts.maxP ?? 200;
  const skipEr = Boolean(opts.skipEr);
  const presetId = opts.presetId || 'all';

  const matching = scan.rows.filter((r) => {
    if (r.price < minP || r.price > maxP) return false;
    if (skipEr && r.erWithin7d) return false;
    return true;
  });

  const alerts: ActionableAlert[] = [];
  const alertedSymbols = new Set<string>();

  for (const row of matching) {
    if (row.signal === 'crossed_above') {
      alerts.push(buildAlertFromRow(row, 'crossed_above_30', row.erWithin7d ? 'medium' : 'high'));
      alertedSymbols.add(row.symbol);
    } else if (row.signal === 'crossed_below') {
      alerts.push(buildAlertFromRow(row, 'crossed_below_30', 'high'));
      alertedSymbols.add(row.symbol);
    } else if (row.signal === 'touching') {
      alerts.push(buildAlertFromRow(row, 'touching_30', 'medium'));
      alertedSymbols.add(row.symbol);
    }
  }

  // Also flag near-30 equities (RSI < 40) with significant net insider buying (>= $500k)
  for (const row of matching) {
    if (alertedSymbols.has(row.symbol)) continue;
    const ins = row.insiderSummary;
    if (
      row.rsi < 40 &&
      ins?.status === 'ready' &&
      ins.buysCount > 0 &&
      ins.netValue >= 500_000
    ) {
      alerts.push(buildAlertFromRow(row, 'insider_oversold', 'watch'));
      alertedSymbols.add(row.symbol);
    }
  }

  const priorityOrder: Record<AlertPriority, number> = { high: 0, medium: 1, watch: 2 };
  alerts.sort(
    (a, b) =>
      priorityOrder[a.priority] - priorityOrder[b.priority] ||
      Math.abs(a.rsi - 30) - Math.abs(b.rsi - 30)
  );

  const crossedAbove30 = matching.filter((r) => r.signal === 'crossed_above').length;
  const crossedBelow30 = matching.filter((r) => r.signal === 'crossed_below').length;
  const touching30 = matching.filter((r) => r.signal === 'touching').length;
  const near30OnDeck = matching.filter((r) => r.rsi >= 22 && r.rsi <= 38).length;

  const isLiveSession =
    scan.marketStatus.isOpen ||
    (scan.sessionMode === 'ext' &&
      (scan.marketStatus.phase === 'pre_market' ||
        scan.marketStatus.phase === 'after_hours'));

  const pollRecommendation = isLiveSession
    ? {
        recommendedIntervalSec: 120,
        reason: 'US equity market session is active; server cache refreshes every 2 minutes.',
        deduplicationHint:
          'Track seen alertId strings across polls and notify the user only when a new alertId appears.',
      }
    : {
        recommendedIntervalSec: 1800,
        reason: `Market is currently closed (${scan.marketStatus.label}). Poll every 30 minutes or resume at next market open.`,
        deduplicationHint:
          'Track seen alertId strings across polls so you do not send duplicate alerts while markets are closed.',
      };

  const topHeadlineList = alerts
    .slice(0, 4)
    .map((a) => `${a.symbol} ($${a.price.toFixed(2)}, RSI ${a.rsi.toFixed(2)}, ${a.category})`)
    .join('; ');

  const summary =
    alerts.length > 0
      ? `${alerts.length} actionable RSI-30 alert${alerts.length === 1 ? '' : 's'} across ${scan.scannedCount} US equities ($${minP}–$${maxP}): ${topHeadlineList}.`
      : `No stocks strictly touching or crossing RSI 30 right now across ${scan.scannedCount} scanned US equities ($${minP}–$${maxP}). Closest on-deck targets: ${matching
          .slice(0, 4)
          .map((r) => `${r.symbol} ($${r.price.toFixed(2)}, RSI ${r.rsi.toFixed(2)})`)
          .join(', ')}.`;

  return {
    site: SITE_NAME,
    url: `${SITE_URL}/`,
    indicatorDefinition:
      '14-period Wilder smoothed RSI(14) computed on 30-day 2-hour consolidated SIP candlesticks (NYSE Regular Trading Hours 9:30–16:00 ET by default), scanning for liquid US equities touching or crossing the 30 oversold line.',
    generatedAt: scan.cachedAt,
    cacheAgeSec: scan.cacheAgeSec,
    sessionMode: scan.sessionMode,
    filters: {
      preset: presetId,
      minP,
      maxP,
      skipEr,
    },
    marketStatus: scan.marketStatus,
    pollRecommendation,
    summary,
    counts: {
      universeScanned: scan.scannedCount,
      matchingPriceBand: matching.length,
      actionableAlerts: alerts.length,
      crossedAbove30,
      crossedBelow30,
      touching30,
      near30OnDeck,
    },
    actionableAlerts: alerts,
    topTargets: matching.slice(0, 15).map((r) => ({
      symbol: r.symbol,
      name: r.name,
      price: r.price,
      changePct: r.changePct,
      rsi: r.rsi,
      prevRsi: r.prevRsi,
      signal: r.signal,
      erWithin7d: r.erWithin7d,
      insiderBuys: r.insiderSummary?.status === 'ready' ? r.insiderSummary.buysCount : null,
      insiderSells: r.insiderSummary?.status === 'ready' ? r.insiderSummary.sellsCount : null,
      insiderNetUsd: r.insiderSummary?.status === 'ready' ? r.insiderSummary.netValue : null,
      tickerUrl: `${SITE_URL}/ticker/${r.symbol}`,
    })),
    tickers: matching.map((r) => r.symbol),
    endpoints: {
      mcp: `${SITE_URL}/mcp`,
      signalsJson: `${SITE_URL}/api/signals`,
      signalsMarkdown: `${SITE_URL}/api/signals?format=markdown`,
      signalsHtml: `${SITE_URL}/signals`,
      tickersText: `${SITE_URL}/api/tickers`,
      rssFeed: `${SITE_URL}/feed.xml`,
      openApi: `${SITE_URL}/openapi.json`,
      docs: `${SITE_URL}/docs`,
    },
  };
}

export async function getLiveSignals(opts: {
  preset?: string | null;
  sessionMode?: SessionMode;
  minP?: number;
  maxP?: number;
  skipEr?: boolean;
} = {}): Promise<SignalsPayload> {
  const preset = getPresetById(opts.preset);
  const sessionMode: SessionMode = opts.sessionMode === 'ext' ? 'ext' : 'rth';
  const minP = Math.max(0, opts.minP ?? (preset.defaultAllPrices ? 0 : 30));
  const maxP = Math.max(minP + 1, opts.maxP ?? (preset.defaultAllPrices ? 2000 : 200));

  const scan = await getCachedScan({
    symbols: preset.symbols,
    sessionMode,
    minP,
    maxP,
  });

  return buildSignalsPayload(scan, {
    presetId: preset.id,
    minP,
    maxP,
    skipEr: opts.skipEr,
  });
}

export function renderChartSummaryMarkdown(
  chart: ChartResponse,
  research?: ResearchResponse | null
): string {
  const lastBar = chart.bars[chart.bars.length - 1];
  const lastVwap = chart.vwap[chart.vwap.length - 1]?.value;
  const lastBbLo = chart.bbLower[chart.bbLower.length - 1]?.value;
  const lastBbMid = chart.bbMiddle[chart.bbMiddle.length - 1]?.value;
  const lastBbUp = chart.bbUpper[chart.bbUpper.length - 1]?.value;
  const lastDcLo = chart.donchianLower[chart.donchianLower.length - 1]?.value;
  const lastDcUp = chart.donchianUpper[chart.donchianUpper.length - 1]?.value;
  const high30d = chart.bars.length > 0 ? Math.max(...chart.bars.map((b) => b.high)) : null;
  const low30d = chart.bars.length > 0 ? Math.min(...chart.bars.map((b) => b.low)) : null;

  const lines: string[] = [
    `# ${chart.symbol} (${chart.name}) — Live 30-Day 2-Hour Wilder RSI(14) Snapshot`,
    '',
    `> **Indicator:** 14-period Wilder smoothed RSI(14) on 30-day 2-hour candlesticks (${chart.sessionMode === 'ext' ? 'Extended Hours 4:00–20:00 ET' : 'Regular Trading Hours 9:30–16:00 ET'}), tracking touches and crosses of the 30 oversold line.`,
    '',
    `- **Market Status:** ${chart.marketStatus.label}`,
    `- **Latest Price:** $${chart.latestPrice.toFixed(2)} (${chart.changePct >= 0 ? '+' : ''}${chart.changePct.toFixed(2)}% vs prior close $${chart.prevClose.toFixed(2)})`,
    `- **2H Wilder RSI(14):** **${chart.latestRsi !== null ? chart.latestRsi.toFixed(2) : 'N/A'}** (previous 2H bar: ${chart.prevRsi !== null ? chart.prevRsi.toFixed(2) : 'N/A'})`,
  ];

  if (lastBar) {
    lines.push(
      `- **Latest 2H Bar OHLCV:** Open $${lastBar.open.toFixed(2)}, High $${lastBar.high.toFixed(2)}, Low $${lastBar.low.toFixed(2)}, Close $${lastBar.close.toFixed(2)}, Vol ${lastBar.volume.toLocaleString()}`
    );
  }
  if (low30d !== null && high30d !== null) {
    lines.push(`- **30-Day 2H Range:** $${low30d.toFixed(2)} – $${high30d.toFixed(2)}`);
  }
  if (lastVwap !== undefined) {
    lines.push(`- **Session VWAP:** $${lastVwap.toFixed(2)}`);
  }
  if (lastBbLo !== undefined && lastBbMid !== undefined && lastBbUp !== undefined) {
    lines.push(
      `- **Bollinger Bands (20, 2):** Lower $${lastBbLo.toFixed(2)} | Middle $${lastBbMid.toFixed(2)} | Upper $${lastBbUp.toFixed(2)}`
    );
  }
  if (lastDcLo !== undefined && lastDcUp !== undefined) {
    lines.push(`- **Donchian Channels (20):** Lower $${lastDcLo.toFixed(2)} | Upper $${lastDcUp.toFixed(2)}`);
  }
  lines.push(`- **20-Day Avg Volume:** ${chart.avgVolume.toLocaleString()}`);
  lines.push(`- **Data Updated:** ${chart.cachedAt}`);

  if (research) {
    lines.push('', '## Catalysts, Earnings & SEC Form 4 Insiders');
    if (research.earnings) {
      lines.push(
        `- **Next Earnings:** ${research.earnings.date} (in ${research.earnings.daysAway}d)${research.erWithin7d ? ' — **EARNINGS RISK (< 7d)**' : ''}`
      );
    } else {
      lines.push('- **Next Earnings:** None scheduled in immediate window');
    }
    if (research.metrics.week52Low && research.metrics.week52High) {
      lines.push(
        `- **52-Week Range:** $${research.metrics.week52Low.toFixed(2)} – $${research.metrics.week52High.toFixed(2)}${research.metrics.peRatio ? ` · P/E ${research.metrics.peRatio.toFixed(1)}x` : ''}${research.metrics.beta ? ` · Beta ${research.metrics.beta.toFixed(2)}` : ''}`
      );
    }
    const netVal = research.insiders.buyValue - research.insiders.sellValue;
    lines.push(
      `- **SEC Form 4 Insiders (Trailing 6M Open-Market):** ${research.insiders.buysCount} Buys (${formatCompactUsd(research.insiders.buyValue)}) / ${research.insiders.sellsCount} Sells (${formatCompactUsd(-research.insiders.sellValue)}) · Net ${formatCompactUsd(netVal)}`
    );
    if (research.news.length > 0) {
      lines.push('', '### Latest Headlines');
      for (const n of research.news.slice(0, 4)) {
        lines.push(`- [${n.headline}](${n.url}) (${n.source})`);
      }
    }
  }

  lines.push(
    '',
    '## Machine-Readable Endpoints',
    `- Live Chart JSON: ${SITE_URL}/api/chart/${chart.symbol}?session=${chart.sessionMode}`,
    `- Research JSON: ${SITE_URL}/api/research/${chart.symbol}`,
    `- Actionable Signals Feed: ${SITE_URL}/api/signals`,
    `- MCP Server: ${SITE_URL}/mcp`
  );

  return lines.join('\n');
}

export function renderSignalsMarkdown(
  signals: SignalsPayload,
  focusChart?: ChartResponse | null
): string {
  const lines: string[] = [];

  if (focusChart) {
    lines.push(renderChartSummaryMarkdown(focusChart, null), '', '---', '');
  }

  lines.push(
    `# ${SITE_NAME} — Live 30D 2H Wilder RSI(14) Actionable Signals`,
    '',
    `> ${signals.summary}`,
    '',
    `- **Market Status:** ${signals.marketStatus.label}`,
    `- **Updated:** ${signals.generatedAt} (cache age: ${signals.cacheAgeSec}s)`,
    `- **Recommended Agent Poll Interval:** every ${signals.pollRecommendation.recommendedIntervalSec}s (${signals.pollRecommendation.reason})`,
    `- **Deduplication Rule:** ${signals.pollRecommendation.deduplicationHint}`,
    `- **Universe Scanned:** ${signals.counts.universeScanned} liquid US equities (filter: $${signals.filters.minP}–$${signals.filters.maxP}, preset: \`${signals.filters.preset}\`)`,
    ''
  );

  lines.push('## Actionable Alerts (RSI-30 Touches, Crosses & Heavy Insider Oversold)', '');
  if (signals.actionableAlerts.length === 0) {
    lines.push('_No stocks are strictly touching or crossing RSI 30 right now._', '');
  } else {
    lines.push(
      '| Priority | Symbol | Price | Chg % | 2H RSI(14) | Prev RSI | Category | ER < 7d | 6M Insiders | Alert ID |',
      '| :--- | :--- | ---: | ---: | ---: | ---: | :--- | :--- | :--- | :--- |'
    );
    for (const a of signals.actionableAlerts) {
      const insStr =
        a.insiderBuys !== null
          ? `${a.insiderBuys}B/${a.insiderSells}S (${formatCompactUsd(a.insiderNetUsd ?? 0)})`
          : '—';
      lines.push(
        `| ${a.priority.toUpperCase()} | [${a.symbol}](${a.tickerUrl}) | $${a.price.toFixed(2)} | ${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}% | ${a.rsi.toFixed(2)} | ${a.prevRsi.toFixed(2)} | ${a.category} | ${a.erWithin7d ? `YES (${a.earningsDate})` : 'No'} | ${insStr} | \`${a.alertId}\` |`
      );
    }
    lines.push('');
    for (const a of signals.actionableAlerts.slice(0, 6)) {
      lines.push(`- **${a.symbol}**: ${a.actionHint}`);
    }
    lines.push('');
  }

  lines.push('## Closest US Equities to Wilder RSI(14) = 30', '');
  lines.push(
    '| Symbol | Name | Price | Chg % | 2H RSI(14) | Signal | ER < 7d |',
    '| :--- | :--- | ---: | ---: | ---: | :--- | :--- |'
  );
  for (const t of signals.topTargets) {
    lines.push(
      `| [${t.symbol}](${t.tickerUrl}) | ${t.name} | $${t.price.toFixed(2)} | ${t.changePct >= 0 ? '+' : ''}${t.changePct.toFixed(2)}% | ${t.rsi.toFixed(2)} | ${t.signal} | ${t.erWithin7d ? 'YES' : 'No'} |`
    );
  }

  lines.push(
    '',
    '## Plain Ticker List',
    '',
    '```text',
    signals.tickers.join(', '),
    '```',
    '',
    '## Autonomous Agent & Polling Endpoints (Zero-Auth, $0 Free)',
    `- **MCP Server (Streamable HTTP JSON-RPC):** ${signals.endpoints.mcp}`,
    `- **Actionable Signals JSON:** ${signals.endpoints.signalsJson}`,
    `- **Actionable Signals Markdown:** ${signals.endpoints.signalsMarkdown}`,
    `- **Zero-JS HTML Reader Page:** ${signals.endpoints.signalsHtml}`,
    `- **Live RSS 2.0 Alert Feed:** ${signals.endpoints.rssFeed}`,
    `- **Plain-Text Tickers Only:** ${signals.endpoints.tickersText}`,
    `- **OpenAPI 3.1 Spec:** ${signals.endpoints.openApi}`,
    `- **Agent Setup Guide:** ${signals.endpoints.docs}`,
    `- **Full Index:** ${SITE_URL}/llms.txt`
  );

  return lines.join('\n');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function renderSignalsRssXml(signals: SignalsPayload): string {
  const pubDate = new Date(signals.generatedAt).toUTCString();
  const itemsXml = signals.actionableAlerts
    .map((a) => {
      const title = `[${a.priority.toUpperCase()}] ${a.symbol} $${a.price.toFixed(2)} · 2H RSI(14) ${a.rsi.toFixed(2)} (${a.category})`;
      const itemDate = new Date(a.lastBarTimeIso).toUTCString();
      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(a.tickerUrl)}</link>
      <guid isPermaLink="false">${escapeXml(a.alertId)}</guid>
      <pubDate>${escapeXml(itemDate)}</pubDate>
      <category>${escapeXml(a.category)}</category>
      <description>${escapeXml(a.actionHint)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_NAME)} — Live 30D 2H RSI-30 Actionable Alerts</title>
    <link>${escapeXml(SITE_URL)}/signals</link>
    <atom:link href="${escapeXml(SITE_URL)}/feed.xml" rel="self" type="application/rss+xml" />
    <description>${escapeXml(signals.indicatorDefinition)}</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(pubDate)}</lastBuildDate>
    <ttl>${Math.max(2, Math.round(signals.pollRecommendation.recommendedIntervalSec / 60))}</ttl>
${itemsXml}
  </channel>
</rss>`;
}

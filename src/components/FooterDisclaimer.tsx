export function FooterDisclaimer() {
  return (
    <footer className="border-t border-[#161c27] bg-[#05070b] px-4 py-4 text-[11px] text-[#6d798f]">
      <div className="mx-auto flex max-w-[1920px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p className="font-mono text-[#94a2b8]">
            <strong className="text-white">How Obsidian Terminal Works ($0 Architecture):</strong>{' '}
            Batched Alpaca Consolidated SIP historical bars (16-min delayed) warmed over 38 days for exact Wilder&apos;s RSI(14) parity + live IEX/Finnhub forming-candle stitching + Finnhub earnings &amp; SEC Form 4 guardrails + keyless SEC EDGAR filings.
          </p>
          <p>
            Informational &amp; educational market scanner only — not financial advice. Market data is provided on a best-effort basis via free-tier APIs and may experience slight latency or differences versus brokerage feeds. Verify prices and earnings dates before trading.
          </p>
        </div>
        <div className="shrink-0 font-mono text-[10px] text-[#566175]">
          OBSIDIAN TERMINAL · 30D 2H RSI-30
        </div>
      </div>
    </footer>
  );
}

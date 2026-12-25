export function FooterDisclaimer() {
  return (
    <footer className="border-t border-[#161c27] bg-[#05070b] px-4 py-3 text-[11px] text-[#6d798f]">
      <div className="mx-auto flex max-w-[1920px] flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <p>
          Informational market scanner only — not investment or financial advice. Verify live quotes, fills, and earnings dates with your brokerage before placing trades.
        </p>
        <div className="shrink-0 font-mono text-[10px] text-[#566175]">
          OBSIDIAN TERMINAL · 30D 2H RSI(14)
        </div>
      </div>
    </footer>
  );
}

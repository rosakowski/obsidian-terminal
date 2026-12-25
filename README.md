# Obsidian Terminal — 30-Day 2-Hour Wilder RSI(14) Stock Scanner

Live, dark-mode (`#000000` chart canvas) US equities scanner tracking **520 liquid S&P 500, Nasdaq-100, and major ETF symbols** priced between `$30` and `$200` that are approaching, touching, or crossing the **30 oversold line** on **14-period Wilder RSI(14)** using **30-day 2-hour consolidated SIP candlesticks**.

- **Live Shared Terminal:** [https://obsidian-terminal-swart.vercel.app](https://obsidian-terminal-swart.vercel.app)
- **Public MCP Server (Zero Auth):** `https://obsidian-terminal-swart.vercel.app/mcp`
- **Autonomous Agent Polling Feed:** `https://obsidian-terminal-swart.vercel.app/api/signals`
- **Agent & API Guide:** [https://obsidian-terminal-swart.vercel.app/docs](https://obsidian-terminal-swart.vercel.app/docs)

---

## Zero-Key Fork & Deploy (Works Live Out of the Box!)

You do **not** need to sign up for Alpaca or Finnhub API keys to fork, customize, and deploy your own version of Obsidian Terminal!

When `APCA_API_KEY_ID`, `APCA_API_SECRET_KEY`, and `FINNHUB_API_KEY` are not set, your fork **automatically proxies live cached market data, 20-second quotes, 30D 2H charts, earnings dates, SEC Form 4 insider buys/sells, and news** safely through the shared production server (`https://obsidian-terminal-swart.vercel.app`) — with zero secrets needed in `.env.local` or Vercel.

### Quickstart (Local or Vercel Hobby — `$0/month`)
1. **Fork** this repository (`rosakowski/obsidian-terminal`) to your own GitHub account.
2. **Deploy to Vercel (Free Hobby Plan):** Import your forked repository in Vercel and click **Deploy** — **no environment variables required**.
3. **Run Locally:**
   ```bash
   npm install
   npm run dev
   ```
   Open `http://localhost:3000` — live data streams automatically!

### Optional: Use Your Own Free API Keys Later
Whenever you want your own dedicated upstream quotas (`200 req/min` Alpaca + `60 req/min` Finnhub), add these three free keys to `.env.local` (locally) or your Vercel Project **Settings → Environment Variables** (never commit `.env.local`):

```bash
APCA_API_KEY_ID=your_alpaca_paper_key_id
APCA_API_SECRET_KEY=your_alpaca_paper_secret_key
FINNHUB_API_KEY=your_finnhub_free_api_key
```

As soon as those environment variables are present, the app automatically switches from the shared upstream proxy to direct Alpaca SIP + Finnhub calls.

---

## Key Files to Customize (For Antigravity / AI Coding Agents)

| Area | File(s) | What You Can Customize |
| :--- | :--- | :--- |
| **Main Workspace & Default Filters** | `src/components/ObsidianTerminalApp.tsx`, `src/components/FilterBar.tsx` | Default `$30–$200` price band, RSI `28–32` touch zone, default tab (`Closest to 30`), sound & desktop alerts |
| **Scanner Table & Columns** | `src/components/ScannerTable.tsx` | Sorting, columns (Price, Chg%, RSI(14), Signal, 6M Insiders, Avg Vol, Earnings Warning badges) |
| **Interactive `#000000` Chart** | `src/components/ObsidianChart.tsx` | TradingView `lightweight-charts` candlestick styling, Bollinger Bands (20,2), Donchian (20), VWAP, RSI(14) sub-pane |
| **Watchlists & 520-Stock Universe** | `src/lib/presets.ts`, `src/lib/universe.ts` | Add custom sector watchlists, favorite stocks, or ETF lists |
| **Research Drawer (Earnings & Insiders)** | `src/components/ResearchDrawer.tsx` | Earnings dates, SEC Form 4 open-market Buys vs. Sells, 52W range, P/E, Beta, news & SEC EDGAR filings |
| **Live Data & Zero-Key Proxy** | `src/lib/scanner-service.ts`, `src/lib/upstream-proxy.ts` | Two-stage 520-ticker SIP funnel, Wilder RSI(14) math, caching, and zero-key upstream fallback |
| **Autonomous Agent / MCP / Alerts** | `src/lib/signals.ts`, `src/app/mcp/route.ts`, `src/app/api/signals/route.ts`, `src/app/feed.xml/route.ts` | Deduplicated `alertId` rules, custom alert priorities, MCP tools, RSS feed, and Markdown output |

---

*Informational market scanner only — not financial or investment advice.*

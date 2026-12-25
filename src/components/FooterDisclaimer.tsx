import Link from 'next/link';
import { REPO_URL } from '@/lib/site';

export function FooterDisclaimer() {
  return (
    <footer className="border-t border-[#161c27] bg-[#05070b] px-4 py-3 text-[11px] text-[#6d798f]">
      <div className="mx-auto flex max-w-[1920px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          Informational market scanner only — not investment or financial advice. Verify live quotes, fills, and earnings dates with your brokerage before placing trades.
        </p>
        <nav
          aria-label="Agent API and site links"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[#8391a8]"
        >
          <Link href="/docs" className="text-[#00d4ff] hover:underline">
            Agent API &amp; Docs
          </Link>
          <Link href="/signals" className="hover:text-white hover:underline">
            Live Signals
          </Link>
          <a href="/mcp" className="hover:text-white hover:underline">
            MCP
          </a>
          <a href="/openapi.json" className="hover:text-white hover:underline">
            OpenAPI
          </a>
          <a href="/feed.xml" className="hover:text-white hover:underline">
            RSS
          </a>
          <Link href="/about" className="hover:text-white hover:underline">
            About
          </Link>
          <Link href="/privacy" className="hover:text-white hover:underline">
            Privacy
          </Link>
          <Link href="/contact" className="hover:text-white hover:underline">
            Contact
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white hover:underline"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}

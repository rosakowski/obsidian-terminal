import type { Metadata } from 'next';
import Link from 'next/link';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: `Contact & Support | ${SITE_NAME}`,
  description:
    'Contact Obsidian Terminal maintainers, report bugs, inspect live API status, or access agent documentation and open-source code.',
  alternates: { canonical: `${SITE_URL}/contact` },
};

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href="/" className="text-[#00d4ff] hover:underline">← Scanner</Link>
        <span>·</span>
        <Link href="/docs" className="hover:text-white hover:underline">API &amp; Agent Docs</Link>
        <span>·</span>
        <Link href="/about" className="hover:text-white hover:underline">About</Link>
      </nav>
      <h1 className="font-mono text-2xl font-bold text-white">Contact &amp; Support</h1>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#c8d3e3]">
        <p>
          <strong>{SITE_NAME}</strong> is an open-source, $0-cost stock market scanner and
          autonomous AI agent data provider maintained in the public repository below.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Issue Tracker &amp; Feedback:</strong>{' '}
            <a href={`${REPO_URL}/issues`} className="text-[#00d4ff] hover:underline">
              {REPO_URL}/issues
            </a>
          </li>
          <li>
            <strong>Source Code Repository:</strong>{' '}
            <a href={REPO_URL} className="text-[#00d4ff] hover:underline">
              {REPO_URL}
            </a>
          </li>
          <li>
            <strong>Agent &amp; Gemini Setup Documentation:</strong>{' '}
            <Link href="/docs" className="text-[#00d4ff] hover:underline">
              {SITE_URL}/docs
            </Link>
          </li>
          <li>
            <strong>Public MCP Server &amp; OpenAPI Spec:</strong>{' '}
            <a href="/mcp" className="text-[#00d4ff] hover:underline">/mcp</a> ·{' '}
            <a href="/openapi.json" className="text-[#00d4ff] hover:underline">/openapi.json</a>
          </li>
          <li>
            <strong>Live Health &amp; Market Clock Endpoint:</strong>{' '}
            <a href="/api/status" className="text-[#00d4ff] hover:underline">/api/status</a>
          </li>
        </ul>
        <p className="text-xs text-[#8e9ab0]">
          Please do not submit brokerage credentials, API keys, or personal account data in public
          issues. Market data is provided for informational purposes only.
        </p>
      </div>
    </main>
  );
}

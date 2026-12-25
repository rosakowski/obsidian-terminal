import type { Metadata } from 'next';
import Link from 'next/link';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: `Privacy Policy | ${SITE_NAME}`,
  description:
    'Obsidian Terminal is a read-only public stock scanner that requires no accounts, collects no personal data, and proxies all upstream market data safely on the server.',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href="/" className="text-[#00d4ff] hover:underline">← Scanner</Link>
        <span>·</span>
        <Link href="/about" className="hover:text-white hover:underline">About</Link>
        <span>·</span>
        <Link href="/contact" className="hover:text-white hover:underline">Contact</Link>
      </nav>
      <h1 className="font-mono text-2xl font-bold text-white">Privacy Policy</h1>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#c8d3e3]">
        <p>
          <strong>{SITE_NAME}</strong> operates as a stateless, read-only public market data utility
          hosted on Vercel. We are committed to minimizing data collection and protecting user
          privacy.
        </p>
        <p>
          <strong>No User Accounts or Personal Data Collection:</strong> Obsidian Terminal does not
          require registration, sign-in, email addresses, payment details, or brokerage credentials.
          We do not set advertising cookies, cross-site trackers, or behavioral analytics profiles.
        </p>
        <p>
          <strong>Zero Client-Side Secret Exposure:</strong> Upstream market data credentials
          (Alpaca Market Data and Finnhub) are stored exclusively in encrypted server-side
          environment variables and accessed through cached read-only serverless endpoints. Visitors
          and autonomous AI agents never handle or transmit upstream API secrets.
        </p>
        <p>
          <strong>Standard Infrastructure Logs:</strong> Our hosting platform (Vercel) may process
          standard transient HTTP request metadata (such as timestamp, requested path, and response
          status) strictly for reliability, caching, and abuse prevention.
        </p>
        <p>
          For privacy questions or security disclosures, reach us via{' '}
          <Link href="/contact" className="text-[#00d4ff] hover:underline">our contact page</Link>{' '}
          or open an issue at{' '}
          <a href={REPO_URL} className="text-[#00d4ff] hover:underline">{REPO_URL}</a>.
        </p>
      </div>
    </main>
  );
}

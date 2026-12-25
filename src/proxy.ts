import { NextResponse, type NextRequest } from 'next/server';

const SKIP_PREFIXES = [
  '/_next',
  '/api',
  '/mcp',
  '/.well-known',
];

const SKIP_EXACT = new Set([
  '/openapi.json',
  '/llms.txt',
  '/robots.txt',
  '/sitemap.xml',
  '/feed.xml',
  '/favicon.ico',
  '/opengraph-image',
]);

function prefersMarkdown(request: NextRequest): boolean {
  // Never hijack Next.js App Router internal RSC/prefetch fetches
  if (
    request.headers.get('rsc') === '1' ||
    request.headers.get('next-router-prefetch') === '1'
  ) {
    return false;
  }

  const fmt = request.nextUrl.searchParams.get('format')?.toLowerCase();
  if (fmt === 'md' || fmt === 'markdown') return true;

  const accept = (request.headers.get('accept') || '').toLowerCase();
  if (!accept.includes('text/markdown')) return false;

  // Parse rough q-values so `Accept: text/markdown` or `text/markdown;q=1, text/html;q=0.8` matches,
  // while `text/html;q=1, text/markdown;q=0.1` still returns HTML.
  let mdQ = 0;
  let htmlQ = 0;
  for (const rawPart of accept.split(',')) {
    const part = rawPart.trim();
    const [media, ...params] = part.split(';').map((s) => s.trim());
    let q = 1;
    for (const p of params) {
      if (p.startsWith('q=')) {
        const parsed = Number(p.slice(2));
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    if (media === 'text/markdown') mdQ = Math.max(mdQ, q);
    if (media === 'text/html') htmlQ = Math.max(htmlQ, q);
  }
  return mdQ > 0 && mdQ >= htmlQ;
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (
    SKIP_EXACT.has(pathname) ||
    SKIP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    /\.(?:ico|png|jpg|jpeg|svg|webp|css|js|map|woff2|xml|json|txt)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  if (prefersMarkdown(request)) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/api/markdown';
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set('path', pathname);
    rewriteUrl.search = nextParams.toString();
    return NextResponse.rewrite(rewriteUrl);
  }

  const response = NextResponse.next();
  response.headers.append('Vary', 'Accept');
  response.headers.set(
    'Link',
    '</llms.txt>; rel="alternate"; type="text/plain", </openapi.json>; rel="service-desc"; type="application/openapi+json", </mcp>; rel="service"; title="MCP Server", </feed.xml>; rel="alternate"; type="application/rss+xml"'
  );
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

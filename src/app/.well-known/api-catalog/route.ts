import { NextResponse } from 'next/server';
import { PUBLIC_CORS_HEADERS, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  const linkset = {
    linkset: [
      {
        anchor: `${SITE_URL}/api/signals`,
        'service-desc': [
          {
            href: `${SITE_URL}/openapi.json`,
            type: 'application/openapi+json',
          },
        ],
        'service-doc': [
          {
            href: `${SITE_URL}/docs`,
            type: 'text/html',
          },
          {
            href: `${SITE_URL}/llms.txt`,
            type: 'text/plain',
          },
        ],
        status: [
          {
            href: `${SITE_URL}/api/status`,
            type: 'application/json',
          },
        ],
      },
      {
        anchor: `${SITE_URL}/mcp`,
        'service-doc': [
          {
            href: `${SITE_URL}/mcp`,
            type: 'text/markdown',
          },
        ],
      },
    ],
  };

  return NextResponse.json(linkset, {
    status: 200,
    headers: {
      'Content-Type': 'application/linkset+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      ...PUBLIC_CORS_HEADERS,
    },
  });
}

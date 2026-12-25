import type { Metadata } from 'next';
import DocsPage from '../docs/page';
import { SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: `${SITE_NAME} Developer Portal & Agent API`,
  description:
    'Public developer portal for Obsidian Terminal: zero-auth MCP server, OpenAPI 3.1 spec, live RSI-30 JSON/Markdown/RSS endpoints, and autonomous Gemini polling guide.',
  alternates: {
    canonical: `${SITE_URL}/developers`,
    types: {
      'text/markdown': `${SITE_URL}/api/markdown?path=/developers`,
    },
  },
};

export default DocsPage;

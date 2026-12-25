import { apiErrorJson, SITE_URL } from '@/lib/site';

export const dynamic = 'force-dynamic';

function handleNotFound(request: Request) {
  const url = new URL(request.url);
  return apiErrorJson({
    status: 404,
    code: 'api_endpoint_not_found',
    title: 'API Endpoint Not Found',
    detail: `No API route matches ${url.pathname}.`,
    hint: `Available endpoints: /api/signals, /api/tickers, /api/scan, /api/chart/{symbol}, /api/research/{symbol}, /api/status, /mcp, /openapi.json. See ${SITE_URL}/docs.`,
  });
}

export const GET = handleNotFound;
export const POST = handleNotFound;
export const PUT = handleNotFound;
export const PATCH = handleNotFound;
export const DELETE = handleNotFound;

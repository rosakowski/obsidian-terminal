import { NextResponse } from 'next/server';

export const SITE_URL = 'https://obsidian-terminal-swart.vercel.app';
export const SITE_NAME = 'Obsidian Terminal';
export const REPO_URL = 'https://github.com/rosakowski/obsidian-terminal';

export const PUBLIC_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
};

export function apiErrorJson(params: {
  status: number;
  code: string;
  title: string;
  detail: string;
  hint?: string;
}): NextResponse {
  return NextResponse.json(
    {
      type: `${SITE_URL}/docs#errors`,
      status: params.status,
      code: params.code,
      title: params.title,
      error: params.detail,
      detail: params.detail,
      hint:
        params.hint ??
        `See ${SITE_URL}/docs or ${SITE_URL}/openapi.json for supported endpoints and parameters.`,
    },
    {
      status: params.status,
      headers: {
        'Content-Type': 'application/problem+json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...PUBLIC_CORS_HEADERS,
      },
    }
  );
}

export function formatCompactUsd(val: number): string {
  const abs = Math.abs(val);
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
}

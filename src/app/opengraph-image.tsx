import { ImageResponse } from 'next/og';

export const alt = 'Obsidian Terminal — 30-Day 2-Hour Wilder RSI(14) Stock Scanner';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#000000',
          color: '#eef2f6',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          fontFamily: 'sans-serif',
          border: '2px solid #1b212d',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '16px',
              height: '16px',
              borderRadius: '9999px',
              backgroundColor: '#00d4ff',
            }}
          />
          <span
            style={{
              fontSize: '26px',
              fontWeight: 700,
              letterSpacing: '0.18em',
              color: '#00d4ff',
            }}
          >
            OBSIDIAN TERMINAL
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ fontSize: '56px', fontWeight: 800, lineHeight: 1.1, color: '#ffffff' }}>
            30-Day 2-Hour Wilder RSI(14) Oversold Stock Scanner
          </div>
          <div style={{ fontSize: '28px', color: '#9aa7bd', lineHeight: 1.4 }}>
            520 Liquid US Equities · $30–$200 RSI-30 Alerts · Earnings Guardrails · SEC Form 4 Insiders · Public MCP &amp; API
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '22px',
            color: '#6d798f',
            borderTop: '1px solid #1b212d',
            paddingTop: '24px',
          }}
        >
          <span>obsidian-terminal-swart.vercel.app</span>
          <span style={{ color: '#00e676' }}>FREE · ZERO-AUTH MCP · LIVE SIP FEED</span>
        </div>
      </div>
    ),
    { ...size }
  );
}

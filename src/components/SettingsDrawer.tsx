'use client';

import { useRef, useState } from 'react';
import { ChevronDown, KeyRound, ListFilter, Shield, Trash2, Upload, X } from 'lucide-react';
import { parseCustomTickers } from '@/lib/universe';
import type { ByokCredentials } from '@/lib/types';

interface SettingsDrawerProps {
  open: boolean;
  byok: ByokCredentials;
  customSymbols: string[];
  onClose: () => void;
  onSaveByok: (creds: ByokCredentials) => void;
  onApplyCustomUniverse: (symbols: string[]) => void;
}

export function SettingsDrawer({
  open,
  byok,
  customSymbols,
  onClose,
  onSaveByok,
  onApplyCustomUniverse,
}: SettingsDrawerProps) {
  const [alpacaKeyId, setAlpacaKeyId] = useState(byok.alpacaKeyId ?? '');
  const [alpacaSecretKey, setAlpacaSecretKey] = useState(byok.alpacaSecretKey ?? '');
  const [finnhubKey, setFinnhubKey] = useState(byok.finnhubKey ?? '');
  const [tickerText, setTickerText] = useState(customSymbols.join(', '));
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const parsedPreview = parseCustomTickers(tickerText, 500);

  const handleFileUpload = async (file: File) => {
    const content = await file.text();
    const tickers = parseCustomTickers(content, 500);
    setTickerText(tickers.join(', '));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Custom Watchlist"
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-[#232b3a] bg-[#07090e] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#1b212d] bg-[#0b0e15] px-4 py-3">
          <div className="font-mono text-sm font-bold tracking-wider text-white uppercase">
            Custom Watchlist
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close watchlist panel"
            className="rounded border border-[#232b3a] bg-[#0e121b] p-1.5 text-[#8c98ad] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* Custom Ticker Watchlist Section */}
          <section className="rounded-lg border border-[#1b2230] bg-[#0b0e15] p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <ListFilter className="h-3.5 w-3.5 text-[#00d4ff]" />
                <span>Paste Tickers or Upload CSV</span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded border border-[#263042] bg-[#0f131c] px-2 py-1 font-mono text-[10px] text-[#cfd8e6] hover:border-[#00d4ff]/50 hover:text-[#00d4ff]"
              >
                <Upload className="h-3 w-3" />
                <span>Upload CSV</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
              />
            </div>

            <p className="mt-1.5 text-xs text-[#8894a8]">
              Paste comma-separated or newline-separated symbols, or upload a CSV watchlist. Leave blank to scan the full S&amp;P 500 + Nasdaq-100 universe.
            </p>

            <textarea
              rows={5}
              value={tickerText}
              onChange={(e) => setTickerText(e.target.value)}
              placeholder="e.g. AMD, NKE, SBUX, PYPL, QCOM, MU, ABNB, UBER"
              className="mt-2.5 w-full rounded border border-[#222a38] bg-[#05070b] p-2.5 font-mono text-xs text-white placeholder-[#4b5669] outline-none focus:border-[#00d4ff]/60"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-[#7a869a]">
                {parsedPreview.length > 0
                  ? `${parsedPreview.length} symbols ready`
                  : 'Default: S&P 500 + Nasdaq-100'}
              </span>
              <div className="flex items-center gap-2">
                {customSymbols.length > 0 || tickerText.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTickerText('');
                      onApplyCustomUniverse([]);
                      onClose();
                    }}
                    className="rounded border border-[#263042] bg-[#0f131c] px-2.5 py-1.5 font-mono text-[11px] text-[#9aa7bd] hover:text-white"
                  >
                    Reset Default
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    onApplyCustomUniverse(parsedPreview);
                    onClose();
                  }}
                  className="rounded border border-[#00d4ff]/50 bg-[#00d4ff]/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#00d4ff] hover:bg-[#00d4ff]/25"
                >
                  Scan Watchlist
                </button>
              </div>
            </div>
          </section>

          {/* Optional Personal API Key Override — collapsed by default */}
          <details className="group rounded-lg border border-[#181f2c] bg-[#090c12]">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 font-mono text-[11px] text-[#7c889e] hover:text-[#cbd5e1]">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Advanced: Use Personal API Keys</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
            </summary>

            <div className="border-t border-[#181f2c] p-3.5">
              <div className="flex items-start gap-2 rounded border border-[#00e676]/20 bg-[#00e676]/[0.05] p-2.5 text-[11px] text-[#9be5bc]">
                <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00e676]" />
                <span>
                  Optional. Live market data works out of the box. Keys entered here stay strictly in your browser&apos;s{' '}
                  <code className="font-mono text-white">localStorage</code> for personal unthrottled scans.
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#8c97aa]">
                    Alpaca API Key ID
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={alpacaKeyId}
                    onChange={(e) => setAlpacaKeyId(e.target.value)}
                    placeholder="PK..."
                    className="w-full rounded border border-[#222a38] bg-[#05070b] px-2.5 py-2 font-mono text-xs text-white placeholder-[#4b5669] outline-none focus:border-[#00d4ff]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#8c97aa]">
                    Alpaca Secret Key
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={alpacaSecretKey}
                    onChange={(e) => setAlpacaSecretKey(e.target.value)}
                    placeholder="Secret key"
                    className="w-full rounded border border-[#222a38] bg-[#05070b] px-2.5 py-2 font-mono text-xs text-white placeholder-[#4b5669] outline-none focus:border-[#00d4ff]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#8c97aa]">
                    Finnhub API Key
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={finnhubKey}
                    onChange={(e) => setFinnhubKey(e.target.value)}
                    placeholder="Finnhub key"
                    className="w-full rounded border border-[#222a38] bg-[#05070b] px-2.5 py-2 font-mono text-xs text-white placeholder-[#4b5669] outline-none focus:border-[#00d4ff]/60"
                  />
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAlpacaKeyId('');
                    setAlpacaSecretKey('');
                    setFinnhubKey('');
                    onSaveByok({});
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded border border-[#ff3b5c]/35 bg-[#ff3b5c]/10 px-2.5 py-1.5 font-mono text-[11px] text-[#ff6b84] hover:bg-[#ff3b5c]/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSaveByok({
                      alpacaKeyId: alpacaKeyId.trim() || undefined,
                      alpacaSecretKey: alpacaSecretKey.trim() || undefined,
                      finnhubKey: finnhubKey.trim() || undefined,
                    });
                    onClose();
                  }}
                  className="rounded border border-[#00d4ff]/50 bg-[#00d4ff]/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#00d4ff] hover:bg-[#00d4ff]/25"
                >
                  Save &amp; Rescan
                </button>
              </div>
            </div>
          </details>
        </div>
      </aside>
    </div>
  );
}

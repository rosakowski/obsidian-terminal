/**
 * Client-side terminal audio chime (Web Audio API — zero external MP3 assets)
 * and Browser Desktop Notifications for new RSI-30 touch alerts.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Plays a crisp, unobtrusive dual-tone terminal alert chime.
 */
export function playAlertChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const freqs = [880, 1174.66]; // A5 -> D6 crisp fifth

  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.085);

    gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
    gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.085 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.085);
    osc.stop(now + idx * 0.085 + 0.26);
  });
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function sendDesktopAlert(
  symbol: string,
  price: number,
  rsi: number,
  signalLabel: string
): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(`Obsidian Terminal · ${symbol} ${signalLabel}`, {
      body: `$${price.toFixed(2)} · 30D 2H Wilder RSI(14) = ${rsi.toFixed(2)}`,
      tag: `obsidian-rsi-${symbol}`,
      silent: true,
    });
  } catch {
    // Ignore restricted environments
  }
}

/**
 * The live ping: one echo a second to a host, kept outside the page so it goes on while another
 * tab or module is shown, and stops when asked or when the app closes.
 */
import { create } from 'zustand';
import type { PingSample } from '@shared/diagnose';
import { cleanError } from '../store';

/** Echoes kept for the chart and statistics: one hour at one per second. */
const MAX_SAMPLES = 3600;
/** Echoes drawn on the chart: the last two minutes. */
export const CHART_SAMPLES = 120;

interface LivePingState {
  target: string;
  running: boolean;
  samples: PingSample[];
  error?: string;
  set(patch: Partial<Omit<LivePingState, 'set'>>): void;
}

export const useLivePing = create<LivePingState>((set) => ({ target: '', running: false, samples: [], set: (patch) => set(patch) }));
let loop: number | undefined;

/** Sends one echo per second until stopped; a slow reply delays the next one instead of overlapping it. */
export function startPing(target: string) {
  stopPing();
  const t = target.trim();
  useLivePing.getState().set({ target: t, running: true, samples: [], error: undefined });
  const token = Date.now();
  loop = token;
  const tick = async () => {
    if (loop !== token) return;
    const at = Date.now();
    try {
      const r = await window.api.diagnose.pingOnce(t);
      if (loop !== token) return;
      const samples = [...useLivePing.getState().samples, { at, rttMs: r.alive ? Math.round((r.rttMs ?? 0.5) * 10) / 10 : undefined }].slice(-MAX_SAMPLES);
      useLivePing.getState().set({ samples });
    } catch (err) {
      useLivePing.getState().set({ running: false, error: cleanError(err) });
      loop = undefined;
      return;
    }
    setTimeout(() => void tick(), Math.max(0, 1000 - (Date.now() - at)));
  };
  void tick();
}

export function stopPing() {
  loop = undefined;
  useLivePing.getState().set({ running: false });
}

export const fmtMs = (v?: number) => (v === undefined ? '—' : `${v} ms`);
export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

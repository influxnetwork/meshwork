/** Wi-Fi channels: the ones a network occupies, the ones worth moving to, and how crowded each is. */
import type { WifiBand, WifiConnection, WifiNetwork } from '../types';

/** Channels a network occupies, from its primary channel and width. */
export function span(n: { channel?: { number: number; band?: WifiBand; width?: number } }): [number, number] | undefined {
  const c = n.channel;
  if (!c) return undefined;
  const width = c.width ?? 20;
  if (c.band === '2.4') {
    const half = Math.max(2, width / 10);
    return [c.number - half, c.number + half];
  }
  const per = Math.max(1, width / 20);
  const base = c.band === '6' ? 1 : c.number >= 149 ? 149 : 36;
  const start = base + Math.floor((c.number - base) / (4 * per)) * 4 * per;
  return [start, start + 4 * (per - 1)];
}

export function overlaps(a: [number, number], b: [number, number]): boolean {
  return a[0] <= b[1] && b[0] <= a[1];
}

/**
 * Channels worth moving to, for the width the network uses. 2.4 GHz has three channels that do
 * not overlap; 5 GHz lists the first channel of each block (52–144 need radar detection, DFS);
 * 6 GHz lists preferred scanning channels.
 */
function candidates(band: WifiBand, width: number): number[] {
  if (band === '2.4') return [1, 6, 11];
  if (band === '6') return [5, 21, 37, 53, 69, 85, 101, 117, 133, 149, 165, 181, 197, 213, 229];
  if (width >= 160) return [36, 100];
  if (width >= 80) return [36, 52, 100, 116, 132, 149];
  if (width >= 40) return [36, 44, 52, 60, 100, 108, 116, 124, 132, 140, 149, 157];
  return [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165];
}

/** 5 GHz channels 52–144 require radar detection (DFS) and may move if radar is detected. */
export function isDfs(channel: number, band: WifiBand): boolean {
  return band === '5' && channel >= 52 && channel <= 144;
}

/** Channel axes for the graph. */
export const AXIS: Record<WifiBand, number[]> = {
  '2.4': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  '5': [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165],
  '6': Array.from({ length: 59 }, (_, i) => 1 + i * 4),
};

export interface Advice {
  band: WifiBand;
  width: number;
  current?: number;
  best: number;
  rows: { channel: number; label: string; count: number; strongest?: number; score: number }[];
}

/** Ranks the non-overlapping channels of a band by how much airtime other networks use on them. */
export function advise(networks: WifiNetwork[], band: WifiBand, own?: WifiConnection): Advice | undefined {
  const others = networks.filter((n) => n.channel?.band === band && !(own?.ssid && n.ssid === own.ssid));
  const width = own?.channel?.band === band ? (own.channel.width ?? 20) : 20;
  const rows = candidates(band, width).map((channel) => {
    const range = span({ channel: { number: channel, band, width } }) as [number, number];
    const label = band !== '2.4' && range[1] > range[0] ? `${range[0]}–${range[1]}` : String(channel);
    const hits = others.filter((n) => {
      const s = span(n);
      return s && overlaps(s, range);
    });
    // Received power in milliwatts, so one strong neighbour outweighs several faint ones.
    const score = hits.reduce((sum, n) => sum + 10 ** ((n.rssi + 100) / 10), 0);
    // DFS channels can be interrupted by radar; prefer them only when clearly better.
    const penalty = isDfs(channel, band) ? 10 ** 1.5 : 0;
    return { channel, label, count: hits.length, strongest: hits.length ? Math.max(...hits.map((n) => n.rssi)) : undefined, score: score + penalty };
  });
  if (!rows.length) return undefined;
  const best = rows.reduce((a, b) => (b.score < a.score ? b : a));
  // The current channel maps to the block that contains it.
  const ownRange = own?.channel?.band === band ? span(own) : undefined;
  const current = ownRange ? rows.find((r) => overlaps(span({ channel: { number: r.channel, band, width } }) as [number, number], ownRange))?.channel : undefined;
  return { band, width, current, best: best.channel, rows };
}

export function describe(a: Advice): string {
  const best = a.rows.find((r) => r.channel === a.best);
  const cur = a.rows.find((r) => r.channel === a.current);
  const bestText = best?.count
    ? `${best.count} other ${best.count === 1 ? 'network' : 'networks'}, strongest ${best.strongest} dBm.`
    : 'No other networks on it.';
  const dfs = isDfs(a.best, a.band) ? ' Needs radar detection (DFS) support.' : '';
  if (cur && cur.channel !== a.best) {
    return `${bestText}${dfs} Your channels share airtime with ${cur.count} ${cur.count === 1 ? 'network' : 'networks'}.`;
  }
  return bestText + dfs;
}

/** Highest airtime score among the advisor's channels, for scaling its bars (never below 1). */
export function maxScore(a: Advice): number {
  return Math.max(1, ...a.rows.map((r) => r.score));
}

export function channelName(a: Advice, channel: number): string {
  return a.rows.find((r) => r.channel === channel)?.label ?? String(channel);
}

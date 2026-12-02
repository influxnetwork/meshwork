/** The traffic on the ports of a device, from two readings of their octet counters. */
/**
 * Bits per second between two octet counter readings. A counter that went backwards was reset
 * (device restart or cleared counters); 64-bit counters do not wrap in practice, so that reads as 0.
 */
export function rate(before: number, after: number, seconds: number): number {
  if (seconds <= 0 || after < before) return 0;
  return Math.round(((after - before) * 8) / seconds);
}

/** One device's octet counters per ifIndex, and when they were read (ms). */
export interface CounterReading {
  at: number;
  values: Map<number, { in: number; out: number }>;
}

/** Counters of one port and when they were read. */
interface PortCounters {
  at: number;
  in: number;
  out: number;
}

/** Traffic state of one device: per ifIndex, the counters rates are measured from and the last rates. */
export interface DeviceTraffic {
  base: Map<number, PortCounters>;
  rates: Map<number, { inBps: number; outBps: number }>;
}

/**
 * Traffic state of a device that did not answer a sample: no rates until it answers again, and the
 * last readings stay the base, so the next answer is measured over the whole span.
 */
export function missedTraffic(prev: DeviceTraffic | undefined): DeviceTraffic | undefined {
  return prev && { base: prev.base, rates: new Map() };
}

/** Longest a port may answer with identical counters before they are taken as no traffic. */
const COUNTER_HOLD_MS = 30_000;

/**
 * Next traffic state after a new reading. Many switches refresh each port's counters every few
 * seconds, on its own schedule, and answer in between with the values they already gave: a port
 * whose counters are the same as its base keeps its last rate and its base, so its next refresh is
 * measured over the whole span instead of showing a gap of zero traffic. Counters that stay the
 * same for longer are idle.
 */
export function advanceTraffic(prev: DeviceTraffic | undefined, reading: CounterReading, holdMs = COUNTER_HOLD_MS): DeviceTraffic {
  const base = new Map<number, PortCounters>();
  const rates = new Map<number, { inBps: number; outBps: number }>();
  for (const [i, v] of reading.values) {
    const b = prev?.base.get(i);
    const last = prev?.rates.get(i);
    if (b && last && b.in === v.in && b.out === v.out && reading.at - b.at < holdMs) {
      base.set(i, b);
      rates.set(i, last);
      continue;
    }
    base.set(i, { at: reading.at, ...v });
    if (b) {
      const seconds = (reading.at - b.at) / 1000;
      rates.set(i, { inBps: rate(b.in, v.in, seconds), outBps: rate(b.out, v.out, seconds) });
    }
  }
  return { base, rates };
}

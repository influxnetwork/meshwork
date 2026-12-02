/** Whether a scan that just ended put new devices into a network, so that its managed devices are worth reading again. */
import type { ScanSummary } from './types';

/** What is looked at of the state of the scan, before and after a change. */
interface ScanMoment {
  running: boolean;
  summary?: ScanSummary;
  error?: string;
}

/**
 * True when a scan was running in `before` and has ended in `now`, saved to `networkId`, with at
 * least one new device: finished or stopped by the user. False when it failed, when its network
 * was deleted meanwhile, or when it found nothing new (the reading would say what it said).
 */
export function scanAddedDevices(before: ScanMoment, now: ScanMoment, networkId: string): boolean {
  if (!before.running || now.running || now.error) return false;
  const s = now.summary;
  return !!s && !s.discarded && s.status !== 'failed' && s.networkId === networkId && s.newAssets > 0;
}

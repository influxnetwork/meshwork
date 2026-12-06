/** Texts the map writes from numbers and link facts. */
import { FLOW_MIN_BPS } from './constants';
import type { LinkData } from './types';

/** "34 Mbps", "820 kbps". */
export function formatRate(bps: number): string {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(1)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(bps >= 1e8 ? 0 : 1)} Mbps`;
  if (bps >= 1e3) return `${Math.round(bps / 1e3)} kbps`;
  return `${bps} bps`;
}

/** The ports a link bundle is made of at one end, beside the name of the bundle: " (Et0/2, Et0/3)", or their number when they are many. */
export function bundlePorts(ports?: string[]): string {
  if (!ports?.length) return '';
  return ports.length > 4 ? ` (${ports.length} ports)` : ` (${ports.join(', ')})`;
}

/** What a redundant cable says: that spanning tree blocks it, that it closes a loop no port blocks, or what kind of link it is. */
function redundantLabel(redundant: NonNullable<LinkData['redundant']>, bundle: string): string {
  if (redundant.blocked) return 'Blocked by spanning tree';
  return redundant.loop ? 'Loop · no port blocked' : bundle || 'Redundant link';
}

/** Text in the middle of a cable: what spanning tree does on a redundant one, or that it is a link bundle; else PoE and traffic. */
export function middleLabel(data?: LinkData): string[] {
  const bundle = data?.bundle ? `Link bundle · ${data.bundle.cables} cables` : '';
  if (data?.redundant) return [redundantLabel(data.redundant, bundle)];
  const rate = data?.rate ?? 0;
  return [bundle, data?.tunnel ? 'Tunnel' : '', data?.poe ? (data.poeWatts ? `${data.poeWatts} W` : 'PoE') : '', rate >= FLOW_MIN_BPS ? formatRate(rate) : ''].filter(Boolean);
}

/**
 * Networks the managed routers hold that were not scanned: each is a place where devices the map
 * does not know may be. The one a default route leaves through comes first, since the device the
 * network goes out by is there; then those the managed devices already talk to devices in:
 * switches and access points are often on a network of their own, and a network nothing was seen
 * in (the far side of a tunnel, a spare port) is the least likely to hold any.
 */
import { followDefaultRoutes } from './default-routes';
import type { GearDevice, Network } from './types';
import { inCidr, ipv4Number } from './net/ipv4';

/** Every range scanned for a network, comma-separated: the ranges that name it and those scanned into it. */
export const scannedRanges = (network: Pick<Network, 'cidr' | 'alsoScanned'>): string => [network.cidr, network.alsoScanned].filter(Boolean).join(', ');

export interface UnscannedNetwork {
  /** The network, as CIDR text ready to scan. */
  cidr: string;
  /** The managed device that holds it, and the interface it is on. */
  device: string;
  port?: string;
  /** Set when the device's default route leaves through this network: the next hop to look for. */
  nextHop?: string;
  /** How many devices the managed devices talk to in it (their ARP tables), when there are any: what a scan would find at least. */
  seen?: number;
}

const isPrivate = (ip: string) => {
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
};
const networkOf = (ip: string, prefix: number) => {
  const size = 2 ** (32 - prefix);
  const base = Math.floor(ipv4Number(ip) / size) * size;
  return { cidr: `${[base >>> 24, (base >>> 16) & 255, (base >>> 8) & 255, base & 255].join('.')}/${prefix}`, base, size };
};

/** Largest network offered: scanning more than about a thousand addresses is a choice for Discover. */
const MIN_PREFIX = 22;

/** Scanned ranges as first and last address: CIDR blocks and "first-last" ranges. */
function scannedSpans(scanned: string): [number, number][] {
  return scanned.split(',').flatMap((text): [number, number][] => {
    const r = text.trim();
    const block = /^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/.exec(r);
    if (block) {
      const net = networkOf(block[1] as string, Number(block[2]));
      return [[net.base, net.base + net.size - 1]];
    }
    const span = /^(\d+\.\d+\.\d+\.\d+)\s*-\s*(\d+\.\d+\.\d+\.\d+)$/.exec(r);
    return span ? [[ipv4Number(span[1] as string), ipv4Number(span[2] as string)]] : [];
  });
}

/** True for a private network of a size worth offering, on an interface that is not down. */
function worthOffering(d: GearDevice, a: { ip: string; prefix: number; ifIndex: number }): boolean {
  if (a.prefix < MIN_PREFIX || a.prefix > 30 || !isPrivate(a.ip)) return false;
  return d.interfaces.find((i) => i.ifIndex === a.ifIndex)?.up !== false;
}

/** What is already known of the networks: the ranges scanned, the addresses of the managed devices and those of the inventory. */
interface Seen {
  ranges: [number, number][];
  own: Set<string>;
  known: string[];
}

/** True for a network a scanned range covers, one the inventory has a device in that is not a managed device, or one whose hosts the managed devices all own. */
function accountedFor(net: ReturnType<typeof networkOf>, { ranges, own, known }: Seen): boolean {
  const last = net.base + net.size - 1;
  if (ranges.some(([from, to]) => from <= last && to >= net.base)) return true;
  if (known.some((ip) => !own.has(ip) && inCidr(ip, net.cidr))) return true;
  // Hosts of the network (without its network and broadcast addresses) the managed devices do not own.
  return net.size <= 4 && [net.base + 1, net.base + 2].every((n) => [...own].some((ip) => ipv4Number(ip) === n));
}

/** How many addresses of `talkedTo` are hosts of the network (not its network or broadcast address), or nothing when none is. */
function seenIn(net: ReturnType<typeof networkOf>, talkedTo: number[]): number | undefined {
  return talkedTo.filter((n) => n > net.base && n < net.base + net.size - 1).length || undefined;
}

/** Networks a default route leaves through, then those devices were seen in, each by address: a larger count says a larger network, not a likelier one. */
function byWorth(x: UnscannedNetwork, y: UnscannedNetwork): number {
  return Number(!!y.nextHop) - Number(!!x.nextHop) || Number(!!y.seen) - Number(!!x.seen) || ipv4Number(x.cidr.split('/')[0] as string) - ipv4Number(y.cidr.split('/')[0] as string);
}

/**
 * `scanned` is the network's scanned ranges (comma-separated); `known` are the addresses of its
 * inventory. A network is left out when a scanned range covers it, when the inventory already has
 * a device in it that is not one of the managed devices, or when the managed devices own every
 * address it has (a point-to-point link between two of them). `seen` counts each address in the
 * ARP tables of the managed devices once, without the addresses of the managed devices themselves.
 */
export function unscannedNetworks(devices: GearDevice[], scanned: string, known: string[]): UnscannedNetwork[] {
  const already: Seen = { ranges: scannedSpans(scanned), own: new Set(devices.flatMap((d) => [d.ip, ...(d.addresses ?? []).map((a) => a.ip)])), known };
  const routes = followDefaultRoutes(devices);
  const talkedTo = [...new Set(devices.flatMap((d) => d.arp.map((a) => a.ip)))].filter((ip) => !already.own.has(ip)).map(ipv4Number);
  const out = new Map<string, UnscannedNetwork>();
  for (const d of [...devices].sort((x, y) => ipv4Number(x.ip) - ipv4Number(y.ip))) {
    const way = routes.get(d.ip);
    for (const a of d.addresses ?? []) {
      if (!worthOffering(d, a)) continue;
      const net = networkOf(a.ip, a.prefix);
      if (accountedFor(net, already)) continue;
      const nextHop = way && !way.via && inCidr(way.nextHop, net.cidr) ? way.nextHop : undefined;
      const prev = out.get(net.cidr);
      if (!prev || (nextHop && !prev.nextHop)) out.set(net.cidr, { cidr: net.cidr, device: d.sysName ?? d.ip, port: d.interfaces.find((i) => i.ifIndex === a.ifIndex)?.name, nextHop, seen: seenIn(net, talkedTo) });
    }
  }
  return [...out.values()].sort(byWorth);
}

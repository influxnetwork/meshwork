/** The network a scan belongs to, from this computer's interfaces, its default gateways and its neighbour table. */
import { networkInterfaces } from 'node:os';
import type { NetworkIdentity } from '@shared/types';
import type { VendorDb } from '../../node/vendor-db';
import { normalizeMac, ping, readArpTable } from '../../node/probes';
import { defaultGateways, inSubnet, localInterfaces, type LocalInterface } from '../../node/interfaces';
import { intToIp, mergeRanges, rangeContains, type Ipv4Range } from '../../node/targets';
import type { Scan } from './scan';

/** This machine's own IPv4 addresses with their MACs (they never appear in the ARP table). */
export function ownAddresses(): Map<string, string | undefined> {
  const own = new Map<string, string | undefined>();
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) if (a.family === 'IPv4' && !a.internal) own.set(a.address, normalizeMac(a.mac));
  }
  return own;
}

/** True when one of this machine's addresses falls inside the scanned ranges (same subnet). */
export function isLocalScan(ranges: Ipv4Range[], own: Map<string, string | undefined>): boolean {
  return [...own.keys()].some((ip) => rangeContains(ranges, ip));
}

/**
 * Decides which network a scan belongs to. For a subnet this computer is attached to, the
 * router's MAC identifies the network (two homes can both use 192.168.1.0/24); without it the
 * subnet does. Ranges this computer is not on are identified by the ranges themselves.
 */
export function networkIdentity(input: {
  ranges: Ipv4Range[];
  interfaces: LocalInterface[];
  gateways: string[];
  arp: Map<string, string>;
  vendors?: VendorDb;
}): NetworkIdentity {
  const iface = input.interfaces.find((i) => rangeContains(input.ranges, i.address));
  if (iface) {
    const gatewayIp = input.gateways.find((g) => inSubnet(g, iface.cidr));
    const gatewayMac = gatewayIp ? input.arp.get(gatewayIp) : undefined;
    return {
      fingerprint: gatewayMac ? `gw:${gatewayMac}` : `subnet:${iface.cidr}`,
      cidr: iface.cidr,
      gatewayIp,
      gatewayMac,
      gatewayVendor: gatewayMac ? input.vendors?.lookup(gatewayMac) : undefined,
      local: true,
    };
  }
  const merged = mergeRanges(input.ranges);
  const label = merged
    .map((r) => {
      // CIDR blocks are stored without their network and broadcast addresses; show them as CIDR again.
      for (const [start, end] of [
        [r.start, r.end],
        [r.start - 1, r.end + 1],
      ] as const) {
        const size = end - start + 1;
        const prefix = 32 - Math.log2(size);
        if (Number.isInteger(prefix) && start >= 0 && start % size === 0) return `${intToIp(start)}/${prefix}`;
      }
      return `${intToIp(r.start)}-${intToIp(r.end)}`;
    })
    .join(', ');
  return { fingerprint: `range:${label}`, cidr: label, local: false };
}

/** What a scan knows of this computer and of the network around it. */
export interface Local {
  gateways: string[];
  /** This computer's addresses, each with its MAC address. */
  own: Map<string, string | undefined>;
  /** Reads the neighbour (ARP) table. */
  readArp: () => Promise<Map<string, string>>;
  interfaces: LocalInterface[];
  /** The interface whose address is among the targets, when the scan is of this computer's subnet. */
  attached?: LocalInterface;
}

/** Identifies the network before any host is reported, so every device is saved to it directly. */
export async function identifyNetwork(scan: Scan): Promise<Local> {
  const { ranges, timing, vendors, emit } = scan;
  const gateways = await defaultGateways();
  const own = ownAddresses();
  const readArp = scan.readArp ?? readArpTable;

  const interfaces = localInterfaces();
  const attached = interfaces.find((i) => rangeContains(ranges, i.address));
  const gatewayIp = attached && gateways.find((g) => inSubnet(g, attached.cidr));
  let gatewayArp = new Map<string, string>();
  if (gatewayIp) {
    await ping(gatewayIp, timing.pingMs); // puts the router in the neighbour table
    gatewayArp = await readArp();
  }
  emit({ type: 'network-identity', runId: scan.runId, identity: networkIdentity({ ranges, interfaces, gateways, arp: gatewayArp, vendors }) });
  scan.progress(true);
  return { gateways, own, readArp, interfaces, attached };
}

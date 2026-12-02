/** Phase 1 of a scan: which addresses have a device on them. */
import { hostname } from 'node:os';
import type { DiscoveredHost } from '@shared/types';
import { LIVENESS_PORTS } from '../../node/ports';
import { ping, tcpProbe } from '../../node/probes';
import { expandRanges, rangeContains } from '../../node/targets';
import { isLocalScan, type Local } from './network';
import { inSubnet } from '../../node/interfaces';
import { addPort, forEachLimited, newHost, TIMING, type Scan } from './scan';

/**
 * Live hosts on the directly attached subnet that still have no MAC. A fast scan can finish before
 * the operating system has resolved every neighbour, so these are asked again. Hosts outside the
 * subnet never appear in the ARP table and are left out, as is this computer.
 */
export function macGaps(hosts: Iterable<DiscoveredHost>, cidr: string, own: Map<string, string | undefined>): DiscoveredHost[] {
  return [...hosts].filter((h) => !h.mac && !own.has(h.ip) && inSubnet(h.ip, cidr));
}

/**
 * Addresses worth one more look: those that did not answer, share their /24 block with one that
 * did, and are outside the subnets whose neighbour table was read (`covered`). There the table
 * tells who is present whatever the probes missed; elsewhere nothing does, so a device that
 * missed its answer for a moment is only found by asking again. A block where nothing answered is
 * left alone.
 */
export function silentAddresses(addresses: string[], live: ReadonlySet<string>, covered: string[]): string[] {
  const block = (ip: string) => ip.slice(0, ip.lastIndexOf('.'));
  const active = new Set([...live].map(block));
  return addresses.filter((ip) => !live.has(ip) && active.has(block(ip)) && !covered.some((cidr) => inSubnet(ip, cidr)));
}

/** The subnets the neighbour table tells about: those it holds at least one address of. */
export function subnetsInTable(cidrs: string[], table: ReadonlyMap<string, string>): string[] {
  return cidrs.filter((cidr) => [...table.keys()].some((ip) => inSubnet(ip, cidr)));
}

/** Most addresses pinged at a time in the second look, whatever the timing profile. */
const SECOND_LOOK_MAX = 96;

/** Hosts asked at the same time in the MAC recovery pass; kept low so the neighbour table keeps up. */
const MAC_PASS_HOSTS = 8;

/** One address: a host is up if it answers ping, accepts a TCP connection or resets one. */
async function probeAddress(scan: Scan, local: Local, ip: string): Promise<void> {
  const { sockets, timing, signal, hosts } = scan;
  const { own } = local;
  const host = newHost(ip);
  let up = false;
  const pingTask = sockets.run(() => ping(ip, timing.pingMs)).then((reply) => {
    if (!reply.alive) return;
    up = true;
    host.aliveVia.push('icmp');
    host.rttMs = reply.rttMs;
    host.ttl = reply.ttl;
  });
  const tcpTasks = LIVENESS_PORTS.map((port) =>
    sockets.run(async () => {
      if (signal.aborted) return;
      const result = await tcpProbe(ip, port, timing.connectMs, signal);
      if (result === 'open' || result === 'closed') {
        up = true;
        if (!host.aliveVia.includes('tcp')) host.aliveVia.push('tcp');
      }
      if (result === 'open') addPort(host, port);
    }),
  );
  await Promise.all([pingTask, ...tcpTasks]);
  if (own.has(ip)) {
    up = true;
    host.mac = own.get(ip);
    host.hostname = hostname().replace(/\.local$/i, '');
    host.evidence.push('this computer');
  }
  if (up) {
    hosts.set(ip, host);
    scan.publish(host);
  }
  scan.done++;
  scan.progress();
}

/**
 * Adds what the neighbour table holds: hosts that block ping and every probed port still answer
 * ARP on the local segment. Also tells when the table is empty for want of permission.
 */
function addFromTable(scan: Scan, local: Local, arp: Map<string, string>, addresses: string[]): void {
  const { hosts, ranges } = scan;
  const { own } = local;
  // macOS hides link-layer entries from apps without local network permission.
  const onLocalSubnet = [...hosts.keys()].filter((ip) => !own.has(ip));
  const localScan = isLocalScan(ranges, own);
  scan.macHidden = arp.size === 0 && onLocalSubnet.length > 0 && localScan;
  // Not even the gateway answered: on macOS this means the app has no local network permission.
  scan.lanBlocked =
    process.platform === 'darwin' && arp.size === 0 && onLocalSubnet.length === 0 && localScan && addresses.length > own.size;
  for (const [ip, mac] of arp) {
    if (!rangeContains(ranges, ip)) continue;
    let host = hosts.get(ip);
    if (!host) {
      host = newHost(ip);
      host.aliveVia.push('arp');
      hosts.set(ip, host);
    }
    host.mac ??= mac;
  }
}

/**
 * One more ping, with a longer wait, for the silent addresses the table says nothing about. The
 * table speaks for the subnets this computer is on that it holds an address of. This computer
 * answering does not make its block one where something answered. A ping alone is light, so
 * twice as many addresses are asked at a time as in the first look, up to a fixed number.
 */
async function secondLook(scan: Scan, local: Local, arp: Map<string, string>, addresses: string[]): Promise<void> {
  const { hosts, ranges, signal, timing, sockets } = scan;
  const { own, interfaces } = local;
  const covered = subnetsInTable(interfaces.filter((i) => rangeContains(ranges, i.address)).map((i) => i.cidr), arp);
  const answered = new Set([...hosts.keys()].filter((ip) => !own.has(ip)));
  const silent = scan.lanBlocked ? [] : silentAddresses(addresses, answered, covered).filter((ip) => !hosts.has(ip));
  if (!silent.length || signal.aborted) return;
  scan.phaseTotal += silent.length;
  scan.progress(true);
  await forEachLimited(silent, Math.min(timing.hosts * 2, SECOND_LOOK_MAX), signal, async (ip) => {
    const reply = await sockets.run(() => ping(ip, TIMING.cautious.pingMs));
    if (reply.alive) {
      const host = newHost(ip);
      host.aliveVia.push('icmp');
      host.rttMs = reply.rttMs;
      host.ttl = reply.ttl;
      hosts.set(ip, host);
    }
    scan.done++;
    scan.progress();
  });
}

/**
 * Second, slower pass for live hosts the table missed: one ping and one connection to a port it
 * already answered on make the system resolve the neighbour, then the table is read again.
 */
async function fillMacGaps(scan: Scan, local: Local): Promise<void> {
  const { hosts, signal } = scan;
  const { attached, own } = local;
  const gaps = attached && !scan.macHidden && !scan.lanBlocked ? macGaps(hosts.values(), attached.cidr, own) : [];
  if (!gaps.length || signal.aborted) return;
  const slow = TIMING.cautious;
  await forEachLimited(gaps, MAC_PASS_HOSTS, signal, async (host) => {
    await ping(host.ip, slow.pingMs);
    const port = host.ports[0]?.port;
    if (port && !signal.aborted) await tcpProbe(host.ip, port, slow.connectMs, signal);
  });
  const again = await local.readArp();
  for (const host of gaps) host.mac ??= again.get(host.ip);
}

/** Finds the hosts: every address is probed, the neighbour table adds the silent ones, and each host gets its vendor. */
export async function findHosts(scan: Scan, local: Local): Promise<void> {
  const addresses = [...expandRanges(scan.ranges)];
  await forEachLimited(addresses, scan.timing.hosts, scan.signal, (ip) => probeAddress(scan, local, ip));
  const arp = await local.readArp();
  addFromTable(scan, local, arp, addresses);
  await secondLook(scan, local, arp, addresses);
  await fillMacGaps(scan, local);
  for (const host of scan.hosts.values()) {
    host.vendor = scan.vendors.lookup(host.mac);
    scan.publish(host);
  }
}

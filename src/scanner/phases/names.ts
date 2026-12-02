/** Phase 2 of a scan: names from multicast DNS, NetBIOS and reverse DNS. */
import type { DiscoveredHost, NameSource } from '@shared/types';
import { mdnsName, netbiosInfo, normalizeMac, reverseDns } from '../../node/probes';
import { forEachLimited, startPhase, type Scan } from './scan';

/** Asks one host for its names and gives it the preferred one as its hostname. */
async function nameHost(scan: Scan, host: DiscoveredHost): Promise<void> {
  const { sockets, timing, vendors } = scan;
  const lookups: [NameSource, Promise<string | undefined>][] = [
    ['mdns', sockets.run(() => mdnsName(host.ip, timing.nameMs))],
    [
      'netbios',
      sockets.run(() => netbiosInfo(host.ip, timing.nameMs)).then((info) => {
        // NetBIOS replies carry the adapter MAC, which fills the gap when the OS hides the ARP table.
        if (!host.mac && info.mac) {
          host.mac = normalizeMac(info.mac) ?? info.mac;
          host.vendor = vendors.lookup(host.mac);
        }
        return info.name;
      }),
    ],
    ['dns', reverseDns(host.ip, timing.nameMs)],
  ];
  for (const [source, lookup] of lookups) {
    const name = await lookup;
    if (name && !host.names.some((n) => n.name.toLowerCase() === name.toLowerCase())) host.names.push({ source, name });
  }
  const preferred =
    host.names.find((n) => n.source === 'mdns') ??
    host.names.find((n) => n.source === 'netbios') ??
    host.names.find((n) => n.source === 'dns');
  if (preferred && !host.hostname) host.hostname = preferred.name.replace(/\.local$/i, '');
  scan.publish(host);
  scan.done++;
  scan.progress();
}

export async function resolveNames(scan: Scan, live: DiscoveredHost[]): Promise<void> {
  startPhase(scan, 'names', live.length);
  await forEachLimited(live, scan.timing.hosts, scan.signal, (host) => nameHost(scan, host));
}

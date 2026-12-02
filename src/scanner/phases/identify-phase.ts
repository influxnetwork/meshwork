/**
 * Phase 4 of a scan: identify. Devices are asked what they are: what they announce on the local
 * network (mDNS services, UPnP descriptions, ONVIF) and what their open web and SSH ports present.
 * The network-wide queries run while the devices are asked one by one.
 */
import type { DiscoveredHost } from '@shared/types';
import { mdnsServices, onvifDiscover, ssdpDiscover } from '../discovery';
import { buildObserved, httpInfo, identifyPorts, sshGreeting, tlsCertificate, type CertificateInfo, type HttpInfo } from '../identify';
import { type Local } from './network';
import { inSubnet, type LocalInterface } from '../../node/interfaces';
import { forEachLimited, startPhase, type Scan } from './scan';

/**
 * The interfaces that reach live hosts directly: the network-wide identify queries go out on each,
 * since multicast only reaches the local segment. Empty when no live host is on a directly
 * attached subnet (a remote scan), and the queries are skipped then.
 */
export function identifyInterfaces(interfaces: LocalInterface[], live: DiscoveredHost[]): LocalInterface[] {
  return interfaces.filter((i) => live.some((h) => h.ip !== i.address && inSubnet(h.ip, i.cidr)));
}

/**
 * Joins per-interface results. Lists seen for one device on several interfaces are joined without
 * repeats; other answers keep the first one.
 */
function mergeMaps<T>(maps: Map<string, T>[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const m of maps)
    for (const [k, v] of m) {
      const seen = out.get(k);
      if (seen === undefined) out.set(k, v);
      else if (Array.isArray(seen) && Array.isArray(v)) out.set(k, [...new Set([...seen, ...v])] as T);
    }
  return out;
}

/** What a device presented on its own ports. */
interface Asked {
  http: HttpInfo[];
  tls?: CertificateInfo;
  ssh?: string;
}

/**
 * Sends the network-wide queries on each interface that reaches live hosts and joins their
 * answers. A collector that fails gives no evidence; it never fails the scan.
 */
function listen(scan: Scan, locals: string[], inScan: Set<string>) {
  const { timing, signal } = scan;
  const quiet = <T,>(p: Promise<Map<string, T>>) => p.catch(() => new Map<string, T>());
  return Promise.all(
    locals.map((local) =>
      Promise.all([
        quiet(mdnsServices(timing.listenMs, signal, undefined, local)),
        quiet(ssdpDiscover(timing.listenMs, signal, { localAddress: local, allow: inScan })),
        quiet(onvifDiscover(timing.listenMs, signal, undefined, local)),
      ]),
    ),
  ).then((perInterface) => [mergeMaps(perInterface.map((r) => r[0])), mergeMaps(perInterface.map((r) => r[1])), mergeMaps(perInterface.map((r) => r[2]))] as const);
}

/** Identifies the live hosts. Returns true when the scan was stopped before what was observed could be written on them. */
export async function identifyHosts(scan: Scan, local: Local, live: DiscoveredHost[]): Promise<boolean> {
  const { timing, signal, sockets } = scan;
  if (!scan.ports.length || !live.length) return false;
  startPhase(scan, 'identify', live.length);
  const locals = identifyInterfaces(local.interfaces, live).map((i) => i.address);
  const announced = listen(scan, locals, new Set(live.map((h) => h.ip)));
  // Long enough for a slow embedded web server, short enough not to hold the scan.
  const wait = Math.max(1500, timing.connectMs * 2);
  const asked = new Map<DiscoveredHost, Asked>();
  // Each device costs at most a few short waits; the socket limit still bounds the connections.
  await forEachLimited(live, Math.max(8, Math.floor(timing.hosts / 2)), signal, async (host) => {
    const p = identifyPorts(host.ports.map((o) => o.port));
    const [plain, secure, tls, ssh] = await Promise.all([
      p.http ? sockets.run(() => httpInfo({ ip: host.ip, port: p.http as number, tls: false }, wait, signal)) : undefined,
      p.https ? sockets.run(() => httpInfo({ ip: host.ip, port: p.https as number, tls: true }, wait, signal)) : undefined,
      p.https ? sockets.run(() => tlsCertificate(host.ip, p.https as number, wait, signal)) : undefined,
      p.ssh ? sockets.run(() => sshGreeting(host.ip, p.ssh as number, wait, signal)) : undefined,
    ]);
    asked.set(host, { http: [plain, secure].filter((h): h is HttpInfo => !!h), tls, ssh });
    scan.done++;
    scan.progress();
  });
  const [services, upnp, onvif] = await announced;
  if (signal.aborted) return true;
  for (const host of live) {
    const a = asked.get(host);
    const observed = buildObserved({ services: services.get(host.ip), upnp: upnp.get(host.ip), onvif: onvif.get(host.ip), http: a?.http, tls: a?.tls, ssh: a?.ssh });
    if (observed) host.observed = observed;
  }
  return false;
}

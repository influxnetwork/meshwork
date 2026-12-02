/** Phase 5 of a scan: the IPv6 addresses of each host, its classification and its risks. */
import type { DiscoveredHost } from '@shared/types';
import { classify } from '../analysis';
import { evaluateRisks } from '@shared/risks';
import { addressesByMac, ipv6Scope, multicastPing6, readNeighbors6, type Neighbor6 } from '../../node/probes';
import type { Local } from './network';
import { startPhase, type Scan } from './scan';

/** IPv6: one multicast ping fills the neighbour table; addresses are joined to devices by MAC later. */
export async function readNeighbours6(scan: Scan, local: Local): Promise<Neighbor6[]> {
  const { attached } = local;
  if (!attached?.name) return [];
  await multicastPing6(attached.name, attached.scopeId);
  return (scan.readNeighbors6 ?? readNeighbors6)().catch(() => []);
}

/** Gives each live host its IPv6 addresses, its type and its risks, and sends it. */
export function analyse(scan: Scan, local: Local, live: DiscoveredHost[], neighbors6: Neighbor6[]): void {
  const { own, interfaces, attached, gateways } = local;
  startPhase(scan, 'analysis', live.length);
  const v6ByMac = addressesByMac(neighbors6, process.platform === 'win32' ? undefined : attached?.name);
  for (const host of live) {
    if (own.has(host.ip)) {
      const mine = (interfaces.find((i) => i.address === host.ip)?.ipv6 ?? []).filter((a) => ipv6Scope(a));
      if (mine.length) host.ipv6 = addressesByMac(mine.map((address) => ({ address, mac: 'self' }))).get('self');
    } else if (host.mac && v6ByMac.has(host.mac)) {
      host.ipv6 = v6ByMac.get(host.mac);
    }
    Object.assign(host, classify(host, gateways));
    if (host.evidence.length === 0 && own.has(host.ip)) host.evidence.push('this computer');
    host.risks = evaluateRisks(host);
    scan.publish(host);
    scan.done++;
  }
}

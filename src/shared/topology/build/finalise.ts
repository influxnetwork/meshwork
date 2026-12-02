/** Map builder stage: short port names, the VLANs of each link and the assembly of the result. */
import type { GearDevice } from '../../types';
import { inCidr } from '../../net/ipv4';
import { shortPort } from '../ports';
import { type MapEdge, type Topology } from '../types';
import { type Builder } from './draft';
import type { ExtraLinks } from './extra-links';
import type { GearIndex } from './gear-index';
import type { Ways } from './ways-out';

/**
 * The node an address with no known port is behind: the device heard on the router port that
 * carries its network, else the router that holds that network.
 */
export function holderOfAddress(known: Pick<GearIndex, 'gearOf' | 'routerOf'>, b: Builder, ip: string): string | undefined {
  const { gearOf, routerOf } = known;
  const carrier = b.edges.find((e) => e.routes?.some((r) => inCidr(ip, r.network)));
  // An unmanaged switch drawn between two managed devices holds no network: the device above it does.
  const upper = (id: string) => (id.startsWith('segment:above:') ? (b.edges.find((e) => e.target === id)?.source ?? id) : id);
  if (carrier) return gearOf.has(carrier.target) || carrier.target.startsWith('segment:above:') ? upper(carrier.source) : carrier.target;
  return routerOf(ip);
}

/** Gives the port names their short form and each link its VLANs, and puts the result together. */
export function assemble(known: Pick<GearIndex, 'devices' | 'iface'> & Pick<Ways, 'roots'> & ExtraLinks, b: Builder): Topology {
  const { devices, roots, redundant, peers } = known;
  shortenPortNames(b);
  markVlans(known, [...b.edges, ...redundant, ...peers]);
  const vlans = new Map<number, string | undefined>();
  for (const d of devices) for (const v of d.vlans ?? []) if (!vlans.get(v.id)) vlans.set(v.id, v.name);
  const topology: Topology = {
    nodes: b.nodes,
    edges: b.edges,
    confirmed: true,
    redundant: redundant.length ? redundant : undefined,
    roots,
    peers: peers.length ? peers : undefined,
    vlans: vlans.size ? [...vlans].sort((x, y) => x[0] - y[0]).map(([id, name]) => ({ id, name })) : undefined,
  };
  return topology;
}

/** Long interface names are shown in their usual short form on the map. */
function shortenPortNames(b: Builder): void {
  for (const e of b.edges) {
    if (e.sourcePort) e.sourcePort = shortPort(e.sourcePort);
    if (e.targetPort) e.targetPort = shortPort(e.targetPort);
    if (e.sourcePortsAll) e.sourcePortsAll = shortPort(e.sourcePortsAll);
  }
  for (const n of b.nodes) if (n.port) n.port = shortPort(n.port);
}

/** VLANs of each link: those of the switch port its traffic is measured on. */
function markVlans(known: Pick<GearIndex, 'devices' | 'iface'>, edges: MapEdge[]): void {
  const { devices, iface } = known;
  for (const e of edges) {
    if (!e.traffic) continue;
    const port = iface(devices.find((d) => d.ip === e.traffic?.ip) as GearDevice, e.traffic.ifIndex);
    if (port?.pvid || port?.tagged?.length) e.vlan = { pvid: port.pvid, tagged: port.tagged };
  }
}

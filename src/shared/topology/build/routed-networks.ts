/** Map builder stage: the networks and VLANs on router interfaces. */
import type { GearDevice, GearInterface } from '../../types';
import { inCidr } from '../../net/ipv4';
import { cidrOf, isPrivateIp } from '../addresses';
import { switchesFrames } from '../classify';
import { TUNNEL } from '../ports';
import { type RoutedVlan } from '../types';
import { isVlanInterface, vlanOfInterface } from '../vlan';
import type { Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Heard } from './neighbours';
import type { Ways } from './ways-out';

/** Network → the managed devices with an address in it, each with the interface that holds it. */
export type NetNodes = ReadonlyMap<string, ReadonlyMap<string, GearInterface | undefined>>;

type Known = GearIndex & Pick<Ways, 'wayOut' | 'exits'> & Pick<Heard, 'behind'>;
type Address = NonNullable<GearDevice['addresses']>[number];

/** A routing device while its networks are placed. */
interface Router {
  d: GearDevice;
  /** The id of its node. */
  self: string;
  /** Its addresses that can serve a network, on interfaces that are up. */
  own: Address[];
  /** On the gateway, the address that serves the scanned network. */
  lan?: Address;
  /** The network of `lan`. */
  thisNet?: string;
  /** The interface its way out leaves through. */
  egress?: number;
  /** True when it is a switch that routes between several VLANs. */
  routesVlans: boolean;
}

/** One address of a router, with the interface and the network it is on. */
interface Served {
  x: Address;
  port?: GearInterface;
  net: string;
  vlan?: number;
  /** The name of the physical port: the port itself, or the one a VLAN subinterface is on. */
  physical?: string;
}

/** The separate networks drawn so far, and which managed devices are on each network. */
interface Networks {
  netNodes: NetNodes;
  seenNets: Set<string>;
}

const byVlan = (p: RoutedVlan, q: RoutedVlan) => (p.vlan ?? 0) - (q.vlan ?? 0) || p.port.localeCompare(q.port);

/**
 * The networks each router serves, from the addresses of its interfaces: shown on the cable or
 * the neighbour its port leads to, on the router itself when it routes between its VLANs, or as
 * a separate network behind it. Returns which managed devices are on each network.
 *
 * A router that answers SNMP tells which interface carries which network. The interface its
 * default route leaves through is its way out; on the gateway, the one holding the gateway
 * address serves this network. A network on a cabled port, or on a VLAN subinterface of one, is
 * shown on that cable. Any other network no other managed device is on is a separate network
 * (isolated ports, VLANs, tunnels) behind the router.
 */
export function drawRoutedNetworks(known: Known, draft: Draft): NetNodes {
  const nets: Networks = { netNodes: networkNodes(known), seenNets: new Set() };
  for (const d of known.devices) {
    const r = routerFacts(known, d);
    if (!r) continue;
    cableLanEnds(known, draft, r);
    const routed: RoutedVlan[] = [];
    for (const x of r.own) {
      const s = served(known, r, x);
      if (!s) continue;
      const route = routeOnCarrier(known, draft, r, s) ?? routeOnVlanInterface(r, s);
      if (route) routed.push(route);
      else if (isSeparate(known, r, s, nets)) drawSeparateNetwork(draft, r, s, nets);
    }
    const mapNode = draft.b.nodes.find((n) => n.id === r.self);
    if (mapNode && routed.length) mapNode.routes = routed.sort(byVlan);
  }
  return nets.netNodes;
}

/** Network → the managed devices with an address in it, each with the interface that holds it. */
function networkNodes(known: Known): NetNodes {
  const { devices, iface, gearId } = known;
  const netNodes = new Map<string, Map<string, GearInterface | undefined>>();
  for (const d of devices) {
    for (const x of d.addresses ?? []) {
      if (x.ip === '0.0.0.0' || x.ip.startsWith('127.') || x.prefix <= 0 || x.prefix >= 32) continue;
      const net = cidrOf(x.ip, x.prefix);
      netNodes.set(net, (netNodes.get(net) ?? new Map()).set(gearId.get(d.ip) as string, iface(d, x.ifIndex)));
    }
  }
  return netNodes;
}

/** What is needed to place the networks of a device that routes, or is the gateway; nothing for any other device. */
function routerFacts(known: Known, d: GearDevice): Router | undefined {
  const { gatewayNode, iface, gatewayIp, gearId, wayOut, exits } = known;
  const self = gearId.get(d.ip) as string;
  const isGw = self === gatewayNode;
  if (!d.addresses?.length || (!d.forwarding && !isGw)) return undefined;
  const up = (ifIndex: number) => iface(d, ifIndex)?.up !== false;
  const own = d.addresses.filter((x) => x.ip !== '0.0.0.0' && !x.ip.startsWith('127.') && x.prefix > 0 && x.prefix < 32 && up(x.ifIndex));
  const lan = isGw ? own.find((x) => x.ip === gatewayIp) : undefined;
  const egress = exits.get(self)?.iface?.ifIndex ?? wayOut.get(d.ip)?.ifIndex;
  const thisNet = lan ? cidrOf(lan.ip, lan.prefix) : undefined;
  const svis = own.filter((x) => isVlanInterface(iface(d, x.ifIndex)?.name)).length;
  return { d, self, own, lan, thisNet, egress, routesVlans: switchesFrames(d) && svis > 1 };
}

/** On the gateway, a cable whose end at the gateway names no port is on the interface that serves the scanned network. */
function cableLanEnds(known: Known, draft: Draft, r: Router): void {
  const lanIface = r.lan ? known.iface(r.d, r.lan.ifIndex) : undefined;
  if (!lanIface) return;
  const { cables, setEnd } = draft.cabling;
  for (const c of cables.values()) {
    if ((c.a === r.self || c.b === r.self) && !c.ends.get(r.self)?.port) setEnd(c, r.self, { iface: lanIface, ip: r.d.ip });
  }
}

/** An address of a router with its interface and network, when a network is served on it. */
function served(known: Known, r: Router, x: Address): Served | undefined {
  // An address in 169.254.0.0/16 is one a device gives itself, and is never routed: no network
  // is served on it, unless it is the gateway address of the scanned network.
  if (x.ip.startsWith('169.254.') && x !== r.lan) return undefined;
  const port = known.iface(r.d, x.ifIndex);
  // The network the default route leaves through is the way out, not a network served, unless
  // it is one of the VLANs a switch routes between.
  const servedVlan = r.routesVlans && isVlanInterface(port?.name);
  if (x.ifIndex === r.egress && !servedVlan) return undefined;
  const net = cidrOf(x.ip, x.prefix);
  // A shared address is a second address in a network the router names by its own address,
  // also when it is the gateway address of the scanned network.
  if (known.sharedIps.has(x.ip) && r.own.some((y) => y !== x && !known.sharedIps.has(y.ip) && cidrOf(y.ip, y.prefix) === net)) return undefined;
  const vlan = vlanOfInterface(port?.name);
  const physical = vlan !== undefined ? port?.name.replace(/\.\d+$/, '') : port?.name;
  return { x, port, net, vlan, physical };
}

/**
 * A network on a cabled port, or on a VLAN subinterface of one, lives behind that cable; so does
 * one on a port where the router hears a neighbour that is not managed. The route is noted on
 * that cable or link, and returned.
 */
function routeOnCarrier(known: Known, draft: Draft, r: Router, s: Served): RoutedVlan | undefined {
  const { x, port, net, vlan, physical } = s;
  const { d, self } = r;
  const onPort = (name?: string) => !!name && !!physical && (name === physical || name.replace(/\.\d+$/, '') === physical);
  const carrier = [...draft.cabling.cables.values()].find((c) => (c.a === self || c.b === self) && onPort(c.ends.get(self)?.iface?.name));
  const physicalIface = d.interfaces.find((i) => i.name === physical);
  const heard = physicalIface ? known.behind.get(`${d.ip}|${physicalIface.ifIndex}`) : undefined;
  const heardLink = heard ? draft.b.edges.find((e) => e.source === self && e.target === heard) : undefined;
  if (!((carrier || heardLink) && port && (vlan !== undefined || x !== r.lan))) return undefined;
  const route = { vlan, network: net, ip: x.ip, port: port.name };
  const end = carrier?.ends.get(self);
  if (end) {
    end.routes = [...(end.routes ?? []), route].sort(byVlan);
  } else if (heardLink) {
    heardLink.routes = [...(heardLink.routes ?? []), route].sort(byVlan);
  }
  return route;
}

/** A switch that routes between its VLANs: each VLAN interface is a network it serves. */
function routeOnVlanInterface(r: Router, s: Served): RoutedVlan | undefined {
  const { x, port, net, vlan, physical } = s;
  if (port && vlan !== undefined && r.routesVlans && port.name === physical) return { vlan, network: net, ip: x.ip, port: port.name };
  return undefined;
}

/**
 * True when a network a router serves is drawn as a node of its own. Not the scanned network;
 * nor a network other managed devices are on too, which is part of the map already; nor one whose
 * devices the scan found, which hang from this router. A public network is its provider's.
 */
function isSeparate(known: Known, r: Router, s: Served, nets: Networks): boolean {
  const { x, net } = s;
  if (x === r.lan || net === r.thisNet) return false;
  if ((nets.netNodes.get(net)?.size ?? 0) > 1 || nets.seenNets.has(net) || !isPrivateIp(x.ip)) return false;
  return !known.rest.some((a) => !known.gearId.has(a.ip) && inCidr(a.ip, net));
}

/** Draws a network behind a router as a node of its own, on the interface that holds it. */
function drawSeparateNetwork(draft: Draft, r: Router, s: Served, nets: Networks): void {
  const { x, port, net, vlan } = s;
  nets.seenNets.add(net);
  const id = `net:${net}`;
  const tunnel = !!port && TUNNEL.test(port.name);
  draft.b.node({
    id,
    kind: 'device',
    label: net,
    detail: `${tunnel ? 'VPN tunnel' : vlan ? `VLAN ${vlan}` : 'Separate network'} on ${port?.name ?? 'its own interface'} · gateway ${x.ip}`,
    network: net,
  });
  draft.b.link({
    source: r.self,
    target: id,
    inferred: false,
    sourcePort: port?.name,
    speedMbps: port?.speedMbps,
    traffic: port ? { ip: r.d.ip, ifIndex: port.ifIndex } : undefined,
  });
}

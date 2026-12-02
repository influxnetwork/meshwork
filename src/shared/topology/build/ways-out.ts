/** Map builder stage: default routes, the devices that head a tree and the way out of each tree. */
import { followDefaultRoutes } from '../../default-routes';
import type { GearDevice, GearInterface } from '../../types';
import { inCidr } from '../../net/ipv4';
import { ipKey, cidrOf, isPrivateIp } from '../addresses';
import { isPhysicalPort, TUNNEL } from '../ports';
import { type MapNode, INTERNET_ID } from '../types';
import type { Builder, Draft } from './draft';
import type { GearIndex } from './gear-index';

/** The way out of a tree: where the device heading it sends traffic for other networks. */
interface Exit {
  kind: 'internet' | 'upstream' | 'assumed';
  nextHop?: string;
  iface?: GearInterface;
  ip?: string;
  /** True when no default route was read and the way out was worked out from the networks the device holds. */
  deduced?: boolean;
}

/** Where traffic for other networks goes, and the trees that follow from it. */
export interface Ways {
  /** Device address → where its default route leads. */
  wayOut: ReturnType<typeof followDefaultRoutes>;
  /** Node heading a tree → its way out. */
  exits: ReadonlyMap<string, Exit>;
  /** Node → the node its default route leads to. */
  routeParent: ReadonlyMap<string, string>;
  /** The nodes heading a tree, the gateway's tree first. */
  heads: string[];
  /** The nodes drawn for the ways out, one per tree, in the order of `heads`. */
  roots: string[];
  /** Node heading a tree → the node drawn for its way out. */
  exitNode: ReadonlyMap<string, string>;
  /** Device address → the port where it learned the gateway's MAC address. */
  uplink: ReadonlyMap<string, number | undefined>;
}

type Address = NonNullable<GearDevice['addresses']>[number];

/** Where the default routes lead, while they are being followed. */
interface Routes {
  wayOut: Ways['wayOut'];
  exits: Map<string, Exit>;
  routeParent: Map<string, string>;
}

/**
 * Follows the default routes: which device each one leads to, which devices head a tree of their
 * own and what their way out is. Draws one node per way out, linked to the head of its tree, and
 * the equipment a route leads to that the scan found but was not read.
 */
export function drawWaysOut(known: GearIndex, draft: Draft): Ways {
  const { devices, gatewayNode, rest, gearOf } = known;
  // Where each routing device sends traffic for other networks. A device whose next hop is not a
  // managed device is a way out of the managed network, and heads a tree of its own.
  const routes: Routes = { wayOut: followDefaultRoutes(devices), exits: new Map(), routeParent: new Map() };
  const { wayOut, exits, routeParent } = routes;
  for (const d of devices) followRoute(known, draft, d, routes);
  // The tree the gateway is in comes first.
  const first = topOf(gatewayNode, routeParent);
  if (!exits.has(first)) exits.set(first, exitOfFirstTree(known, first));
  const headIp = (node: string) => ipKey(gearOf.get(node)?.ip ?? rest.find((a) => a.id === node)?.ip ?? '');
  const heads = [first, ...[...exits.keys()].filter((h) => h !== first).sort((x, y) => headIp(x) - headIp(y))];
  const { roots, exitNode } = drawExits(draft.b, heads, exits);
  return { wayOut, exits, routeParent, heads, roots, exitNode, uplink: uplinks(known) };
}

/** Notes where the default route of one device leads: to another node, or out of the managed network. */
function followRoute(known: GearIndex, draft: Draft, d: GearDevice, routes: Routes): void {
  const { gatewayNode, byIpAddr, iface, gearId } = known;
  const { wayOut, exits, routeParent } = routes;
  const node = gearId.get(d.ip) as string;
  const way = wayOut.get(d.ip);
  if (!way || (!d.forwarding && node !== gatewayNode)) return;
  if (way.via) {
    const to = gearId.get(way.via);
    if (to && to !== node) routeParent.set(node, to);
    return;
  }
  if (leadsToGateway(known, d, way.nextHop)) {
    routeParent.set(node, gatewayNode);
    return;
  }
  // A private next hop the scan found (a firewall or modem that was not read) heads the tree.
  const upstream = isPrivateIp(way.nextHop) ? byIpAddr.get(way.nextHop) : undefined;
  if (upstream) {
    draft.b.node({ id: upstream.id, kind: 'device', assetId: upstream.id });
    draft.placed.add(upstream.id);
    routeParent.set(node, upstream.id);
    if (!exits.has(upstream.id)) exits.set(upstream.id, { kind: 'assumed' });
    return;
  }
  exits.set(node, { kind: isPrivateIp(way.nextHop) ? 'upstream' : 'internet', nextHop: way.nextHop, iface: iface(d, way.ifIndex), ip: d.ip });
}

/**
 * True when the next hop of a device other than the gateway is the gateway, which was not read:
 * the device hangs from it, by a cable when one is known, else by this route. A next hop no
 * device owns, on a device that sees the gateway on one of its ports, is another address of the
 * gateway.
 */
function leadsToGateway(known: GearIndex, d: GearDevice, nextHop: string): boolean {
  const { gatewayNode, byIpAddr, gatewayMac, isGateway, gearId, gearOf } = known;
  if (gearId.get(d.ip) === gatewayNode) return false;
  if (isGateway(nextHop)) return true;
  return !gearOf.has(gatewayNode) && !!gatewayMac && d.fdb.some((f) => f.mac === gatewayMac) && isPrivateIp(nextHop) && !byIpAddr.has(nextHop);
}

/** The node at the top of the row of default routes that starts at `node`. */
function topOf(node: string, routeParent: ReadonlyMap<string, string>): string {
  const seen = new Set<string>();
  let at = node;
  while (routeParent.has(at) && !seen.has(at)) {
    seen.add(at);
    at = routeParent.get(at) as string;
  }
  return at;
}

/**
 * The way out of the tree the gateway is in, when no default route gave it. It keeps an assumed
 * one, unless its head holds a public address: that interface is its internet side. With neither,
 * and no default route given at all, it still leaves through one of its networks, when one alone
 * can be it; the address the head resolved there is the next hop.
 */
function exitOfFirstTree(known: GearIndex, first: string): Exit {
  const { iface, gearOf } = known;
  const g = gearOf.get(first);
  if (!g) return { kind: 'assumed' };
  const pub = g.addresses?.find((x) => x.ip !== '0.0.0.0' && !x.ip.startsWith('127.') && x.prefix > 0 && x.prefix < 32 && !isPrivateIp(x.ip) && iface(g, x.ifIndex)?.up !== false);
  if (pub) return { kind: 'internet', iface: iface(g, pub.ifIndex), ip: g.ip };
  const ways = g.defaultRoute ? [] : (g.addresses ?? []).filter((x) => canBeWayOut(known, g, x));
  const way = ways.length === 1 ? ways[0] : undefined;
  return way ? { kind: 'upstream', nextHop: resolvedBeyond(g, way)[0]?.ip, iface: iface(g, way.ifIndex), ip: g.ip, deduced: true } : { kind: 'assumed' };
}

/** The addresses a device resolved in the network of one of its own, other than that one. */
function resolvedBeyond(g: GearDevice, x: { ip: string; prefix: number }) {
  return (g.arp ?? []).filter((e) => e.ip !== x.ip && inCidr(e.ip, cidrOf(x.ip, x.prefix)));
}

/**
 * True when the network of an address can be the one a device leaves through: a private one on
 * a physical port, where the scan found no device, no other managed device has an address, and
 * the device resolved one address exactly (a network it serves holds more).
 */
function canBeWayOut(known: GearIndex, g: GearDevice, x: Address): boolean {
  const { devices, rest, iface, gatewayIp } = known;
  const port = iface(g, x.ifIndex);
  if (!port || port.up === false || !isPhysicalPort(port.name) || TUNNEL.test(port.name)) return false;
  if (!isOwnPrivateAddress(known, x)) return false;
  const net = cidrOf(x.ip, x.prefix);
  if ((gatewayIp && inCidr(gatewayIp, net)) || rest.some((a) => inCidr(a.ip, net))) return false;
  if (devices.some((d) => d !== g && [d.ip, ...(d.addresses ?? []).map((y) => y.ip)].some((ip) => inCidr(ip, net)))) return false;
  return resolvedBeyond(g, x).length === 1;
}

/** True when an address is a private one of a network, given by configuration and not shared with other routers. */
function isOwnPrivateAddress(known: Pick<GearIndex, 'sharedIps'>, x: Address): boolean {
  if (x.ip === '0.0.0.0' || x.ip.startsWith('127.') || x.prefix <= 0 || x.prefix >= 32) return false;
  return isPrivateIp(x.ip) && !x.ip.startsWith('169.254.') && !known.sharedIps.has(x.ip);
}

/** Draws the node of each way out, linked to the head of its tree, in the order of `heads`. */
function drawExits(b: Builder, heads: string[], exits: ReadonlyMap<string, Exit>): Pick<Ways, 'roots' | 'exitNode'> {
  const roots: string[] = [];
  const exitNode = new Map<string, string>();
  b.unlink(INTERNET_ID);
  heads.forEach((head, i) => {
    const exit = exits.get(head) as Exit;
    const id = i === 0 ? INTERNET_ID : `internet:${head}`;
    exitNode.set(head, id);
    b.node({ id, kind: 'internet' });
    const node = b.nodes.find((n) => n.id === id) as MapNode;
    if (exit.nextHop) node.ip = exit.nextHop;
    if (exit.kind === 'upstream')
      Object.assign(node, {
        label: 'Upstream',
        detail: exit.deduced
          ? 'The network this router leaves through: the only one it holds that it does not serve. Its default route was not given, and what lies beyond was not read.'
          : 'The next hop of the default route. It was not read, so what lies beyond it is not known.',
      });
    roots.push(id);
    b.link({
      source: id,
      target: head,
      inferred: exit.kind === 'assumed',
      targetPort: exit.iface?.name,
      speedMbps: exit.iface?.speedMbps,
      traffic: exit.iface && exit.ip ? { ip: exit.ip, ifIndex: exit.iface.ifIndex } : undefined,
    });
  });
  return { roots, exitNode };
}

/** Uplink of each managed device: the port where it learned the gateway's MAC address. */
function uplinks(known: GearIndex): Map<string, number | undefined> {
  const { devices, gatewayNode, gatewayMac, gearId } = known;
  const uplink = new Map<string, number | undefined>();
  for (const d of devices) uplink.set(d.ip, gatewayMac && gearId.get(d.ip) !== gatewayNode ? d.fdb.find((f) => f.mac === gatewayMac)?.ifIndex : undefined);
  return uplink;
}

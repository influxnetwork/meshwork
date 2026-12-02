/** Map builder stage: the cables walked into trees, the devices hung by their route and those nothing reaches. */
import type { GearDevice } from '../../types';
import { ipKey } from '../addresses';
import { TUNNEL } from '../ports';
import { type MapEdge } from '../types';
import { vlanOfInterface } from '../vlan';
import { trafficOn, type Cable } from './cables';
import type { Builder, Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Heard } from './neighbours';
import type { Ways } from './ways-out';

/** The trees the walk of the cables made. */
export interface Tree {
  /** The nodes that hang from a tree. */
  attached: ReadonlySet<string>;
  /** Node → the head of its tree. */
  treeOf: ReadonlyMap<string, string>;
  /** The cables the walk followed. */
  inTree: ReadonlySet<Cable>;
}

type Known = GearIndex & Pick<Ways, 'wayOut' | 'routeParent' | 'heads'> & Pick<Heard, 'through'>;

/** The walk while it is under way: the trees so far, and the cables there are to follow. */
interface Walk {
  b: Builder;
  /** The cables with a port spanning tree blocks. */
  blocked: ReadonlySet<Cable>;
  /** Node → the cables that end at it. */
  cablesAt: ReadonlyMap<string, Cable[]>;
  attached: Set<string>;
  treeOf: Map<string, string>;
  inTree: Set<Cable>;
}

/**
 * Hangs every managed device from a tree: by the cables walked from the heads, then by its
 * default route, then, when nothing reaches it, under the router of its network. Cables a
 * spanning tree blocks are followed last, so the tree drawn is the one traffic really takes.
 */
export function walkTrees(known: Known, draft: Draft): Tree {
  const w = newWalk(known.heads, draft);
  // Cables are followed from every head at once, so a device joins the tree of the head nearest to it.
  walkFrom(w, known.heads, false);
  while (hangNextByRoute(known, w));
  hangUnreached(known, w);
  walkFrom(w, [...w.attached], true);
  linkPassedNeighbours(known, draft.b);
  return { attached: w.attached, treeOf: w.treeOf, inTree: w.inTree };
}

/**
 * A walk with only the heads in their trees. Of the states of spanning tree only "blocking"
 * counts: listening and learning are passing states, and broken ports carry nothing.
 */
function newWalk(heads: string[], draft: Draft): Walk {
  const { cables } = draft.cabling;
  const blocked = new Set([...cables.values()].filter((c) => [...c.ends.values()].some((e) => e.iface?.stp === 'blocking')));
  const cablesAt = new Map<string, Cable[]>();
  for (const c of cables.values()) for (const n of [c.a, c.b]) cablesAt.set(n, [...(cablesAt.get(n) ?? []), c]);
  return { b: draft.b, blocked, cablesAt, attached: new Set<string>(heads), treeOf: new Map<string, string>(heads.map((h) => [h, h])), inTree: new Set<Cable>() };
}

/**
 * Walks the cables from `start`: each piece of gear hangs from the one closer to the head, with
 * the parent's port at the top end and the child's (its uplink) at the bottom.
 */
function walkFrom(w: Walk, start: string[], useBlocked: boolean): void {
  const queue = [...start];
  while (queue.length) {
    const parent = queue.shift() as string;
    for (const c of w.cablesAt.get(parent) ?? []) {
      if (!useBlocked && w.blocked.has(c)) continue;
      const child = c.a === parent ? c.b : c.a;
      if (w.attached.has(child)) continue;
      w.attached.add(child);
      w.treeOf.set(child, w.treeOf.get(parent) as string);
      w.inTree.add(c);
      queue.push(child);
      w.b.link(cableLink(c, parent, child));
    }
  }
}

/** The link for a cable of a tree. Traffic and PoE are read on whichever end is a measured switch port, the parent's first. */
function cableLink(c: Cable, parent: string, child: string): Omit<MapEdge, 'id'> {
  const top = c.ends.get(parent) ?? {};
  const bottom = c.ends.get(child) ?? {};
  return {
    source: parent,
    target: child,
    inferred: false,
    sourcePort: top.port,
    targetPort: bottom.port,
    speedMbps: top.iface?.speedMbps ?? bottom.iface?.speedMbps,
    poe: top.iface?.poe,
    poeWatts: top.iface?.poeWatts,
    traffic: trafficOn(top, bottom),
    routes: top.routes ?? bottom.routes,
    routesAtTarget: (!top.routes && !!bottom.routes) || undefined,
    bundle: c.bundled ? { cables: c.bundled, sourcePorts: top.members, targetPorts: bottom.members } : undefined,
  };
}

/**
 * Hangs one device no cable reaches from the device its default route leads to, by the
 * interfaces the route runs over; false when no device is ready for it. One device at a time,
 * lowest address first: what its cables reach is placed before the next device is hung, so cables
 * always win over routes whatever order the devices were read in.
 */
function hangNextByRoute(known: Known, w: Walk): boolean {
  const { gearOf, routeParent, through } = known;
  const ready = [...gearOf]
    .filter(([id]) => !w.attached.has(id) && w.attached.has(routeParent.get(id) ?? ''))
    .sort(([, x], [, y]) => ipKey(x.ip) - ipKey(y.ip));
  const next = ready[0];
  if (!next) return false;
  const [id, d] = next;
  const parent = routeParent.get(id) as string;
  // Its way out passes a neighbour that is drawn above it already, with the cable between them.
  const passed = through.get(id);
  if (passed?.hang) {
    passed.hang();
    passed.hang = undefined;
  } else w.b.link(routeLink(known, parent, id, d));
  w.attached.add(id);
  w.treeOf.set(id, w.treeOf.get(parent) as string);
  walkFrom(w, [id], false);
  return true;
}

/** The link between a device and the one its default route leads to. */
function routeLink(known: Known, parent: string, id: string, d: GearDevice): Omit<MapEdge, 'id'> {
  const { iface, gearOf, wayOut } = known;
  const way = wayOut.get(d.ip);
  const egress = iface(d, way?.ifIndex);
  const parentGear = gearOf.get(parent);
  const held = parentGear?.addresses?.find((x) => x.ip === way?.nextHop);
  const parentPort = parentGear && held ? iface(parentGear, held.ifIndex) : undefined;
  return {
    source: parent,
    target: id,
    // The route names a physical or tunnel interface: the link is on it. Through a VLAN
    // interface the cabling between the two is not known.
    inferred: !egress || vlanOfInterface(egress.name) !== undefined,
    sourcePort: parentPort?.name,
    targetPort: egress && vlanOfInterface(egress.name) === undefined ? egress.name : undefined,
    speedMbps: egress?.speedMbps,
    traffic: egress ? { ip: d.ip, ifIndex: egress.ifIndex } : undefined,
    tunnel: (!!egress && TUNNEL.test(egress.name)) || undefined,
  };
}

/**
 * Devices nothing reaches yet, routers first: each is assumed under the router of its network,
 * and what its own cables and routes reach is placed from it before the next one is looked at.
 */
function hangUnreached(known: Known, w: Walk): void {
  const { gatewayNode, gearOf, routerOf } = known;
  for (;;) {
    const left = [...gearOf].filter(([id]) => !w.attached.has(id)).sort(([, x], [, y]) => Number(!!y.forwarding) - Number(!!x.forwarding) || ipKey(x.ip) - ipKey(y.ip));
    const next = left[0];
    if (!next) break;
    const [id, d] = next;
    const holder = routerOf(d.ip, id);
    const parent = holder && w.attached.has(holder) ? holder : gatewayNode;
    w.b.link({ source: parent, target: id, inferred: true });
    w.attached.add(id);
    w.treeOf.set(id, w.treeOf.get(parent) as string);
    walkFrom(w, [id], false);
    while (hangNextByRoute(known, w));
  }
}

/** A device a cable placed before its route did: the neighbour on its way out hangs below it. */
function linkPassedNeighbours(known: Known, b: Builder): void {
  const { iface, gearOf, wayOut, through } = known;
  for (const [self, passed] of through) {
    if (!passed.hang || b.edges.some((e) => e.target === passed.id)) continue;
    const d = gearOf.get(self);
    const port = d ? iface(d, wayOut.get(d.ip)?.ifIndex) : undefined;
    b.link({ source: self, target: passed.id, inferred: false, sourcePort: port?.name, speedMbps: port?.speedMbps, traffic: d && port ? { ip: d.ip, ifIndex: port.ifIndex } : undefined });
  }
}

/** Map builder stage: redundant links and links between trees. */
import type { GearDevice, GearInterface } from '../../types';
import { TUNNEL, shortPort } from '../ports';
import { type MapEdge } from '../types';
import { trafficOn, type Cable, type Cabling } from './cables';
import type { GearIndex } from './gear-index';
import type { NetNodes } from './routed-networks';
import type { Tree } from './tree-walk';
import type { Ways } from './ways-out';

/** The links drawn over the trees rather than as part of them. */
export interface ExtraLinks {
  /** Cables between two devices of one tree that the walk did not need. */
  redundant: MapEdge[];
  /** Links between devices of different trees. */
  peers: MapEdge[];
}

type Known = Pick<GearIndex, 'gearOf'> & Pick<Ways, 'heads'> & Tree & { netNodes: NetNodes };

/**
 * The links that are not part of a tree: cables whose two ends hang from it by another path,
 * cables between two trees, and routers of different trees that share a point-to-point network
 * or a tunnel.
 */
export function extraLinks(known: Known, cabling: Cabling): ExtraLinks {
  const { heads, attached, treeOf, inTree } = known;
  const redundant: MapEdge[] = [];
  const peers: MapEdge[] = [];
  const headOrder = (node: string) => heads.indexOf(treeOf.get(node) as string);
  for (const c of cabling.cables.values()) {
    // Cables the walk did not need: both ends already hang from the tree by another path.
    if (inTree.has(c) || !attached.has(c.a) || !attached.has(c.b)) continue;
    // A cable between two trees joins devices whose trees each have their own way out.
    if (treeOf.get(c.a) !== treeOf.get(c.b)) {
      const [x, y] = headOrder(c.a) <= headOrder(c.b) ? [c.a, c.b] : [c.b, c.a];
      peers.push(peerLink(c, x, y, peers));
    } else redundant.push(redundantLink(c, redundant));
  }
  joinOverNetworks(known, peers, headOrder);
  return { redundant, peers };
}

/** The link for a cable between `x` and `y`, devices of different trees; `peers` holds the ones made so far. */
function peerLink(c: Cable, x: string, y: string, peers: MapEdge[]): MapEdge {
  const ex = c.ends.get(x) ?? {};
  const ey = c.ends.get(y) ?? {};
  return {
    id: `${x}~${y}${peers.some((e) => e.source === x && e.target === y) ? `~${peers.length}` : ''}`,
    source: x,
    target: y,
    inferred: false,
    sourcePort: ex.port ? shortPort(ex.port) : undefined,
    targetPort: ey.port ? shortPort(ey.port) : undefined,
    speedMbps: ex.iface?.speedMbps ?? ey.iface?.speedMbps,
    traffic: trafficOn(ex, ey),
    routes: ex.routes ?? ey.routes,
    routesAtTarget: (!ex.routes && !!ey.routes) || undefined,
    bundle: c.bundled ? { cables: c.bundled, sourcePorts: ex.members, targetPorts: ey.members } : undefined,
  };
}

/** The link for a cable between two devices of one tree; `redundant` holds the ones made so far. */
function redundantLink(c: Cable, redundant: MapEdge[]): MapEdge {
  const from = c.ends.get(c.a) ?? {};
  const to = c.ends.get(c.b) ?? {};
  const blockedEnd = [c.a, c.b].find((n) => c.ends.get(n)?.iface?.stp === 'blocking');
  const twin = redundant.filter((e) => e.source === c.a && e.target === c.b).length;
  return {
    id: twin ? `${c.a}~${c.b}~${twin}` : `${c.a}~${c.b}`,
    source: c.a,
    target: c.b,
    inferred: false,
    sourcePort: from.port ? shortPort(from.port) : undefined,
    targetPort: to.port ? shortPort(to.port) : undefined,
    speedMbps: from.iface?.speedMbps ?? to.iface?.speedMbps,
    traffic: trafficOn(from, to),
    stp: blockedEnd ? 'blocked' : undefined,
    blockedPort: blockedEnd ? { node: blockedEnd, port: shortPort(c.ends.get(blockedEnd)?.port ?? '') } : undefined,
    bundle: c.bundled ? { cables: c.bundled, sourcePorts: from.members, targetPorts: to.members } : undefined,
  };
}

/**
 * Two routers of different trees with addresses in one point-to-point network or tunnel, and no
 * cable seen between them, are joined over it: a link is added to `peers` for each such pair.
 */
function joinOverNetworks(known: Known, peers: MapEdge[], headOrder: (node: string) => number): void {
  const { gearOf, attached, treeOf, netNodes } = known;
  for (const [net, on] of netNodes) {
    if (on.size !== 2) continue;
    const [x, y] = [...on.keys()].sort((p, q) => headOrder(p) - headOrder(q)) as [string, string];
    const tunnel = [...on.values()].some((i) => !!i && TUNNEL.test(i.name));
    if (!tunnel && Number(net.split('/')[1]) < 30) continue;
    if (!attached.has(x) || !attached.has(y) || treeOf.get(x) === treeOf.get(y)) continue;
    if (peers.some((e) => (e.source === x && e.target === y) || (e.source === y && e.target === x))) continue;
    peers.push(networkLink(x, y, { px: on.get(x), py: on.get(y), dx: gearOf.get(x), tunnel }));
  }
}

/** The link between routers `x` and `y` over a network they share, given the interface of each on it and the device `x` is. */
function networkLink(x: string, y: string, on: { px?: GearInterface; py?: GearInterface; dx?: GearDevice; tunnel: boolean }): MapEdge {
  const { px, py, dx, tunnel } = on;
  return {
    id: `${x}~${y}`,
    source: x,
    target: y,
    inferred: false,
    sourcePort: px ? shortPort(px.name) : undefined,
    targetPort: py ? shortPort(py.name) : undefined,
    speedMbps: px?.speedMbps ?? py?.speedMbps,
    traffic: px && dx ? { ip: dx.ip, ifIndex: px.ifIndex } : undefined,
    tunnel: tunnel || undefined,
  };
}

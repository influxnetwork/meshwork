/** Devices of one kind hanging from the same node are drawn as one group once there are enough of them. */
import type { DeviceType } from '../../types';
import { categoryOf } from '../classify';
import { summarizePorts } from '../ports';
import type { MapNode, MapEdge, Topology } from '../types';

/** Same-kind devices hanging from one node are banked into a group from this many on. */
export const BANK_MIN = 3;

const BANK_TITLE: Partial<Record<DeviceType, string>> = {
  ap: 'Access points',
  switch: 'Switches',
  router: 'Routers',
  firewall: 'Firewalls',
  printer: 'Printers',
  camera: 'Cameras',
  phone: 'Phones',
  server: 'Servers',
  storage: 'Storage',
  computer: 'Computers',
  laptop: 'Laptops',
  tv: 'TV & media',
  ups: 'UPS units',
  iot: 'Smart devices',
};

const bankTitle = (t: DeviceType) => BANK_TITLE[t] ?? (t === 'unknown' ? 'Other devices' : `${t[0]?.toUpperCase()}${t.slice(1)}s`);

/**
 * Groups same-kind devices that hang from the same node and have nothing below them (eight access
 * points on one switch, for example) into one container, so the map does not draw a row of parallel
 * cables. Each device keeps its own switch port, PoE and VLAN on its card; the group's cable names
 * every port. Devices read over SNMP, segments and separate networks stay on their own.
 */
export function bankSiblings(t: Topology, typeOf: (n: MapNode) => DeviceType, collapsed: ReadonlySet<string> = new Set()): Topology {
  const drop = new Set<string>();
  const hidden = new Set<string>();
  const nodes = t.nodes.map((n) => ({ ...n }));
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const added: Group[] = [];
  for (const set of bankableSets(t, typeOf).values()) {
    if (set.edges.length < BANK_MIN) continue;
    const id = `bank:${set.parent}:${set.type}`;
    const isCollapsed = collapsed.has(id);
    for (const e of set.edges) {
      drop.add(e.id);
      const m = nodeById.get(e.target) as MapNode;
      if (isCollapsed) hidden.add(m.id);
      joinGroup(m, e, id);
    }
    added.push(groupOf(set, id, isCollapsed));
  }
  if (!added.length) return t;
  return { ...t, nodes: membersAfterGroups(nodes, added, hidden), edges: [...t.edges.filter((e) => !drop.has(e.id)), ...added.map((a) => a.edge)] };
}

/** Devices of one kind hanging from one node, with the link of each. */
interface Siblings {
  parent: string;
  type: DeviceType;
  edges: MapEdge[];
}

/** A group made of such devices: its node, and the one link that stands for theirs. */
interface Group {
  node: MapNode;
  edge: MapEdge;
}

/** The devices that can be grouped, by the node they hang from and their kind. */
function bankableSets(t: Topology, typeOf: (n: MapNode) => DeviceType): Map<string, Siblings> {
  // Gear on a redundant link stays a card of its own, so that link has both ends to draw between.
  const hasKids = new Set([...t.edges.map((e) => e.source), ...(t.redundant ?? []).flatMap((e) => [e.source, e.target])]);
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  const bankable = (n: MapNode | undefined): n is MapNode =>
    !!n && n.kind === 'device' && !n.parent && !n.managed && !n.network && !n.self && !n.id.startsWith('segment:') && !hasKids.has(n.id);
  const sets = new Map<string, Siblings>();
  for (const e of t.edges) {
    const n = byId.get(e.target);
    if (!bankable(n)) continue;
    const type = typeOf(n);
    const key = `${e.source}|${type}`;
    const set = sets.get(key) ?? { parent: e.source, type, edges: [] };
    set.edges.push(e);
    sets.set(key, set);
  }
  return sets;
}

/** Puts a device in a group: what its own link said (port, PoE, VLAN, traffic) is kept on its card. */
function joinGroup(m: MapNode, e: MapEdge, group: string): void {
  Object.assign(m, {
    parent: group,
    port: m.port ?? e.sourcePort,
    poe: m.poe ?? e.poe,
    poeWatts: m.poeWatts ?? e.poeWatts,
    vlan: m.vlan ?? e.vlan?.pvid,
    tagged: e.vlan?.tagged?.length ? e.vlan.tagged : undefined,
    inferred: e.inferred || undefined,
    traffic: m.traffic ?? e.traffic,
  });
}

/** The node of a group and its cable, which names every port its members are on. */
function groupOf(set: Siblings, id: string, isCollapsed: boolean): Group {
  const { parent, type, edges } = set;
  const ports = edges.flatMap((e) => (e.sourcePort ? [e.sourcePort] : []));
  return {
    node: { id, kind: 'group', category: categoryOf(type), title: bankTitle(type), count: edges.length, collapsed: isCollapsed },
    edge: {
      id: `${parent}->${id}`,
      source: parent,
      target: id,
      inferred: edges.every((e) => e.inferred),
      sourcePort: ports.length ? summarizePorts(ports, 2) : undefined,
      sourcePortsAll: ports.length > 2 ? summarizePorts(ports, Infinity) : undefined,
      poe: edges.some((e) => e.poe) || undefined,
      vlan: groupVlans(edges),
      trafficPorts: edges.flatMap((e) => (e.traffic ? [e.traffic] : [])),
    },
  };
}

/** The group's cable carries every VLAN of its members: their common untagged one, the rest tagged. */
function groupVlans(edges: MapEdge[]): MapEdge['vlan'] {
  const pvids = new Set(edges.map((e) => e.vlan?.pvid).filter((v): v is number => v !== undefined));
  const pvid = pvids.size === 1 ? [...pvids][0] : undefined;
  const tagged = [...new Set([...pvids, ...edges.flatMap((e) => e.vlan?.tagged ?? [])])].filter((v) => v !== pvid).sort((a, b) => a - b);
  return pvid !== undefined || tagged.length ? { pvid, tagged: tagged.length ? tagged : undefined } : undefined;
}

/** Members follow their group in the node list, as the canvas expects parents before children. */
function membersAfterGroups(nodes: MapNode[], added: Group[], hidden: ReadonlySet<string>): MapNode[] {
  const out: MapNode[] = [];
  const membersOf = new Map<string, MapNode[]>();
  for (const n of nodes) if (n.parent?.startsWith('bank:')) membersOf.set(n.parent, [...(membersOf.get(n.parent) ?? []), n]);
  for (const n of nodes) if (!n.parent?.startsWith('bank:')) out.push(n);
  for (const { node } of added) {
    out.push(node);
    if (!node.collapsed) out.push(...(membersOf.get(node.id) ?? []).filter((m) => !hidden.has(m.id)));
  }
  return out;
}

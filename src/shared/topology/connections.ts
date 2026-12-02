/** The list of connections of a map: one row per device with where it is plugged in. */
import type { DeviceType } from '../types';
import { ipKey } from './addresses';
import { CATEGORIES, categoryOf } from './classify';
import type { Category, MapNode, MapEdge, Topology } from './types';

/** What a list of connections says about one node: its name and addresses. */
export interface NodeFacts {
  name: string;
  ip?: string;
  mac?: string;
  vendor?: string;
  type?: DeviceType;
}

/** One device and where it is plugged in, for the connections list. */
export interface ConnectionRow {
  id: string;
  device: NodeFacts;
  category: Category;
  /** Node it hangs from on the map: a switch, an access point, an unmanaged segment or the gateway. */
  connectedTo?: NodeFacts;
  /** First switch or router on the way to the gateway that knows the device's port, and that port. */
  switch?: NodeFacts;
  switchPort?: string;
  vlan?: number;
  poeWatts?: number;
  /** Every hop up to the gateway: "Lobby AP › SG300 gi24 › Gateway igc1". */
  path: string;
  /** True when a switch saw the device on that port; false when the link is only assumed. */
  confirmed: boolean;
}

const NON_DEVICE = (n: MapNode) => n.kind === 'internet' || n.kind === 'group' || n.id.startsWith('segment:');

/**
 * Where each device is connected, from a topology drawn with every device shown and no group
 * folded. `facts` names a node the way the map does.
 */
export function connectionRows(topo: Topology, facts: (n: MapNode) => NodeFacts): ConnectionRow[] {
  const upEdge = new Map<string, MapEdge>();
  for (const e of topo.edges) if (!upEdge.has(e.target)) upEdge.set(e.target, e);
  const map: MapReading = {
    byId: new Map(topo.nodes.map((n) => [n.id, n])),
    upEdge,
    facts,
    nameOf: (n) => (n.id.startsWith('segment:') ? 'Unmanaged switch or AP' : facts(n).name),
  };
  const rows: ConnectionRow[] = [];
  for (const n of topo.nodes) {
    if (NON_DEVICE(n) || n.kind === 'gateway') continue;
    // The first hop: the node above the device's group, or above the device itself.
    const first = upEdge.get(n.parent ?? n.id);
    if (first) rows.push(rowOf(map, n, first));
  }
  return rows.sort((x, y) => ipKey(x.device.ip ?? '') - ipKey(y.device.ip ?? '') || x.device.name.localeCompare(y.device.name));
}

/** A map as the connections list reads it: its nodes by id, the link each node hangs from, and how a node is named. */
interface MapReading {
  byId: ReadonlyMap<string, MapNode>;
  upEdge: ReadonlyMap<string, MapEdge>;
  facts: (n: MapNode) => NodeFacts;
  nameOf: (n: MapNode) => string;
}

/** A node on the way from a device up to the gateway, with the port the way arrives on. */
interface Hop {
  node: MapNode;
  port?: string;
}

/** The row of one device, given the link it, or its group, hangs from. */
function rowOf(map: MapReading, n: MapNode, first: MapEdge): ConnectionRow {
  const { facts, nameOf } = map;
  const { hops, confirmed } = wayUp(map, n, first);
  const { sw, switchPort } = switchOn(hops, n);
  return {
    id: n.id,
    device: facts(n),
    category: n.category ?? categoryOf(n.deviceType ?? facts(n).type ?? 'unknown'),
    connectedTo: hops[0] ? { ...facts(hops[0].node), name: nameOf(hops[0].node) } : undefined,
    switch: sw ? facts(sw.node) : undefined,
    switchPort,
    vlan: n.vlan ?? (n.parent ? undefined : first.vlan?.pvid),
    poeWatts: n.poeWatts ?? (n.parent ? undefined : first.poeWatts),
    path: hops.map((h) => [nameOf(h.node), h.port].filter(Boolean).join(' ')).join(' › '),
    confirmed,
  };
}

/** Every hop from a device up to the gateway, and whether a switch saw every link on the way. */
function wayUp(map: MapReading, n: MapNode, first: MapEdge): { hops: Hop[]; confirmed: boolean } {
  const { byId, upEdge } = map;
  const hops: Hop[] = [];
  const above = byId.get(first.source);
  // A contained device's port is the managed switch's, so it belongs to the first hop only when
  // that hop is the switch itself (not an access point or segment behind it).
  let port = n.parent ? (above?.managed ? n.port : undefined) : first.sourcePort;
  // A device banked into a group keeps its own answer: the group's cable is confirmed if any member's was.
  let confirmed = !first.inferred && !n.inferred;
  let at = above;
  const seen = new Set<string>([n.id]);
  while (at && !seen.has(at.id) && at.kind !== 'internet') {
    seen.add(at.id);
    hops.push({ node: at, port });
    const up = upEdge.get(at.id);
    if (!up) break;
    port = up.sourcePort;
    confirmed &&= !up.inferred || byId.get(up.source)?.kind === 'internet';
    at = byId.get(up.source);
  }
  return { hops, confirmed };
}

/**
 * The switch that knows which port a device is on: the first device read over SNMP on the way up;
 * else the first hop whose port is known (a router that announces itself over LLDP without
 * answering SNMP). A device behind an access point or segment was seen on the switch port that
 * leads to it.
 */
function switchOn(hops: Hop[], n: MapNode): { sw?: Hop; switchPort?: string } {
  const sw = hops.find((h) => h.node.managed) ?? hops.find((h) => h.port);
  return { sw, switchPort: sw ? (sw.port ?? (n.parent ? n.port : undefined)) : undefined };
}

/** The connections list as spreadsheet columns. */
export const CONNECTION_COLUMNS = ['Name', 'IP address', 'MAC address', 'Vendor', 'Kind', 'Connected to', 'Connected to IP', 'Switch', 'Switch IP', 'Switch port', 'VLAN', 'PoE (W)', 'Path to gateway', 'Source'];

/** Spreadsheet cells; a connection no switch has seen is left blank rather than guessed. */
export function connectionCells(r: ConnectionRow): string[] {
  /** What a switch saw is shown only when a switch saw it. */
  const seen = (text: string | undefined) => (r.confirmed ? (text ?? '') : '');
  return [
    r.device.name,
    r.device.ip ?? '',
    r.device.mac ?? '',
    r.device.vendor ?? '',
    CATEGORIES.find((c) => c.id === r.category)?.label ?? '',
    seen(r.connectedTo?.name),
    seen(r.connectedTo?.ip),
    seen(r.switch?.name),
    seen(r.switch?.ip),
    seen(r.switchPort),
    r.vlan !== undefined ? String(r.vlan) : '',
    r.poeWatts !== undefined ? r.poeWatts.toFixed(1) : '',
    seen(r.path),
    r.confirmed ? 'Switch data' : 'Not known (no switch data)',
  ];
}

/** What the map view works out from the network it draws: names and lookups, the VLAN being shown, loops and the boxes links attach to. */
import type { Node } from '@xyflow/react';
import type { Asset } from '@shared/types';
import { describeLoop, type NetworkLoop } from '@shared/loops';
import { inCidr } from '@shared/net/ipv4';
import { displayName } from '../ui';
import type { Box, ConnectionRow, Layout, MapNode, MapSearchEntry, NodeFacts, Topology } from '../map-model';
import { FLOW_MIN_BPS, VLAN_COLORS, VLAN_DEFAULT_COLOR } from './constants';

type Assets = Record<string, Asset>;
type Link = Topology['edges'][number];

/** Lookups into a topology, so drawers do not scan every node on each render. */
export interface TopologyIndex {
  byId: Map<string, MapNode>;
  /** By inventory device, and by node id for a node no inventory device is drawn as. */
  byAsset: Map<string, MapNode>;
  /** Group → how many devices it holds. */
  members: Map<string, number>;
}

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

/** The MAC address of a node: that of its inventory device, the one its id is made of, or the one its detail is. */
function nodeMac(n: MapNode, a?: Asset): string | undefined {
  return a?.mac ?? (n.id.startsWith('mac:') ? n.id.slice(4) : n.detail && MAC.test(n.detail) ? n.detail : undefined);
}

/** The name of a node: the one the device gave itself, else the one the inventory has. */
function nodeName(n: MapNode, a?: Asset): string {
  return ((n.managed || n.announced) && n.label) || (a ? displayName(a) : (n.label ?? (n.kind === 'gateway' ? 'Gateway' : 'Unknown device')));
}

/** A node's name and addresses, the way the map shows them. */
export function nodeFacts(n: MapNode, assets: Assets): NodeFacts {
  const a = n.assetId ? assets[n.assetId] : undefined;
  return {
    name: nodeName(n, a),
    ip: a?.ip ?? n.ip,
    mac: nodeMac(n, a),
    vendor: a?.vendor ?? (n.id.startsWith('mac:') && n.label !== 'Unknown device' ? n.label : undefined),
    type: n.announced && n.deviceType && n.deviceType !== 'unknown' ? n.deviceType : (a?.type ?? n.deviceType),
  };
}

/** Every device the search can find, and the group each one is in. */
export function searchIndexOf(topo: Topology, facts: (n: MapNode) => NodeFacts): { entries: MapSearchEntry[]; parent: Map<string, string> } {
  const parent = new Map<string, string>();
  const entries: MapSearchEntry[] = [];
  for (const n of topo.nodes) {
    if (n.kind === 'internet' || n.kind === 'group' || n.id.startsWith('segment:')) continue;
    if (n.parent) parent.set(n.id, n.parent);
    entries.push({ id: n.id, ...facts(n), port: n.port });
  }
  return { entries, parent };
}

/** The lookups into a topology. */
export function topologyIndex(topo: Topology): TopologyIndex {
  const byId = new Map(topo.nodes.map((n) => [n.id, n]));
  const byAsset = new Map(topo.nodes.filter((n) => n.assetId).map((n) => [n.assetId as string, n]));
  // A node named after one inventory device and drawn as another (a gateway address routers
  // share, on the router that holds it) is found by either.
  for (const n of topo.nodes) if (!byAsset.has(n.id)) byAsset.set(n.id, n);
  const members = new Map<string, number>();
  for (const n of topo.nodes) if (n.parent) members.set(n.parent, (members.get(n.parent) ?? 0) + 1);
  return { byId, byAsset, members };
}

/** Where each device is plugged in, by inventory device, and by node for a node no inventory device has. */
export function connectionsByAsset(connections: ConnectionRow[], byId: Map<string, MapNode>): Map<string, ConnectionRow> {
  const out = new Map<string, ConnectionRow>();
  for (const r of connections) {
    const assetId = byId.get(r.id)?.assetId;
    if (assetId) out.set(assetId, r);
  }
  for (const r of connections) if (!out.has(r.id)) out.set(r.id, r);
  return out;
}

/** The colour of a VLAN: neutral for the default VLAN 1, else by its place among the VLANs of the network. */
export function vlanColorOf(vlans: Topology['vlans'], id: number): string {
  return id === 1 ? VLAN_DEFAULT_COLOR : (VLAN_COLORS[(vlans ?? []).filter((v) => v.id !== 1).findIndex((v) => v.id === id) % VLAN_COLORS.length] as string);
}

/** A cable carries a VLAN when its switch port does, or when the router at its top end routes it there. */
const carriesVlan = (e: Link, vlan: number) => e.vlan?.pvid === vlan || !!e.vlan?.tagged?.includes(vlan) || !!e.routes?.some((r) => r.vlan === vlan);

/** Adds a node to those of a VLAN when it routes it, has an address in a network served on it, or sits on a port in it; with the group it is in. */
function addVlanNode(n: MapNode, on: { vlan: number; served: string[]; assets: Assets }, nodes: Set<string>): void {
  const { vlan, served, assets } = on;
  // The router that routes the VLAN is part of it.
  if (n.routes?.some((r) => r.vlan === vlan)) nodes.add(n.id);
  const ip = (n.assetId ? assets[n.assetId]?.ip : undefined) ?? n.ip;
  const inServed = n.kind === 'device' && !n.managed && !!ip && served.some((net) => inCidr(ip, net));
  if (inServed) nodes.add(n.id);
  if (n.parent && (inServed || n.vlan === vlan || n.tagged?.includes(vlan))) nodes.add(n.id).add(n.parent);
}

/** Nodes and links that belong to one VLAN. */
export function vlanMembers(topo: Topology, vlan: number, assets: Assets): { nodes: Set<string>; edges: Set<string> } {
  const apart = [...(topo.redundant ?? []), ...(topo.peers ?? [])];
  const edges = new Set([...topo.edges, ...apart].filter((e) => carriesVlan(e, vlan)).map((e) => e.id));
  const nodes = new Set<string>();
  for (const e of topo.edges) if (edges.has(e.id)) nodes.add(e.source).add(e.target);
  for (const e of apart) if (edges.has(e.id)) nodes.add(e.source).add(e.target);
  // The networks routers serve on this VLAN: a device with an address in one belongs to it.
  const served = topo.nodes.flatMap((n) => (n.routes ?? []).filter((r) => r.vlan === vlan).map((r) => r.network));
  for (const n of topo.nodes) addVlanNode(n, { vlan, served, assets }, nodes);
  // The cable to a group of devices in the VLAN is lit with it.
  const groups = new Set(topo.nodes.filter((n) => n.kind === 'group').map((n) => n.id));
  for (const e of topo.edges) if (groups.has(e.target) && nodes.has(e.source) && nodes.has(e.target)) edges.add(e.id);
  return { nodes, edges };
}

/**
 * The redundant cables to draw, between cards. They are cabling between network gear, drawn in the
 * infrastructure view only; the further cables of a loop on one switch are drawn in every view.
 */
export function redundantBetweenCards(clients: boolean, redundant: Topology['redundant'], nodes: MapNode[]): NonNullable<Topology['redundant']> {
  if (!redundant) return [];
  const cards = new Set(nodes.filter((n) => !n.parent).map((n) => n.id));
  return redundant.filter((e) => (!clients || e.loop) && cards.has(e.source) && cards.has(e.target));
}

/** The boxes of the cards on the canvas, following drags, for attaching links to the facing sides. */
export function cardBoxes(nodes: Node[], layout: Layout): Map<string, Box> {
  const boxes = new Map<string, Box>();
  for (const n of nodes) {
    if (n.parentId) continue;
    const size = layout.sizes[n.id];
    const w = n.measured?.width ?? size?.w;
    const h = n.measured?.height ?? size?.h;
    if (w && h) boxes.set(n.id, { x: n.position.x, y: n.position.y, w, h });
  }
  return boxes;
}

/** The loop to tell on the card of each managed switch that has one, by node. */
export function loopsByNode(loops: NetworkLoop[], nodes: MapNode[], assets: Assets): Map<string, string> {
  const byIp = new Map(loops.map((l) => [l.switchIp, `Loop: ${describeLoop(l)}`]));
  const out = new Map<string, string>();
  if (!byIp.size) return out;
  for (const n of nodes) {
    if (!n.managed) continue;
    for (const ip of [n.ip, n.assetId !== undefined ? assets[n.assetId]?.ip : undefined]) {
      if (ip && byIp.has(ip)) out.set(n.id, byIp.get(ip) as string);
    }
  }
  return out;
}

/**
 * Traffic on a cable to a group: the total of its devices, shown only while at least one of them is
 * busy on its own, so a moving group cable always has a pulsing device inside.
 */
export function groupRateOf(traffic: Map<string, number>, ports?: { ip: string; ifIndex: number }[]): number | undefined {
  if (!ports?.length) return undefined;
  const rates = ports.map((t) => traffic.get(`${t.ip}|${t.ifIndex}`) ?? 0);
  return rates.some((r) => r >= FLOW_MIN_BPS) ? rates.reduce((a, b) => a + b, 0) : 0;
}

/** Node that draws a device read over SNMP (the gateway node when it is the gateway). */
export function gearNodeOf(nodes: MapNode[], assets: Assets, ip: string): string | undefined {
  return nodes.find((n) => n.managed && (n.ip === ip || (n.assetId !== undefined && assets[n.assetId]?.ip === ip)))?.id;
}

/** Devices drawn under a node: its direct children, counting each device inside a group. */
export function devicesBehind(topo: Topology, index: TopologyIndex, id: string): number {
  return topo.edges.filter((e) => e.source === id).reduce((sum, e) => sum + (index.byId.get(e.target)?.kind === 'group' ? (index.members.get(e.target) ?? 0) : 1), 0);
}

/** A segment's own connection: the switch port it hangs from. */
export function segmentConnection(topo: Topology, facts: (n: MapNode) => NodeFacts, n: MapNode): ConnectionRow | undefined {
  const up = n.id.startsWith('segment:') ? topo.edges.find((e) => e.target === n.id) : undefined;
  const above = up ? topo.nodes.find((x) => x.id === up.source) : undefined;
  if (!up || !above) return undefined;
  return {
    id: n.id,
    device: facts(n),
    category: 'other',
    connectedTo: facts(above),
    switch: above.managed ? facts(above) : undefined,
    switchPort: up.sourcePort,
    vlan: up.vlan?.pvid,
    poeWatts: up.poeWatts,
    path: '',
    confirmed: !up.inferred,
  };
}

/** The name of a network as the start of a file name. */
export const fileSafe = (name: string) => name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'network';

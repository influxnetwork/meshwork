/** The nodes of the canvas, made from the nodes of the map. */
import type { Node } from '@xyflow/react';
import type { Asset } from '@shared/types';
import type { UnscannedNetwork } from '@shared/unscanned';
import { CATEGORIES, type Layout, type MapNode, type Positions, type Topology } from '../map-model';
import type { DeviceData, ExitData, GroupData } from './types';

/** What the nodes of the canvas are made with, besides the map itself. */
export interface NodeContext {
  layout: Layout;
  /** Where the user dropped cards. */
  saved: Positions;
  assets: Record<string, Asset>;
  /** The nodes of the VLAN being shown; every other node is dimmed. */
  inVlan?: { nodes: Set<string> };
  /** Networks that were not scanned: one a way out leads to is offered on its node. */
  unscanned: UnscannedNetwork[];
  scanning: boolean;
  scanNetwork: (cidr: string) => void;
  toggleGroup: (id: string) => void;
  /** Node → the loop to tell on its card. */
  loopAt: Map<string, string>;
  vlanColor: (id: number) => string;
  /** Bits per second by port ("ip|ifIndex"), read while `liveOn`. */
  traffic: Map<string, number>;
  liveOn: boolean;
  zabbixByAddress: Map<string, { unavailable: boolean; problems: number }>;
  vlanFilter?: number;
  showVlan: (vlan: number) => void;
  showIp: boolean;
  showVendor: boolean;
}

/** What every kind of node takes: its id, where it is and whether it is dimmed. */
type Base = Pick<Node, 'id' | 'position' | 'className'>;

const groupLabel = (n: MapNode) => n.title ?? CATEGORIES.find((c) => c.id === n.category)?.label ?? 'Devices';

/** A way out of the network, with the offer to scan the network its next hop is on when that was not scanned. */
function exitNode(n: MapNode, c: NodeContext, base: Base): Node {
  const offer = n.label ? c.unscanned.find((u) => u.nextHop === n.ip) : undefined;
  const scan = offer ? { cidr: offer.cidr, busy: c.scanning, run: () => c.scanNetwork(offer.cidr) } : undefined;
  return { ...base, type: 'internet', data: { label: n.label, detail: n.detail, via: n.ip, scan } satisfies ExitData, selectable: false };
}

/** A group of devices, as large as the layout made it. */
function groupNode(n: MapNode, c: NodeContext, base: Base): Node {
  const size = c.layout.sizes[n.id];
  const data: GroupData = { label: groupLabel(n), count: n.count ?? 0, collapsed: !!n.collapsed, onToggle: () => c.toggleGroup(n.id) };
  return { ...base, type: 'cluster', selectable: false, data, style: { width: size?.w, height: size?.h } };
}

function zabbixStatus(n: MapNode, c: NodeContext) {
  const address = n.ip ?? (n.assetId ? c.assets[n.assetId]?.ip : undefined) ?? '';
  return c.zabbixByAddress.get(address.toLowerCase());
}

/** What the card of a device shows. */
function deviceData(n: MapNode, c: NodeContext): DeviceData {
  return {
    asset: n.assetId ? c.assets[n.assetId] : undefined,
    ip: n.ip,
    label: n.label,
    detail: n.detail,
    deviceType: n.deviceType,
    managed: n.managed,
    announced: n.announced,
    typeRead: n.typeRead,
    segment: n.id.startsWith('segment:') || undefined,
    self: n.self,
    loop: c.loopAt.get(n.id),
    network: n.network,
    port: n.port,
    poe: n.poe,
    poeWatts: n.poeWatts,
    vlan: n.vlan && n.vlan !== 1 ? n.vlan : undefined,
    vlanColor: n.vlan && n.vlan !== 1 ? c.vlanColor(n.vlan) : undefined,
    rate: n.traffic && c.liveOn ? c.traffic.get(`${n.traffic.ip}|${n.traffic.ifIndex}`) : undefined,
    wireless: n.wireless,
    zabbix: zabbixStatus(n, c),
    routes: n.routes?.flatMap((r) => (r.vlan !== undefined ? [{ vlan: r.vlan, network: r.network, port: r.port, color: c.vlanColor(r.vlan) }] : [])),
    shownVlan: c.vlanFilter,
    onVlan: c.showVlan,
    showIp: c.showIp,
    showVendor: c.showVendor,
    gateway: n.kind === 'gateway' && !n.sharedGateway,
    gateways: n.parent ? undefined : n.gateways,
  };
}

/** One node of the canvas. A card stays where the user dropped it; a device inside a group stays where the layout put it. */
function flowNode(n: MapNode, c: NodeContext): Node {
  const auto = c.layout.positions[n.id] ?? { x: 0, y: 0 };
  const position = n.parent ? auto : (c.saved[n.id] ?? auto);
  // Showing one VLAN dims everything outside it.
  const className = c.inVlan && !c.inVlan.nodes.has(n.id) ? 'dim' : undefined;
  const base: Base = { id: n.id, position, className };
  if (n.kind === 'internet') return exitNode(n, c, base);
  if (n.kind === 'group') return groupNode(n, c, base);
  const data = deviceData(n, c);
  if (n.parent) return { ...base, type: 'member', data, parentId: n.parent, extent: 'parent', draggable: false };
  return { ...base, type: 'device', data };
}

/** The nodes of the canvas for a map. */
export function flowNodes(topo: Topology, c: NodeContext): Node[] {
  return topo.nodes.map((n) => flowNode(n, c));
}

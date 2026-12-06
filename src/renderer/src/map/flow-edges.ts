/** The links of the canvas, made from the links of the map. */
import type { Edge } from '@xyflow/react';
import { vlanLabel, type Attachment, type MapEdge } from '../map-model';
import { VLAN_DEFAULT_COLOR } from './constants';
import type { LinkData } from './types';

/** The links of a map and what they are drawn with. */
export interface EdgeContext {
  /** The links of the trees. */
  edges: MapEdge[];
  /** The redundant cables to draw. */
  redundant: MapEdge[];
  /** Links between routers that each head a tree. */
  peers: MapEdge[];
  /** The links of the VLAN being shown; every other link is dimmed. */
  inVlan?: { edges: Set<string> };
  attachments: Map<string, Attachment>;
  vlanColor: (id: number) => string;
  /** Bits per second by port ("ip|ifIndex"), read while `liveOn`. */
  traffic: Map<string, number>;
  liveOn: boolean;
  /** Traffic on a cable to a group, from the ports of its devices. */
  groupRate: (ports?: { ip: string; ifIndex: number }[]) => number | undefined;
}

const dimmed = (c: EdgeContext, id: string) => !!c.inVlan && !c.inVlan.edges.has(id);

const rateAt = (c: EdgeContext, port: { ip: string; ifIndex: number }) => c.traffic.get(`${port.ip}|${port.ifIndex}`);

/** The colours of the VLANs on a cable: those of a trunk, else that of an access port outside the default VLAN. */
function cableColors(vlan: MapEdge['vlan'], vlanColor: (id: number) => string): string[] | undefined {
  if (vlan?.tagged?.length) {
    return [...new Set([vlan.pvid, ...vlan.tagged].filter((v): v is number => v !== undefined))].map((v) => (v === 1 ? VLAN_DEFAULT_COLOR : vlanColor(v)));
  }
  return vlan?.pvid && vlan.pvid !== 1 ? [vlanColor(vlan.pvid)] : undefined;
}

/** A link of a tree. */
function treeEdge(e: MapEdge, order: number, c: EdgeContext): Edge<LinkData> {
  const dim = dimmed(c, e.id);
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    type: 'link',
    className: `map-edge${e.inferred ? ' inferred' : ''}${e.tunnel ? ' tunnel' : ''}${e.poe ? ' poe' : ''}${dim ? ' dim' : ''}`,
    selectable: false,
    data: {
      order,
      sourcePort: e.sourcePort,
      sourcePortsAll: e.sourcePortsAll,
      routes: e.routes,
      routesAtTarget: e.routesAtTarget,
      tunnel: e.tunnel,
      bundle: e.bundle,
      targetPort: e.targetPort,
      poe: e.poe,
      poeWatts: e.poeWatts,
      speedMbps: e.speedMbps,
      rate: !c.liveOn ? undefined : e.traffic ? rateAt(c, e.traffic) : c.groupRate(e.trafficPorts),
      at: c.attachments.get(e.id),
      dim,
      vlanColors: cableColors(e.vlan, c.vlanColor),
      vlanText: vlanLabel(e.vlan),
    },
  };
}

/** A redundant cable (a ring, a second link): drawn apart, dotted, with what spanning tree does on it. */
function redundantEdge(e: MapEdge, order: number, c: EdgeContext): Edge<LinkData> {
  const dim = dimmed(c, e.id);
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    type: 'link',
    className: `map-edge redundant${dim ? ' dim' : ''}`,
    selectable: false,
    data: {
      order,
      sourcePort: e.sourcePort,
      targetPort: e.targetPort,
      speedMbps: e.speedMbps,
      // A blocked port forwards nothing: no moving traffic on that cable.
      rate: c.liveOn && e.traffic && e.stp !== 'blocked' ? rateAt(c, e.traffic) : undefined,
      at: c.attachments.get(e.id),
      dim,
      redundant: { blocked: e.stp === 'blocked', blockedEnd: e.blockedPort ? (e.blockedPort.node === e.source ? 'source' : 'target') : undefined, loop: e.loop },
      bundle: e.bundle,
    },
  };
}

/** A link between routers that each have their own way out: drawn side to side, in every view. */
function peerEdge(e: MapEdge, order: number, c: EdgeContext): Edge<LinkData> {
  const dim = dimmed(c, e.id);
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    type: 'link',
    className: `map-edge peer${e.tunnel ? ' tunnel' : ''}${dim ? ' dim' : ''}`,
    selectable: false,
    data: {
      order,
      sourcePort: e.sourcePort,
      targetPort: e.targetPort,
      speedMbps: e.speedMbps,
      routes: e.routes,
      routesAtTarget: e.routesAtTarget,
      rate: c.liveOn && e.traffic ? rateAt(c, e.traffic) : undefined,
      at: c.attachments.get(e.id),
      dim,
      peer: true,
      tunnel: e.tunnel,
      vlanText: vlanLabel(e.vlan),
      bundle: e.bundle,
    },
  };
}

/** The links of the canvas in drawing order: those of the trees, the redundant cables, then the links between trees. */
export function flowEdges(c: EdgeContext): Edge<LinkData>[] {
  return [
    ...c.edges.map((e, i) => treeEdge(e, i, c)),
    ...c.redundant.map((e, i) => redundantEdge(e, c.edges.length + i, c)),
    ...c.peers.map((e, i) => peerEdge(e, c.edges.length + c.redundant.length + i, c)),
  ];
}

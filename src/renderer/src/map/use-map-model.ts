/** The map of a network and what is read off it. */
import { useCallback, useMemo } from 'react';
import type { Asset, GearSnapshot, Network } from '@shared/types';
import { findLoops } from '@shared/loops';
import { scannedRanges, unscannedNetworks } from '@shared/unscanned';
import { useStore } from '../store';
import { buildTopology, connectionRows, layoutTree, type MapNode, type NodeFacts, type Topology } from '../map-model';
import type { ViewPrefs } from './prefs';
import { connectionsByAsset, loopsByNode, nodeFacts, searchIndexOf, topologyIndex } from './view-model';

const EMPTY: Topology = { nodes: [], edges: [], confirmed: false };

/** What a map is drawn from. */
export interface MapSource {
  network?: Network;
  assets: Record<string, Asset>;
  prefs: ViewPrefs;
  gear: GearSnapshot | null;
  /** This computer's addresses. */
  selfIps: string[];
}

/**
 * The map as drawn (`topo`, with its `layout`) and the full map (`fullTopo`): every device that
 * can be drawn for the network, whatever the view and folded groups, so the search finds devices
 * that are hidden right now too. With them, the devices of the network (`members`), the facts of
 * a node, the search index, where every device is plugged in (for the connections export and for
 * each device's drawer) and the lookups into the full map.
 */
export function useMapModel({ network, assets, prefs, gear, selfIps }: MapSource) {
  const members = useMemo(() => (network ? Object.values(assets).filter((a) => a.networkId === network.id) : []), [assets, network]);
  const topo = useMemo(
    () => (network ? buildTopology(network, members, { clients: prefs.clients, collapsed: new Set(prefs.collapsed), self: selfIps }, gear) : EMPTY),
    [network, members, prefs.clients, prefs.collapsed, gear, selfIps],
  );
  const layout = useMemo(() => layoutTree(topo), [topo]);
  const fullTopo = useMemo(() => (network ? buildTopology(network, members, { clients: true, collapsed: new Set() }, gear) : EMPTY), [network, members, gear]);
  const facts = useCallback((n: MapNode): NodeFacts => nodeFacts(n, assets), [assets]);
  const searchIndex = useMemo(() => searchIndexOf(fullTopo, facts), [fullTopo, facts]);
  const connections = useMemo(() => connectionRows(fullTopo, facts), [fullTopo, facts]);
  const fullIndex = useMemo(() => topologyIndex(fullTopo), [fullTopo]);
  const connectionByAsset = useMemo(() => connectionsByAsset(connections, fullIndex.byId), [connections, fullIndex]);
  return { members, topo, layout, fullTopo, facts, searchIndex, connections, fullIndex, connectionByAsset };
}

/**
 * What the reading of a network found that the map tells: the networks the managed routers hold
 * that were not scanned, offered to be scanned into this network, and the loops, told on the card
 * of the switch they are on, besides the list beside the map.
 */
export function useFindings(source: Pick<MapSource, 'network' | 'assets' | 'gear'>, members: Asset[], nodes: MapNode[]) {
  const { network, assets, gear } = source;
  const networkId = network?.id;
  const scanInto = useStore((s) => s.scanInto);
  const scanning = useStore((s) => s.scan.running);
  const unscanned = useMemo(
    () => (network && gear?.devices.length ? unscannedNetworks(gear.devices, scannedRanges(network), members.map((a) => a.ip)) : []),
    [network, gear, members],
  );
  const scanNetwork = useCallback((cidr: string) => (networkId ? void scanInto(networkId, cidr) : undefined), [networkId, scanInto]);
  const loops = useMemo(() => findLoops(gear?.devices ?? []), [gear]);
  const loopAt = useMemo(() => loopsByNode(loops, nodes, assets), [loops, nodes, assets]);
  return { unscanned, scanning, scanNetwork, loops, loopAt };
}

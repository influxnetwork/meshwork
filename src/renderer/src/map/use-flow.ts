/** The nodes and links the canvas draws. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyNodeChanges, type Edge, type Node, type NodeChange } from '@xyflow/react';
import { attachLinks, type Topology } from '../map-model';
import { flowEdges } from './flow-edges';
import { flowNodes, type NodeContext } from './flow-nodes';
import { cardBoxes, groupRateOf, redundantBetweenCards, vlanColorOf, vlanMembers } from './view-model';

/** What the canvas is drawn from, besides the map: everything its nodes take but the VLAN shown, which is worked out here. */
export type FlowSource = Omit<NodeContext, 'inVlan' | 'vlanColor'> & {
  /** True in the view that shows every device. */
  clients: boolean;
};

/**
 * The nodes of the canvas, which follow the map and the drags of the user, and its links, attached
 * to the sides of the cards that face each other. Showing one VLAN dims the nodes and links
 * outside it.
 */
export function useFlow(topo: Topology, source: FlowSource) {
  const { layout, saved, assets, unscanned, scanning, scanNetwork, toggleGroup, loopAt, traffic, liveOn, vlanFilter, showVlan, showIp, showVendor, clients, zabbixByAddress } = source;
  const [nodes, setNodes] = useState<Node[]>([]);
  const vlanColor = useCallback((id: number) => vlanColorOf(topo.vlans, id), [topo.vlans]);
  const inVlan = useMemo(() => (vlanFilter === undefined ? undefined : vlanMembers(topo, vlanFilter, assets)), [vlanFilter, topo, assets]);
  const redundantShown = useMemo(() => redundantBetweenCards(clients, topo.redundant, topo.nodes), [clients, topo.redundant, topo.nodes]);
  const attachments = useMemo(
    () => attachLinks(cardBoxes(nodes, layout), [...topo.edges, ...redundantShown, ...(topo.peers ?? [])]),
    [nodes, layout, topo.edges, topo.peers, redundantShown],
  );

  useEffect(() => {
    setNodes(flowNodes(topo, { layout, saved, assets, inVlan, unscanned, scanning, scanNetwork, toggleGroup, loopAt, vlanColor, traffic, liveOn, vlanFilter, showVlan, showIp, showVendor, zabbixByAddress }));
  }, [topo, layout, saved, assets, showIp, showVendor, toggleGroup, inVlan, vlanColor, traffic, liveOn, vlanFilter, showVlan, unscanned, scanning, scanNetwork, loopAt, zabbixByAddress]);

  const groupRate = useCallback((ports?: { ip: string; ifIndex: number }[]) => groupRateOf(traffic, ports), [traffic]);
  const edges: Edge[] = useMemo(
    () => flowEdges({ edges: topo.edges, redundant: redundantShown, peers: topo.peers ?? [], inVlan, attachments, vlanColor, traffic, liveOn, groupRate }),
    [topo.edges, topo.peers, redundantShown, traffic, liveOn, attachments, inVlan, groupRate, vlanColor],
  );
  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes, ns)), []);

  return { nodes, setNodes, edges, onNodesChange, vlanColor, redundantShown };
}

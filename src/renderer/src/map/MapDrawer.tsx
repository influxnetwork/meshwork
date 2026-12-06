/** The details of the device opened on the map. */
import type { Asset } from '@shared/types';
import { Detail } from '../device/Detail';
import { NodeDetail } from '../device/NodeDetail';
import type { ConnectionRow, MapNode, NodeFacts, Topology } from '../map-model';
import { gearSource, nodeNote } from './notes';
import { devicesBehind, segmentConnection, type TopologyIndex } from './view-model';

/** What the drawer reads. */
interface DrawerProps {
  /** The inventory device opened, if any. */
  openId?: string;
  /** The device opened that is not in the inventory, if any. */
  openNodeId?: string;
  assets: Record<string, Asset>;
  /** The map as drawn now, and the full map with its lookups. */
  topo: Topology;
  fullTopo: Topology;
  fullIndex: TopologyIndex;
  connections: ConnectionRow[];
  connectionByAsset: Map<string, ConnectionRow>;
  facts: (n: MapNode) => NodeFacts;
  closeDrawer: () => void;
}

/** What an inventory device says about itself over SNMP or LLDP: its name and description (model, firmware). */
function saidByAsset(node?: MapNode) {
  return node && (node.managed || node.announced)
    ? { name: node.label, description: node.detail, identity: node.identity, type: node.deviceType, source: gearSource(node), gateways: node.gateways }
    : undefined;
}

/** What a device that is not in the inventory says about itself; else its type, when one was read. */
function saidByNode(node: MapNode) {
  if (node.managed || node.announced) return { name: node.label, description: node.detail, identity: node.identity, type: node.deviceType, source: gearSource(node) };
  return node.deviceType && node.deviceType !== 'unknown' ? { type: node.deviceType, source: gearSource(node) } : undefined;
}

/** The drawer of the device opened: an inventory device first, else one that is only on the map. */
export function MapDrawer({ openId, openNodeId, assets, topo, fullTopo, fullIndex, connections, connectionByAsset, facts, closeDrawer }: DrawerProps) {
  const opened = openId ? assets[openId] : undefined;
  if (openId && opened) {
    return <Detail asset={opened} gear={saidByAsset(fullIndex.byAsset.get(openId))} connection={connectionByAsset.get(openId)} className="drawer" onClose={closeDrawer} />;
  }
  const otherNode = openNodeId ? (fullIndex.byId.get(openNodeId) ?? topo.nodes.find((n) => n.id === openNodeId)) : undefined;
  if (!otherNode) return null;
  return (
    <NodeDetail
      facts={facts(otherNode)}
      gear={saidByNode(otherNode)}
      connection={connections.find((r) => r.id === otherNode.id) ?? segmentConnection(fullTopo, facts, otherNode)}
      behind={otherNode.id.startsWith('segment:') ? devicesBehind(fullTopo, fullIndex, otherNode.id) : undefined}
      note={nodeNote(otherNode)}
      onClose={closeDrawer}
    />
  );
}

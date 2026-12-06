/** What a network map is made of: its nodes, its links and the options it is drawn with. */
import { type SharedAddressProtocol } from '../shared-address';
import type { DeviceType } from '../types';

export type MapNodeKind = 'internet' | 'gateway' | 'device' | 'group';

export type Category = 'computers' | 'phones' | 'printers' | 'cameras' | 'media' | 'power' | 'iot' | 'other';

/**
 * A network a router serves on one of its cabled ports, or on a VLAN subinterface of one: its VLAN
 * (for a subinterface), range, router address and interface.
 */
export interface RoutedVlan {
  vlan?: number;
  network: string;
  ip: string;
  port: string;
}

/** A gateway address that routers share, on the router that holds it. */
export interface SharedGateway {
  ip: string;
  protocol: SharedAddressProtocol;
  network: string;
  vlan?: number;
  /** The interface the address is on. */
  port?: string;
  /** True when the last reading shows this router, and no other, answering for the address. */
  active: boolean;
}

export interface MapNode {
  id: string;
  kind: MapNodeKind;
  /** Inventory asset drawn by this node. */
  assetId?: string;
  /** Group that contains this device; contained devices have no links of their own. */
  parent?: string;
  /** Address shown when the node is not an inventory asset. */
  ip?: string;
  /** Name and detail for nodes that are not inventory assets (LLDP neighbours, segments). */
  label?: string;
  detail?: string;
  /** The identity (sysObjectID) a device read over SNMP gave. */
  identity?: string;
  /** Device type for nodes that are not inventory assets. */
  deviceType?: DeviceType;
  /** True for devices read over SNMP. */
  managed?: boolean;
  /** True when `label` is the name the device announced itself (LLDP or CDP), which beats a vendor-based name. */
  announced?: boolean;
  /** Protocol a neighbour that is not managed announced itself over. */
  announcedVia?: 'LLDP' | 'CDP';
  /** For a separate network behind the gateway: its address range (CIDR). */
  network?: string;
  /** True for the computer the map is drawn from. */
  self?: boolean;
  /** True when `deviceType` comes from the device's own reading, which beats the scan's guess. */
  typeRead?: boolean;
  /** For a router: the networks it routes on its cabled ports and their VLAN subinterfaces. */
  routes?: RoutedVlan[];
  /** Gateway addresses this router shares with others and holds, one per network. */
  gateways?: SharedGateway[];
  /**
   * On the gateway node: the gateway address is one that routers share, so the card is drawn like
   * that of any other device. The routers sharing it are equals, and each says which address it holds.
   */
  sharedGateway?: boolean;
  category?: Category;
  /** Devices in a group, shown on the group node (also when it is collapsed). */
  count?: number;
  /** Title of a group of same-kind devices (e.g. "Access points"); category groups use the category's name. */
  title?: string;
  collapsed?: boolean;
  /** Switch port a contained device was learned on. */
  port?: string;
  /** Power delivered to a contained device over its port. */
  poe?: boolean;
  poeWatts?: number;
  /** VLAN the device was seen on by a switch. */
  vlan?: number;
  /** VLANs tagged on the device's switch port, for a device banked into a group (often a trunk to an access point). */
  tagged?: number[];
  /** For a device banked into a group: true when its own link was only assumed, not seen by a switch. */
  inferred?: boolean;
  /** Switch port whose counters measure this contained device's traffic. */
  traffic?: { ip: string; ifIndex: number };
  /** Reached through an access point, usually over Wi-Fi: no switch port measures its own traffic. */
  wireless?: boolean;
}

export interface MapEdge {
  id: string;
  source: string;
  target: string;
  /** True when the link is assumed from device roles rather than seen in switch data. */
  inferred: boolean;
  /** Port names at each end, when known. */
  sourcePort?: string;
  /** Every port behind a group's cable, when `sourcePort` shows only the first. */
  sourcePortsAll?: string;
  targetPort?: string;
  /** Set on a link bundle (LACP or static): how many cables it is made of and their ports at each end. */
  bundle?: { cables: number; sourcePorts?: string[]; targetPorts?: string[] };
  speedMbps?: number;
  poe?: boolean;
  poeWatts?: number;
  /** Switch port whose counters measure the traffic on this link. */
  traffic?: { ip: string; ifIndex: number };
  /** For a cable to a group: the ports of the devices inside it; their traffic adds up on the cable. */
  trafficPorts?: { ip: string; ifIndex: number }[];
  /** VLANs on that switch port: untagged (PVID) and tagged. */
  vlan?: { pvid?: number; tagged?: number[] };
  /** Networks a router at one end routes on this cable's port and its VLAN subinterfaces. */
  routes?: RoutedVlan[];
  /** True when that router is at the target end; else it is at the source end. */
  routesAtTarget?: boolean;
  /**
   * For a redundant link: blocked when spanning tree blocks a port on it in the default instance.
   * Absent otherwise: other instances (per VLAN, multiple) are not visible, so no port reading
   * blocked does not prove the ring is open.
   */
  stp?: 'blocked';
  /** The node and port spanning tree blocks on a redundant link. */
  blockedPort?: { node: string; port: string };
  /** True for a further cable of a loop on one switch, to what joins its ports: shown in every view of the map. */
  loop?: true;
  /** True for a link that runs over a tunnel interface. */
  tunnel?: boolean;
}

export interface Topology {
  nodes: MapNode[];
  edges: MapEdge[];
  /** True when the links come from switch data. */
  confirmed: boolean;
  /** VLANs configured on the managed devices, by id. */
  vlans?: { id: number; name?: string }[];
  /**
   * The nodes that head a tree each, left to right: one per way out of the managed network (the
   * internet, or equipment that was not read). Absent: the internet node heads the only tree.
   */
  roots?: string[];
  /** Links between devices of different trees (routers that each have their own way out). */
  peers?: MapEdge[];
  /**
   * Cables between gear that is already joined another way: each closes a ring. Spanning tree
   * normally blocks one port on each. Drawn apart from the tree: they take no part in its paths
   * or groups, and move nodes only where devices are cabled to two neighbours of the row above.
   */
  redundant?: MapEdge[];
}

export const INTERNET_ID = 'internet';

export const GATEWAY_ID = 'gateway';

export interface TopologyOptions {
  /** Include end devices (in groups); false draws network gear only. */
  clients: boolean;
  /** Group ids whose devices are hidden. */
  collapsed: ReadonlySet<string>;
  /** Addresses of this computer, to mark where the map is drawn from. */
  self?: string[];
}

export const SELF_ID = 'self';

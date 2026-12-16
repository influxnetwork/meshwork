/** The data each kind of node and each link of the map canvas carries. */
import type { Asset, DeviceType } from '@shared/types';
import type { Attachment, SharedGateway } from '../map-model';

export interface DeviceData extends Record<string, unknown> {
  asset?: Asset;
  ip?: string;
  /** Gateway addresses the router shares with others and holds. */
  gateways?: SharedGateway[];
  /** Name, detail and type for devices that are not in the inventory. */
  label?: string;
  detail?: string;
  deviceType?: DeviceType;
  managed?: boolean;
  /** True when `label` is the device's own LLDP or CDP name. */
  announced?: boolean;
  /** True when `deviceType` comes from the device's own reading. */
  typeRead?: boolean;
  /** A stretch of network nobody manages, drawn where several devices share one switch port. */
  segment?: boolean;
  /** True for the computer the map is drawn from. */
  self?: boolean;
  /** A loop found on this switch, told on its card. */
  loop?: string;
  /** Address range of a separate network behind the gateway. */
  network?: string;
  /** Traffic on a contained device's switch port, in bits per second. */
  rate?: number;
  /** Monitoring state correlated by IP address from the latest on-demand Zabbix refresh. */
  zabbix?: { unavailable: boolean; problems: number };
  /** Switch port a contained device was learned on, and the power it draws from it. */
  port?: string;
  poe?: boolean;
  poeWatts?: number;
  /** VLAN the device was seen on, when it is not the default VLAN 1. */
  vlan?: number;
  vlanColor?: string;
  /** Behind an access point, usually over Wi-Fi. */
  wireless?: boolean;
  /** VLANs this router routes, with their colours; picking one shows that VLAN on the map. */
  routes?: { vlan: number; network: string; port: string; color: string }[];
  shownVlan?: number;
  onVlan?: (vlan: number) => void;
  showIp: boolean;
  showVendor: boolean;
  gateway: boolean;
}

export interface ExitData extends Record<string, unknown> {
  /** Set when the way out is not the internet itself. */
  label?: string;
  detail?: string;
  /** Next hop of the default route that leads out. */
  via?: string;
  /** Set when the next hop's network was not scanned: the range to scan to identify it. */
  scan?: { cidr: string; busy: boolean; run: () => void };
}

export interface LinkData extends Record<string, unknown> {
  /** Position in the drawing order: a cable keeps its labels clear of those of the cables before it. */
  order?: number;
  sourcePort?: string;
  targetPort?: string;
  poe?: boolean;
  poeWatts?: number;
  speedMbps?: number;
  /** Bits per second in both directions, while live traffic is on. */
  rate?: number;
  /** Where the link meets each node, on the sides that face each other. */
  at?: Attachment;
  /** A link between two routers that each head their own tree: both ends are drawn as plain ports. */
  peer?: boolean;
  /** The link runs over a tunnel. */
  tunnel?: boolean;
  /** True when the router that routes `routes` is at the target end of the link. */
  routesAtTarget?: boolean;
  /** Networks a router routes on this link, on its own interface and on VLAN subinterfaces. */
  routes?: { vlan?: number; network: string; ip: string; port: string }[];
  /** VLANs on the switch port: "V69" for an access port, "1, 69" for a trunk. */
  vlanText?: string;
  /** Outside the VLAN being shown. */
  dim?: boolean;
  /** Every port behind a group's cable, shown on hover. */
  sourcePortsAll?: string;
  /** Colours of the VLANs on the cable: one for an access port, several (striped) for a trunk. */
  vlanColors?: string[];
  /** A redundant cable (it closes a ring): whether spanning tree blocks it, and on which end; `loop` when it closes a loop on one switch. */
  redundant?: { blocked: boolean; blockedEnd?: 'source' | 'target'; loop?: boolean };
  /** A link bundle: how many cables it is made of and their ports at each end, shown on hover. */
  bundle?: { cables: number; sourcePorts?: string[]; targetPorts?: string[] };
}

export interface GroupData extends Record<string, unknown> {
  label: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}

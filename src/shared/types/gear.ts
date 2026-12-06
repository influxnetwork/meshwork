/** What is read over SNMP from the managed devices of a network. */

/** SNMP access configured for a network; the community itself never leaves the main process. */
export interface SnmpSettings {
  /** True when the network has a credential to read with: one chosen for it, or one tried on every network. */
  configured: boolean;
  version?: 'v2c';
  updatedAt?: string; // ISO 8601 UTC
  /** Ids of the credentials chosen for the network. */
  chosen: string[];
}

/** A saved SNMP credential, as the window sees it: its community never leaves the main process. */
export interface SnmpCredential {
  id: string;
  /** The name the user gave it. */
  label: string;
  version: 'v2c';
  /** Tried on every network, including those it was not chosen for. */
  tryEverywhere: boolean;
  updatedAt: string; // ISO 8601 UTC
  /** How many networks it was chosen for. */
  networks: number;
  /** Set when the system key store of this computer cannot read its community: it has to be saved again. */
  locked?: true;
}

/** One interface (port) of a managed device. */
/** Spanning tree state of a bridge port (BRIDGE-MIB), in the default instance. */
export type StpState = 'disabled' | 'blocking' | 'listening' | 'learning' | 'forwarding' | 'broken';

export interface GearInterface {
  ifIndex: number;
  /** Short name such as "gi16" or "eth0". */
  name: string;
  descr?: string;
  /** Description set by the administrator. */
  alias?: string;
  up: boolean;
  speedMbps?: number;
  /** True when the port is powering a device over Ethernet. */
  poe?: boolean;
  /** Power delivered on the port, when the device reports it. */
  poeWatts?: number;
  /** VLAN of untagged traffic on the port (PVID). */
  pvid?: number;
  /** VLANs the port carries with a tag (a trunk). */
  tagged?: number[];
  /** MAC address of the port itself. */
  mac?: string;
  /** Spanning tree state of the port, when the switch reports it. */
  stp?: StpState;
  /** Duplex the port negotiated (EtherLike-MIB), when the device reports it. */
  duplex?: Duplex;
  /** Interface index of the link bundle (LACP or static) this port is one of the cables of. */
  memberOf?: number;
}

export type Duplex = 'half' | 'full';

/** A VLAN configured on a managed switch. */
export interface GearVlan {
  id: number;
  name?: string;
}

/** System capabilities a neighbour announces over LLDP (IEEE 802.1AB); CDP capabilities are mapped onto them. */
export type LldpCapability = 'other' | 'repeater' | 'bridge' | 'wlanAccessPoint' | 'router' | 'telephone' | 'docsis' | 'station';

/** Neighbour discovery protocols a managed device reports neighbours from. */
export type NeighborProtocol = 'lldp' | 'cdp';

/** A device announced over LLDP or CDP on one of a managed device's ports. */
export interface GearNeighbor {
  /** Protocols the neighbour was heard on; one entry when both announce the same device. */
  protocols?: NeighborProtocol[];
  /** Hardware platform it announces over CDP, e.g. "cisco WS-C2960X-24PS-L". */
  platform?: string;
  /** Native (untagged) VLAN of its port, as it announces over CDP. */
  nativeVlan?: number;
  /** Duplex of its port, as it announces over CDP. */
  duplex?: Duplex;
  localIfIndex?: number;
  localPort: string;
  /** Chassis MAC address, when the chassis is identified by one. */
  chassisMac?: string;
  chassisId?: string;
  /** MAC address of the neighbour's port, when it identifies its port that way. */
  portMac?: string;
  /** Port name on the neighbour, e.g. "gi1/0/2" or "eth0". */
  remotePort?: string;
  sysName?: string;
  sysDescr?: string;
  mgmtIp?: string;
  /** Capabilities it has enabled, as it announces them. */
  capabilities?: LldpCapability[];
}

/** A MAC address a managed switch learned on one of its ports. */
export interface GearFdbEntry {
  mac: string;
  ifIndex?: number;
  vlan?: number;
  /** Manufacturer from the address, added when the reading is stored. */
  vendor?: string;
}

/** Everything read over SNMP from one managed device. */
export interface GearDevice {
  ip: string;
  sysName?: string;
  sysDescr?: string;
  sysObjectId?: string;
  uptimeSec?: number;
  /** Base MAC address of the bridge (switches). */
  mac?: string;
  interfaces: GearInterface[];
  neighbors: GearNeighbor[];
  fdb: GearFdbEntry[];
  /** Addresses the device itself talks to (its ARP table): IP to MAC. */
  arp: { ip: string; mac: string }[];
  /** VLANs configured on the device (802.1Q); ports carry their membership. */
  vlans?: GearVlan[];
  /**
   * The device's own IPv4 addresses and the interface each one is on (routers: one per network).
   * `assumed`: the device did not report the address; it was given to it for want of a better holder.
   */
  addresses?: { ip: string; prefix: number; ifIndex: number; assumed?: boolean }[];
  /** True when the device routes traffic between networks (IP forwarding on). */
  forwarding?: boolean;
  /** Number of bridge ports it reports: it switches frames, even when its MAC table reads empty. */
  bridgePorts?: number;
  /** The device's default route: where it sends traffic for other networks, and through which interface. */
  defaultRoute?: { nextHop?: string; ifIndex?: number };
  poe?: { budgetW?: number; usedW?: number };
  stpPriority?: number;
}

/** Result of reading a network's managed devices over SNMP. */
export interface GearSnapshot {
  networkId: string;
  collectedAt: string; // ISO 8601 UTC
  /** Addresses that were asked; `devices` lists the ones that answered. */
  probed: number;
  devices: GearDevice[];
  /** Inventory devices that got a MAC address (and vendor) from this reading. */
  macsFilled?: number;
}

/** Traffic on a managed device's port, averaged since the previous reading. */
export interface PortTraffic {
  ip: string;
  ifIndex: number;
  inBps: number;
  outBps: number;
}

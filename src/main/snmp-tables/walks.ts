/** The walks one reading of a managed device is made of. */
import type { Varbind } from './values';

export interface GearWalks {
  /** Scalars: sysName, sysDescr, sysObjectID, sysUpTime, bridge address, STP priority. */
  system: Varbind[];
  ifName: Varbind[];
  ifDescr: Varbind[];
  /** Port MAC addresses; older readings lack them. */
  ifPhysAddress?: Varbind[];
  ifAlias: Varbind[];
  ifOperStatus: Varbind[];
  ifHighSpeed: Varbind[];
  /** Which interface runs over which (IF-MIB ifStackTable); older readings lack it. */
  ifStack?: Varbind[];
  basePortIfIndex: Varbind[];
  qFdbPort: Varbind[];
  qFdbStatus: Varbind[];
  dot1dFdbPort: Varbind[];
  dot1dFdbStatus: Varbind[];
  /** Spanning tree state per bridge port; older readings lack it. */
  stpPortState?: Varbind[];
  ipNetToMedia: Varbind[];
  /** Newer ARP table (any address family), read only when the classic one is empty. */
  ipNetToPhysical?: Varbind[];
  ipAdEntIfIndex: Varbind[];
  ipAdEntNetMask: Varbind[];
  /** Default route entries from ipCidrRouteTable and inetCidrRouteTable (scalars hold ipRouteTable's). */
  defaultRoutes: Varbind[];
  vlanStaticName: Varbind[];
  vlanStaticEgress: Varbind[];
  vlanStaticUntagged: Varbind[];
  vlanCurrentEgress: Varbind[];
  vlanCurrentUntagged: Varbind[];
  pvid: Varbind[];
  /** IEEE 802.1Q bridge tables, read only when the classic VLAN tables are empty. */
  ieeeVlanStaticName?: Varbind[];
  ieeeVlanStaticEgress?: Varbind[];
  ieeeVlanStaticUntagged?: Varbind[];
  ieeePvid?: Varbind[];
  lldpLocPortId: Varbind[];
  lldpRem: Varbind[];
  lldpRemManAddr: Varbind[];
  cdpCache?: Varbind[];
  /** Cisco VLAN tables, read only when the device publishes no 802.1Q VLAN tables. */
  ciscoVlanName?: Varbind[];
  ciscoTrunkStatus?: Varbind[];
  ciscoTrunkNative?: Varbind[];
  /** All four allowed-VLAN bitmap columns. */
  ciscoTrunkVlans?: Varbind[];
  ciscoAccessVlan?: Varbind[];
  /** Read only when the device has CDP neighbours, whose duplex it is compared with. */
  dot3Duplex?: Varbind[];
  pethPortDetection: Varbind[];
  pethMain: Varbind[];
  poePortMilliwatts: Varbind[];
}

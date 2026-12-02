/** The OIDs of the tables and values read from a managed device. */
export const OID = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysObjectId: '1.3.6.1.2.1.1.2.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  ifDescr: '1.3.6.1.2.1.2.2.1.2',
  ifPhysAddress: '1.3.6.1.2.1.2.2.1.6',
  ifOperStatus: '1.3.6.1.2.1.2.2.1.8',
  ifName: '1.3.6.1.2.1.31.1.1.1.1',
  ifHCInOctets: '1.3.6.1.2.1.31.1.1.1.6',
  ifHCOutOctets: '1.3.6.1.2.1.31.1.1.1.10',
  ifHighSpeed: '1.3.6.1.2.1.31.1.1.1.15',
  ifStackStatus: '1.3.6.1.2.1.31.1.2.1.3',
  ifAlias: '1.3.6.1.2.1.31.1.1.1.18',
  baseBridgeAddress: '1.3.6.1.2.1.17.1.1.0',
  basePortIfIndex: '1.3.6.1.2.1.17.1.4.1.2',
  stpPriority: '1.3.6.1.2.1.17.2.2.0',
  dot1dFdbPort: '1.3.6.1.2.1.17.4.3.1.2',
  dot1dFdbStatus: '1.3.6.1.2.1.17.4.3.1.3',
  stpPortState: '1.3.6.1.2.1.17.2.15.1.3',
  qFdbPort: '1.3.6.1.2.1.17.7.1.2.2.1.2',
  qFdbStatus: '1.3.6.1.2.1.17.7.1.2.2.1.3',
  ipNetToMedia: '1.3.6.1.2.1.4.22.1.2',
  ipNetToPhysical: '1.3.6.1.2.1.4.35.1.4',
  ipForwarding: '1.3.6.1.2.1.4.1.0',
  /** Default route in the three route tables devices publish (RFC 1213, 2096 and 4292). */
  ipRouteNextHopDefault: '1.3.6.1.2.1.4.21.1.7.0.0.0.0',
  ipRouteIfIndexDefault: '1.3.6.1.2.1.4.21.1.2.0.0.0.0',
  ipCidrRouteIfIndexDefault: '1.3.6.1.2.1.4.24.4.1.5.0.0.0.0.0.0.0.0',
  inetCidrRouteIfIndexDefault: '1.3.6.1.2.1.4.24.7.1.7.1.4.0.0.0.0.0',
  ipAdEntIfIndex: '1.3.6.1.2.1.4.20.1.2',
  ipAdEntNetMask: '1.3.6.1.2.1.4.20.1.3',
  /** 802.1Q VLANs (Q-BRIDGE-MIB): names, member and untagged ports (configured and current), PVIDs. */
  vlanStaticName: '1.3.6.1.2.1.17.7.1.4.3.1.1',
  vlanStaticEgress: '1.3.6.1.2.1.17.7.1.4.3.1.2',
  vlanStaticUntagged: '1.3.6.1.2.1.17.7.1.4.3.1.4',
  vlanCurrentEgress: '1.3.6.1.2.1.17.7.1.4.2.1.4',
  vlanCurrentUntagged: '1.3.6.1.2.1.17.7.1.4.2.1.5',
  pvid: '1.3.6.1.2.1.17.7.1.4.5.1.1',
  // IEEE8021-Q-BRIDGE-MIB: the same data indexed by bridge component, which some switches publish instead.
  ieeeVlanStaticName: '1.3.111.2.802.1.1.4.1.4.3.1.3',
  ieeeVlanStaticEgress: '1.3.111.2.802.1.1.4.1.4.3.1.4',
  ieeeVlanStaticUntagged: '1.3.111.2.802.1.1.4.1.4.3.1.6',
  ieeePvid: '1.3.111.2.802.1.1.4.1.4.5.1.1',
  lldpLocPortId: '1.0.8802.1.1.2.1.3.7.1.3',
  lldpRem: '1.0.8802.1.1.2.1.4.1.1',
  lldpRemManAddr: '1.0.8802.1.1.2.1.4.2.1.3',
  /** CDP neighbour cache (CISCO-CDP-MIB cdpCacheEntry), indexed by local ifIndex and device index. */
  cdpCache: '1.3.6.1.4.1.9.9.23.1.2.1.1',
  /**
   * Cisco VLAN tables, for switches without 802.1Q tables: VLAN names (CISCO-VTP-MIB, indexed by
   * management domain and VLAN), per-port trunking state, native VLAN and allowed VLANs (bitmaps of
   * VLANs 0-1023, 1024-2047, 2048-3071 and 3072-4095), and the VLAN of access ports
   * (CISCO-VLAN-MEMBERSHIP-MIB). All but the names are indexed by ifIndex.
   */
  ciscoVlanName: '1.3.6.1.4.1.9.9.46.1.3.1.1.4',
  ciscoTrunkStatus: '1.3.6.1.4.1.9.9.46.1.6.1.1.14',
  ciscoTrunkNative: '1.3.6.1.4.1.9.9.46.1.6.1.1.5',
  ciscoTrunkVlans1k: '1.3.6.1.4.1.9.9.46.1.6.1.1.4',
  ciscoTrunkVlans2k: '1.3.6.1.4.1.9.9.46.1.6.1.1.17',
  ciscoTrunkVlans3k: '1.3.6.1.4.1.9.9.46.1.6.1.1.18',
  ciscoTrunkVlans4k: '1.3.6.1.4.1.9.9.46.1.6.1.1.19',
  ciscoAccessVlan: '1.3.6.1.4.1.9.9.68.1.2.2.1.2',
  /** Negotiated duplex of each interface (EtherLike-MIB dot3StatsDuplexStatus). */
  dot3Duplex: '1.3.6.1.2.1.10.7.2.1.19',
  pethPortDetection: '1.3.6.1.2.1.105.1.1.1.6',
  pethMain: '1.3.6.1.2.1.105.1.3.1.1',
  /** Per-port PoE output power in milliwatts, published by Cisco small-business switches. */
  poePortMilliwattsSb: '1.3.6.1.4.1.9.6.1.101.108.1.1.5',
  /** Per-port PoE power drawn, in milliwatts, published by Cisco Catalyst switches (indexed like the PoE port table). */
  poePortMilliwattsCisco: '1.3.6.1.4.1.9.9.402.1.2.1.9',
} as const;

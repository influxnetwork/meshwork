/** Networks and devices as the inventory keeps them across scans. */
import type { DiscoveredHost } from './scan';

/** A host as stored in the inventory, across scans. */
/**
 * How the scanner recognises a network. `fingerprint` is the stable identity: the router's MAC
 * when it is known (`gw:<mac>`), the local subnet otherwise (`subnet:<cidr>`), or the scanned
 * range for networks this computer is not attached to (`range:<targets>`).
 */
export interface NetworkIdentity {
  fingerprint: string;
  /** Subnet in CIDR notation, or the scanned range for remote networks. */
  cidr: string;
  gatewayIp?: string;
  gatewayMac?: string;
  gatewayVendor?: string;
  /** True when this computer is attached to the network. */
  local: boolean;
}

/** A network stored in the inventory; every asset and scan belongs to exactly one. */
export interface Network {
  id: string;
  name: string;
  fingerprint: string;
  cidr: string;
  /**
   * Ranges scanned into the network besides `cidr`, comma-separated: for a network known by its
   * router, whose `cidr` is the subnet that names it. A network known by its ranges keeps them
   * all in `cidr`.
   */
  alsoScanned?: string;
  gatewayIp?: string;
  gatewayMac?: string;
  createdAt: string; // ISO 8601 UTC
  lastScanAt: string; // ISO 8601 UTC
}

export interface Asset extends DiscoveredHost {
  id: string;
  networkId: string;
  firstSeen: string; // ISO 8601 UTC
  lastSeen: string; // ISO 8601 UTC
  lastRunId: string;
  /** True when the asset was first seen in its most recent scan. */
  isNew: boolean;
  /**
   * Set on a device shown with what an SNMP reading tells of it: what the scan itself found of
   * the values the reading replaced.
   */
  scanned?: Pick<DiscoveredHost, 'type' | 'typeConfidence' | 'hostname' | 'os' | 'osConfidence' | 'evidence'>;
}

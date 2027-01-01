/** What a scan is asked to do and what it learns about each address. */
import type { Observed } from '../fingerprint/types';
import type { Severity, DeviceType } from './device';

export type PortProfile = 'top' | 'all' | 'custom' | 'none';
export type Timing = 'cautious' | 'balanced' | 'aggressive';

export interface ScanSettings {
  /** Raw target text: IPs, ranges, CIDR blocks or "localhost", separated by ';' ',' or whitespace. */
  targets: string;
  portProfile: PortProfile;
  /** Port list for the custom profile, e.g. "22,80,443,8000-8100". */
  customPorts: string;
  timing: Timing;
  resolveNames: boolean;
  /** Id of a network the devices found are added to, whatever ranges are scanned. */
  intoNetwork?: string;
}

export const DEFAULT_SETTINGS: ScanSettings = {
  targets: '',
  portProfile: 'top',
  customPorts: '',
  timing: 'balanced',
  resolveNames: true,
};

export interface OpenPort {
  port: number;
  service: string;
}

export interface RiskFinding {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
}

export type LivenessSource = 'tcp' | 'icmp' | 'arp';

/** Global (2000::/3), unique local (fc00::/7) or link-local (fe80::/10). */
export type Ipv6Scope = 'global' | 'unique-local' | 'link-local';

export interface Ipv6Address {
  address: string;
  scope: Ipv6Scope;
}
export type NameSource = 'dns' | 'mdns' | 'netbios';

/** Everything one scan learned about a single address. */
export interface DiscoveredHost {
  ip: string;
  mac?: string;
  /** Set when the MAC address came from a switch or router over SNMP, not from the scan itself. */
  macSource?: 'snmp';
  vendor?: string;
  hostname?: string;
  /** Optional physical location imported from an external inventory. */
  location?: string;
  /** Optional free-text notes imported from an external inventory. */
  notes?: string;
  /** True when type/hostname were explicitly set by the user and should survive rescans. */
  manualOverride?: boolean;
  /** IPv6 addresses seen for the same MAC address, global first. */
  ipv6?: Ipv6Address[];
  names: { source: NameSource; name: string }[];
  aliveVia: LivenessSource[];
  rttMs?: number;
  ttl?: number;
  ports: OpenPort[];
  type: DeviceType;
  typeConfidence: number;
  os?: string;
  osConfidence?: number;
  /** Short human-readable reasons behind the type/OS guess. */
  evidence: string[];
  /** Version of the fingerprint rules that classified the device, e.g. "rules-1"; absent before v0.5.18. */
  fingerprint?: string;
  /** Evidence from the identify phase: announced services, device descriptions, web page, certificate, SSH greeting. */
  observed?: Observed;
  risks: RiskFinding[];
}

/** The rows of the inventory database and how they become the devices and networks the app works with. */
import type { Asset, DiscoveredHost, Network } from '@shared/types';

export interface AssetRow {
  id: string;
  network_id: string;
  key: string;
  ip: string;
  mac: string | null;
  data: string;
  first_seen: string;
  last_seen: string;
  first_run_id: string;
  last_run_id: string;
  /** Present when read through ASSET_SELECT: the run that last saw any device of the network. */
  latest_run_id?: string;
}

/**
 * Selects assets with the network's latest run: the run of the device seen most recently. A device
 * is new only when that run is the one that first saw it, so a device that appeared in one earlier
 * scan and was not seen again stops being new.
 */
export const ASSET_SELECT = `select a.*, (select b.last_run_id from assets b where b.network_id = a.network_id
  order by b.last_seen desc limit 1) as latest_run_id from assets a`;

export interface NetworkRow {
  id: string;
  name: string;
  fingerprint: string;
  cidr: string;
  also_scanned: string | null;
  gateway_ip: string | null;
  gateway_mac: string | null;
  created_at: string;
  last_scan_at: string;
}

/** The ranges of a comma-separated list, trimmed, without empty ones. */
export function splitRanges(text: string | null): string[] {
  return (text ?? '').split(',').map((r) => r.trim()).filter(Boolean);
}

export function keyFor(host: DiscoveredHost): string {
  return host.mac ? `mac:${host.mac}` : `ip:${host.ip}`;
}

export function toAsset(row: AssetRow): Asset {
  const host = JSON.parse(row.data) as DiscoveredHost;
  return {
    ...host,
    id: row.id,
    networkId: row.network_id,
    firstSeen: row.first_seen,
    lastSeen: row.last_seen,
    lastRunId: row.last_run_id,
    isNew: row.first_run_id === (row.latest_run_id ?? row.last_run_id),
  };
}

export function toNetwork(row: NetworkRow): Network {
  return {
    id: row.id,
    name: row.name,
    fingerprint: row.fingerprint,
    cidr: row.cidr,
    alsoScanned: row.also_scanned ?? undefined,
    gatewayIp: row.gateway_ip ?? undefined,
    gatewayMac: row.gateway_mac ?? undefined,
    createdAt: row.created_at,
    lastScanAt: row.last_scan_at,
  };
}

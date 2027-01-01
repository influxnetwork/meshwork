/**
 * Transactional, non-destructive merge of imported CSV/JSON device metadata into the SQLite
 * inventory database. Matching prefers MAC address over IP address within the target network.
 */
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { DiscoveredHost, Network } from '@shared/types';
import type { ImportDeviceEntry } from '@shared/import-devices';
import type { AssetRow, NetworkRow } from './inventory-rows';

interface ImportContext {
  db: DatabaseSync;
  now: string;
  byName: Map<string, string>;
  byCidr: Map<string, string>;
  fallbackNetworkId?: string;
}

function getFallbackNetwork(ctx: ImportContext): string {
  if (ctx.fallbackNetworkId) return ctx.fallbackNetworkId;
  const existing = ctx.db.prepare('select * from networks where fingerprint = ?').get('import:default') as unknown as NetworkRow | undefined;
  if (existing) {
    ctx.fallbackNetworkId = existing.id;
    return existing.id;
  }
  const id = randomUUID();
  ctx.db
    .prepare('insert into networks (id, name, fingerprint, cidr, created_at, last_scan_at) values (?, ?, ?, ?, ?, ?)')
    .run(id, 'Imported devices', 'import:default', 'Imported', ctx.now, ctx.now);
  ctx.fallbackNetworkId = id;
  return id;
}

function resolveImportNetwork(ctx: ImportContext, entry: ImportDeviceEntry): string {
  const netKey = entry.network?.toLowerCase();
  return (netKey && (ctx.byName.get(netKey) ?? ctx.byCidr.get(netKey))) || getFallbackNetwork(ctx);
}

function findMatchingRow(db: DatabaseSync, networkId: string, entry: ImportDeviceEntry): AssetRow | undefined {
  const mac = entry.mac?.toLowerCase();
  if (mac) {
    const byMac = db.prepare('select * from assets where network_id = ? and lower(mac) = ? limit 1').get(networkId, mac) as unknown as AssetRow | undefined;
    if (byMac) return byMac;
  }
  if (!entry.ip) return undefined;
  return db.prepare('select * from assets where network_id = ? and ip = ? order by last_seen desc limit 1').get(networkId, entry.ip) as unknown as AssetRow | undefined;
}

function mergeHost(prev: DiscoveredHost, entry: ImportDeviceEntry): DiscoveredHost {
  const mac = entry.mac?.toLowerCase();
  return {
    ...prev,
    ...(entry.hostname ? { hostname: entry.hostname } : {}),
    ...(entry.vendor ? { vendor: entry.vendor } : {}),
    ...(entry.type ? { type: entry.type, typeConfidence: Math.max(prev.typeConfidence ?? 0, 1) } : {}),
    ...(entry.os ? { os: entry.os, osConfidence: Math.max(prev.osConfidence ?? 0, 1) } : {}),
    ...(entry.location ? { location: entry.location } : {}),
    ...(entry.notes ? { notes: entry.notes } : {}),
    ...(entry.type ? { manualOverride: true } : {}),
    ...(mac && !prev.mac ? { mac } : {}),
  };
}

function buildImportedHost(entry: ImportDeviceEntry): DiscoveredHost {
  const mac = entry.mac?.toLowerCase();
  return {
    ip: entry.ip as string,
    mac,
    vendor: entry.vendor,
    hostname: entry.hostname,
    location: entry.location,
    notes: entry.notes,
    names: [],
    aliveVia: [],
    ports: [],
    type: entry.type ?? 'unknown',
    typeConfidence: entry.type ? 1 : 0,
    ...(entry.type ? { manualOverride: true } : {}),
    os: entry.os,
    osConfidence: entry.os ? 1 : undefined,
    evidence: ['imported from file'],
    risks: [],
  };
}

function updateMatchingRow(
  ctx: ImportContext,
  networkId: string,
  row: AssetRow,
  entry: ImportDeviceEntry,
): void {
  const mac = entry.mac?.toLowerCase();
  const merged = mergeHost(JSON.parse(row.data) as DiscoveredHost, entry);
  const newKey = mac && !row.mac ? `mac:${mac}` : row.key;
  const keyTaken = newKey !== row.key ? ctx.db.prepare('select id from assets where network_id = ? and key = ? and id <> ?').get(networkId, newKey, row.id) : undefined;
  ctx.db.prepare('update assets set key = ?, ip = ?, mac = coalesce(?, mac), data = ? where id = ?').run(keyTaken ? row.key : newKey, row.ip, mac ?? null, JSON.stringify(merged), row.id);
}

/** Applies imported device entries inside one SQLite transaction. */
export function importDevicesInto(
  db: DatabaseSync,
  networks: Network[],
  entries: ImportDeviceEntry[],
  targetNetworkId?: string,
): { updated: number; created: number; skipped: number } {
  const ctx: ImportContext = {
    db,
    now: new Date().toISOString(),
    byName: new Map(networks.map((n) => [n.name.toLowerCase(), n.id])),
    byCidr: new Map(networks.map((n) => [n.cidr.toLowerCase(), n.id])),
    fallbackNetworkId: targetNetworkId && networks.some((n) => n.id === targetNetworkId) ? targetNetworkId : networks[0]?.id,
  };
  const insertRow = db.prepare(
    'insert into assets (id, network_id, key, ip, mac, data, first_seen, last_seen, first_run_id, last_run_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  let updated = 0;
  let created = 0;
  let skipped = 0;

  db.exec('begin');
  try {
    for (const entry of entries) {
      const networkId = resolveImportNetwork(ctx, entry);
      const row = findMatchingRow(db, networkId, entry);
      if (row) {
        updateMatchingRow(ctx, networkId, row, entry);
        updated++;
      } else if (!entry.ip) {
        skipped++;
      } else {
        const host = buildImportedHost(entry);
        const key = host.mac ? `mac:${host.mac}` : `ip:${host.ip}`;
        insertRow.run(randomUUID(), networkId, key, host.ip, host.mac ?? null, JSON.stringify(host), ctx.now, ctx.now, 'import', 'import');
        created++;
      }
    }
    db.exec('commit');
    return { updated, created, skipped };
  } catch (err) {
    db.exec('rollback');
    throw err;
  }
}

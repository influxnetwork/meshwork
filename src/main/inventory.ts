/**
 * Local inventory of discovered devices, stored in SQLite in the user data folder.
 * Devices are grouped by network. Within a network a device is identified by its MAC when known,
 * otherwise by its IP address; the same device seen on two networks is kept once per network.
 */
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Asset, DeviceType, DiscoveredHost, GearDevice, GearSnapshot, Network, NetworkIdentity, ScanSummary } from '@shared/types';
import { toCsv } from '@shared/csv';
import type { ImportDeviceEntry } from '@shared/import-devices';
import type { AssetPatch } from '@shared/ipc/bridge';
import { classifyHost } from '@shared/fingerprint';
import { uniqueGear } from '@shared/gear';
import { evaluateRisks } from '@shared/risks';
import { withWhatWasRead } from '@shared/told-by-reading';
import { ipv4Number } from '@shared/net/ipv4';
import { CredentialStore } from './credential-store';
import { importDevicesInto } from './inventory-import';
import { MIGRATIONS, type Migration } from './inventory-migrations';
import { ASSET_SELECT, keyFor, splitRanges, toAsset, toNetwork, type AssetRow, type NetworkRow } from './inventory-rows';

/** Default name for a new network: its subnet, plus the router maker when known. */
export function defaultNetworkName(identity: NetworkIdentity): string {
  if (!identity.local) return identity.cidr;
  const maker = identity.gatewayVendor && identity.gatewayVendor !== 'Private address' ? identity.gatewayVendor.split(/[ ,]/)[0] : undefined;
  return maker ? `${identity.cidr} · ${maker} router` : identity.cidr;
}

export class Inventory {
  private db: DatabaseSync;
  /** The saved SNMP credentials, kept in the same database. */
  readonly credentials: CredentialStore;
  /** Network → the devices of its stored reading and when it was taken, parsed once per reading. */
  private readings = new Map<string, { at: string; devices: GearDevice[] }>();

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
    const { user_version } = this.db.prepare('pragma user_version').get() as { user_version: number };
    for (let v = user_version; v < MIGRATIONS.length; v++) {
      const step = MIGRATIONS[v] as Migration;
      this.db.exec('begin');
      try {
        if (typeof step === 'string') this.db.exec(step);
        else step(this.db);
        this.db.exec(`pragma user_version = ${v + 1}`);
        this.db.exec('commit');
      } catch (err) {
        this.db.exec('rollback');
        throw err;
      }
    }
    this.credentials = new CredentialStore(this.db);
  }

  private row(sql: string, ...params: (string | number | null)[]): AssetRow | undefined {
    return this.db.prepare(sql).get(...params) as unknown as AssetRow | undefined;
  }

  private networkRow(sql: string, ...params: (string | number | null)[]): NetworkRow | undefined {
    return this.db.prepare(sql).get(...params) as unknown as NetworkRow | undefined;
  }

  /**
   * Returns the network for a scan, creating it on first sight. A network known only by its
   * subnet (an earlier scan without the router's MAC) is adopted when the router is identified,
   * so the same network is not split in two.
   */
  resolveNetwork(identity: NetworkIdentity): Network {
    const now = new Date().toISOString();
    // A local scan that could not read the router's MAC (no local network permission, or the
    // router did not answer) belongs to the one known network on that subnet whose router is
    // identified. With two such networks it cannot tell them apart and keeps a subnet-only one.
    if (identity.local && !identity.gatewayMac) {
      const routed = this.db
        .prepare('select * from networks where cidr = ? and gateway_mac is not null order by last_scan_at desc limit 2')
        .all(identity.cidr) as unknown as NetworkRow[];
      if (routed.length === 1 && routed[0]) {
        this.db.prepare('update networks set last_scan_at = ? where id = ?').run(now, routed[0].id);
        return toNetwork(this.networkRow('select * from networks where id = ?', routed[0].id) as NetworkRow);
      }
    }
    let row = this.networkRow('select * from networks where fingerprint = ?', identity.fingerprint);
    if (!row) {
      // Networks migrated from before networks existed match any scan of the same range;
      // subnet-only networks are refined once their router is known.
      row = this.networkRow(
        `select * from networks where gateway_mac is null and cidr = ?
           and (fingerprint like 'legacy:%' or (? = 1 and fingerprint like 'subnet:%'))
         order by last_scan_at desc limit 1`,
        identity.cidr,
        identity.local ? 1 : 0,
      );
    }
    if (row) {
      this.db
        .prepare(
          `update networks set fingerprint = ?, cidr = ?, gateway_ip = coalesce(?, gateway_ip),
             gateway_mac = coalesce(?, gateway_mac), last_scan_at = ? where id = ?`,
        )
        .run(identity.fingerprint, identity.cidr, identity.gatewayIp ?? null, identity.gatewayMac ?? null, now, row.id);
      return toNetwork(this.networkRow('select * from networks where id = ?', row.id) as NetworkRow);
    }
    const id = randomUUID();
    this.db
      .prepare(
        `insert into networks (id, name, fingerprint, cidr, gateway_ip, gateway_mac, created_at, last_scan_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, defaultNetworkName(identity), identity.fingerprint, identity.cidr, identity.gatewayIp ?? null, identity.gatewayMac ?? null, now, now);
    return toNetwork(this.networkRow('select * from networks where id = ?', id) as NetworkRow);
  }

  /**
   * Adds scanned ranges to a network, for a scan run into it. A network known by its ranges keeps
   * being found by the whole set; one known by its router keeps its identity. Undefined when the
   * network does not exist.
   */
  extendNetwork(id: string, ranges: string): Network | undefined {
    const row = this.networkRow('select * from networks where id = ?', id);
    if (!row) return undefined;
    const now = new Date().toISOString();
    if (row.fingerprint.startsWith('range:')) {
      const have = splitRanges(row.cidr);
      const added = [...new Set(splitRanges(ranges))].filter((r) => !have.includes(r));
      const cidr = [...have, ...added].join(', ');
      const fingerprint = `range:${cidr}`;
      const taken = added.length ? this.networkRow('select * from networks where fingerprint = ? and id <> ?', fingerprint, id) : undefined;
      if (added.length && !taken) this.db.prepare('update networks set cidr = ?, fingerprint = ? where id = ?').run(cidr, fingerprint, id);
    }
    this.db.prepare('update networks set last_scan_at = ? where id = ?').run(now, id);
    return toNetwork(this.networkRow('select * from networks where id = ?', id) as NetworkRow);
  }

  /**
   * Remembers the ranges a finished scan covered in a network known by its router, besides the
   * subnet that names it. A network known by its ranges holds them all in those ranges already,
   * and is returned as it is. Undefined when the network does not exist.
   */
  rememberScanned(id: string, ranges: string): Network | undefined {
    const row = this.networkRow('select * from networks where id = ?', id);
    if (!row) return undefined;
    if (!row.fingerprint.startsWith('range:')) {
      const kept = splitRanges(row.also_scanned);
      const have = [...splitRanges(row.cidr), ...kept];
      const added = [...new Set(splitRanges(ranges))].filter((r) => !have.includes(r));
      if (added.length) this.db.prepare('update networks set also_scanned = ? where id = ?').run([...kept, ...added].join(', '), id);
    }
    return toNetwork(this.networkRow('select * from networks where id = ?', id) as NetworkRow);
  }

  networks(): Network[] {
    return (this.db.prepare('select * from networks order by last_scan_at desc').all() as unknown as NetworkRow[]).map(toNetwork);
  }

  renameNetwork(id: string, name: string): Network {
    this.db.prepare('update networks set name = ? where id = ?').run(name, id);
    const row = this.networkRow('select * from networks where id = ?', id);
    if (!row) throw new Error('Network not found');
    return toNetwork(row);
  }

  removeNetwork(id: string) {
    this.db.prepare('delete from networks where id = ?').run(id);
    this.readings.delete(id);
  }

  /** Deletes a network that holds no devices (a scan that found nothing). Returns true if deleted. */
  removeNetworkIfEmpty(id: string): boolean {
    const { n } = this.db.prepare('select count(*) as n from assets where network_id = ?').get(id) as { n: number };
    if (n > 0) return false;
    this.removeNetwork(id);
    return true;
  }

  /**
   * Inserts or updates the asset for a host seen in `runId` on `networkId`. Within a run, later
   * events carry more complete data and replace earlier ones. A host first seen without a MAC is
   * re-keyed when a scan sees its MAC. A MAC kept from an earlier reading does not re-key it:
   * several addresses of one device, or a device found at a new address, carry the same MAC.
   */
  upsert(host: DiscoveredHost, runId: string, networkId: string): Asset {
    const now = new Date().toISOString();
    const key = keyFor(host);
    const seenMac = !!host.mac;
    const row = this.rowOf(host, networkId, key);
    if (row) host = this.withWhatWasKnown(host, row, networkId);
    const data = JSON.stringify(host);
    if (row) {
      const newKey = seenMac ? key : row.key;
      this.db
        .prepare('update assets set key = ?, ip = ?, mac = coalesce(?, mac), data = ?, last_seen = ?, last_run_id = ? where id = ?')
        .run(newKey, host.ip, host.mac ?? null, data, now, runId, row.id);
      return this.shown([toAsset(this.row(`${ASSET_SELECT} where a.id = ?`, row.id) as AssetRow)])[0] as Asset;
    }

    const id = randomUUID();
    this.db
      .prepare(
        `insert into assets (id, network_id, key, ip, mac, data, first_seen, last_seen, first_run_id, last_run_id)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, networkId, key, host.ip, host.mac ?? null, data, now, now, runId, runId);
    return this.shown([toAsset(this.row(`${ASSET_SELECT} where a.id = ?`, id) as AssetRow)])[0] as Asset;
  }

  /**
   * The row already kept for a host: by its key; for a host with a MAC, else the one kept under
   * its address; for a host without one, else the latest seen at its address.
   */
  private rowOf(host: DiscoveredHost, networkId: string, key: string): AssetRow | undefined {
    const row = this.row('select * from assets where network_id = ? and key = ?', networkId, key);
    if (row) return row;
    if (host.mac) return this.row('select * from assets where network_id = ? and key = ?', networkId, `ip:${host.ip}`);
    return this.row('select * from assets where network_id = ? and ip = ? order by last_seen desc limit 1', networkId, host.ip);
  }

  /** The host with what its row already knew and this scan did not see: the MAC, manual notes/location, and the identify evidence. */
  private withWhatWasKnown(host: DiscoveredHost, row: AssetRow, networkId: string): DiscoveredHost {
    const prev = JSON.parse(row.data) as DiscoveredHost;
    host = keepManualFields(host, prev);
    // A scan that cannot see MAC addresses (a remote range, or no local network permission) keeps
    // the MAC already known for the device, and where it came from, until a scan sees one.
    if (!host.mac && row.mac) {
      host = { ...host, mac: row.mac, macSource: prev.macSource, vendor: host.vendor ?? prev.vendor };
    }
    // Identify evidence is collected only by some scans (not without a port scan, and devices do
    // not always answer): a scan without it keeps the evidence already known, and the type it gives.
    // Only for the same device: an address alone may have been handed to another device.
    if (host.observed || !host.mac || row.mac !== host.mac) return host;
    if (!prev.observed) return host;
    const gateway = this.networkRow('select * from networks where id = ?', networkId)?.gateway_ip;
    host = { ...host, observed: prev.observed };
    Object.assign(host, classifyHost(host, gateway ? [gateway] : []));
    host.risks = evaluateRisks(host);
    return host;
  }

  /** Non-destructively merges imported CSV/JSON device entries inside a single SQLite transaction. */
  importDevices(entries: ImportDeviceEntry[], targetNetworkId?: string): { updated: number; created: number; skipped: number } {
    return importDevicesInto(this.db, this.networks(), entries, targetNetworkId);
  }

  /** Saves manual edits (type, hostname, location, notes) on one asset and marks it preserved across rescans. */
  updateAsset(id: string, patch: AssetPatch): Asset {
    const row = this.row('select * from assets where id = ?', id);
    if (!row) throw new Error('Device not found.');
    const prev = JSON.parse(row.data) as DiscoveredHost;
    const type: DeviceType = patch.type ?? prev.type;
    const hostname = patch.hostname !== undefined ? patch.hostname || undefined : prev.hostname;
    const location = patch.location !== undefined ? patch.location || undefined : prev.location;
    const notes = patch.notes !== undefined ? patch.notes || undefined : prev.notes;
    const next: DiscoveredHost = {
      ...prev,
      type,
      typeConfidence: patch.type ? 1 : prev.typeConfidence,
      hostname,
      location,
      notes,
      manualOverride: true,
    };
    this.db.prepare('update assets set data = ? where id = ?').run(JSON.stringify(next), id);
    return this.shown([toAsset(this.row(`${ASSET_SELECT} where a.id = ?`, id) as AssetRow)])[0] as Asset;
  }

  /** Every device, the latest seen first, each with what the reading of its network tells of it. */
  list(): Asset[] {
    return this.shown((this.db.prepare(`${ASSET_SELECT} order by a.last_seen desc`).all() as unknown as AssetRow[]).map(toAsset));
  }

  /**
   * Devices as they are shown: each with the type, system and name the SNMP reading of its
   * network tells of it. The rows keep what the scans found, so a newer reading, or newer
   * definitions, change what is shown without a scan.
   */
  private shown(assets: Asset[]): Asset[] {
    const byNetwork = new Map<string, Asset[]>();
    for (const a of assets) {
      const list = byNetwork.get(a.networkId);
      if (list) list.push(a);
      else byNetwork.set(a.networkId, [a]);
    }
    const told = new Map<string, Asset>();
    for (const [networkId, list] of byNetwork) for (const a of withWhatWasRead(list, this.readDevices(networkId))) told.set(a.id, a);
    return assets.map((a) => told.get(a.id) ?? a);
  }

  /** The devices of the stored reading of a network; none when it was never read. */
  private readDevices(networkId: string): GearDevice[] {
    const row = this.db.prepare('select collected_at from gear_snapshots where network_id = ?').get(networkId) as { collected_at: string } | undefined;
    if (!row) return [];
    const kept = this.readings.get(networkId);
    if (kept?.at === row.collected_at) return kept.devices;
    const devices = this.gearSnapshot(networkId)?.devices ?? [];
    this.readings.set(networkId, { at: row.collected_at, devices });
    return devices;
  }

  /** Returns the assets with these ids, in the order the ids were given; unknown ids are skipped. */
  get(ids: string[]): Asset[] {
    if (!ids.length) return [];
    const marks = ids.map(() => '?').join(',');
    const found = new Map(
      this.shown((this.db.prepare(`${ASSET_SELECT} where a.id in (${marks})`).all(...ids) as unknown as AssetRow[]).map(toAsset)).map((a) => [a.id, a] as const),
    );
    return ids.flatMap((id) => found.get(id) ?? []);
  }

  remove(id: string) {
    this.db.prepare('delete from assets where id = ?').run(id);
  }

  clear() {
    this.db.exec('delete from assets; delete from scan_runs; delete from networks;');
    this.readings.clear();
  }

  countNew(runId: string): number {
    return (this.db.prepare('select count(*) as n from assets where first_run_id = ?').get(runId) as { n: number }).n;
  }

  recordRun(s: ScanSummary) {
    this.db
      .prepare(
        `insert or replace into scan_runs (id, network_id, targets, started_at, finished_at, status, scanned, live, new_assets, open_ports, risks)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(s.runId, s.networkId ?? null, s.targets, s.startedAt, s.finishedAt, s.status, s.scanned, s.live, s.newAssets, s.openPorts, s.risks);
  }

  /** Removes one scan from the history; devices and networks are kept. */
  removeRun(id: string) {
    this.db.prepare('delete from scan_runs where id = ?').run(id);
  }

  runs(limit = 20): ScanSummary[] {
    const rows = this.db.prepare('select * from scan_runs order by started_at desc limit ?').all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      runId: String(r.id),
      networkId: r.network_id ? String(r.network_id) : undefined,
      targets: String(r.targets),
      startedAt: String(r.started_at),
      finishedAt: String(r.finished_at),
      status: r.status as ScanSummary['status'],
      scanned: Number(r.scanned),
      live: Number(r.live),
      newAssets: Number(r.new_assets),
      openPorts: Number(r.open_ports),
      risks: Number(r.risks),
    }));
  }

  /**
   * Gives MAC addresses (and vendors) read over SNMP to devices of a network that have none, or
   * whose address also came from SNMP and has changed (the IP now belongs to another device).
   * Device identity is untouched, so later scans without MAC addresses still match by IP.
   * Returns how many devices were updated.
   */
  fillMacs(networkId: string, entries: { ip: string; mac: string; vendor?: string }[]): number {
    const byIp = new Map(entries.map((e) => [e.ip, e]));
    const rows = this.db.prepare('select * from assets where network_id = ?').all(networkId) as unknown as AssetRow[];
    const update = this.db.prepare('update assets set mac = ?, data = ? where id = ?');
    let changed = 0;
    for (const row of rows) {
      const found = byIp.get(row.ip);
      if (!found) continue;
      const host = JSON.parse(row.data) as DiscoveredHost;
      const replaceable = !host.mac || (host.macSource === 'snmp' && host.mac !== found.mac);
      if (!replaceable) continue;
      const vendor = found.vendor && found.vendor !== 'Private address' ? found.vendor : host.macSource === 'snmp' ? undefined : host.vendor;
      update.run(found.mac, JSON.stringify({ ...host, mac: found.mac, macSource: 'snmp', vendor }), row.id);
      changed++;
    }
    return changed;
  }

  /**
   * Names the vendor of devices that have a MAC address but no vendor yet, after the vendor
   * database grew. Returns how many devices were updated.
   */
  fillVendors(lookup: (mac: string) => string | undefined): number {
    const rows = this.db.prepare('select * from assets where mac is not null').all() as unknown as AssetRow[];
    const update = this.db.prepare('update assets set data = ? where id = ?');
    let changed = 0;
    for (const row of rows) {
      const host = JSON.parse(row.data) as DiscoveredHost;
      if (host.vendor && host.vendor !== 'Private address') continue;
      const vendor = lookup(row.mac as string);
      if (!vendor || vendor === host.vendor) continue;
      update.run(JSON.stringify({ ...host, vendor }), row.id);
      changed++;
    }
    return changed;
  }

  gearSnapshot(networkId: string): GearSnapshot | null {
    const row = this.db.prepare('select data from gear_snapshots where network_id = ?').get(networkId) as { data: string } | undefined;
    if (!row) return null;
    // Readings stored before devices were merged can hold one device several times.
    const snapshot = JSON.parse(row.data) as GearSnapshot;
    return { ...snapshot, devices: uniqueGear(snapshot.devices) };
  }

  saveGearSnapshot(snapshot: GearSnapshot) {
    this.db
      .prepare(
        `insert into gear_snapshots (network_id, collected_at, data) values (?, ?, ?)
         on conflict(network_id) do update set collected_at = excluded.collected_at, data = excluded.data`,
      )
      .run(snapshot.networkId, snapshot.collectedAt, JSON.stringify(snapshot));
  }

  close() {
    this.db.close();
  }
}

/** Numeric value of a dotted IPv4 address, so 10.0.0.9 sorts before 10.0.0.10. */

/** Preserves imported or manually overridden metadata across rescans. */
function keepManualFields(host: DiscoveredHost, prev: DiscoveredHost): DiscoveredHost {
  const location = host.location ?? prev.location;
  const notes = host.notes ?? prev.notes;
  const base: DiscoveredHost = { ...host, ...(location ? { location } : {}), ...(notes ? { notes } : {}) };
  if (!prev.manualOverride) return base;
  return { ...base, manualOverride: true, type: prev.type, typeConfidence: 1, ...(prev.hostname ? { hostname: prev.hostname } : {}) };
}

/** Orders assets by IPv4 address, lowest first. */
export function sortByIp(assets: Asset[]): Asset[] {
  return [...assets].sort((a, b) => ipv4Number(a.ip) - ipv4Number(b.ip));
}

/** Serialises assets as CSV with a header row. */
export function assetsToCsv(assets: Asset[], networkNames: Record<string, string> = {}): string {
  const header = ['Network', 'Name', 'IP address', 'IPv6 addresses', 'MAC address', 'Vendor', 'Type', 'Operating system', 'Open ports', 'Risks', 'First seen', 'Last seen'];
  const rows = assets.map((a) => [
      networkNames[a.networkId] ?? '',
      a.hostname ?? '',
      a.ip,
      (a.ipv6 ?? []).map((x) => x.address).join(' '),
      a.mac ?? '',
      a.vendor ?? '',
      a.type,
      a.os ?? '',
      a.ports.map((p) => `${p.port}/${p.service}`).join(' '),
      a.risks.map((r) => `${r.severity}: ${r.title}`).join('; '),
      a.firstSeen,
      a.lastSeen,
  ]);
  return toCsv(header, rows);
}

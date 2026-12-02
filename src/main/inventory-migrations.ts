/** The schema of the inventory database: one step per version, run in order on a database that is behind. */
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { AssetRow } from './inventory-rows';

export type Migration = string | ((db: DatabaseSync) => void);

/** Creates the tables of the second version beside those of the first. */
function createNetworkTables(db: DatabaseSync): void {
  db.exec(`
      create table networks (
        id           text primary key,
        name         text not null,
        fingerprint  text not null unique,
        cidr         text not null,
        gateway_ip   text,
        gateway_mac  text,
        created_at   text not null,
        last_scan_at text not null
      );
      create table assets_v2 (
        id            text primary key,
        network_id    text not null references networks(id) on delete cascade,
        key           text not null,
        ip            text not null,
        mac           text,
        data          text not null,
        first_seen    text not null,
        last_seen     text not null,
        first_run_id  text not null,
        last_run_id   text not null,
        unique (network_id, key)
      );
      alter table scan_runs add column network_id text references networks(id) on delete cascade;
    `);
}

/** Gives the network of a scan's targets, creating it the first time the targets are seen. */
function networkMaker(db: DatabaseSync): (targets: string, at: string) => string {
  const insertNetwork = db.prepare(
    'insert into networks (id, name, fingerprint, cidr, created_at, last_scan_at) values (?, ?, ?, ?, ?, ?)',
  );
  const byTargets = new Map<string, string>();
  return (targets: string, at: string) => {
    let id = byTargets.get(targets);
    if (!id) {
      id = randomUUID();
      insertNetwork.run(id, targets, `legacy:${targets}`, targets, at, at);
      byTargets.set(targets, id);
    }
    return id;
  };
}

/** v2: networks. Existing scans and devices are grouped by the targets of the scan that last saw them. */
function groupIntoNetworks(db: DatabaseSync): void {
  createNetworkTables(db);
  const networkFor = networkMaker(db);
  const runs = db.prepare('select id, targets, started_at from scan_runs order by started_at').all() as {
    id: string;
    targets: string;
    started_at: string;
  }[];
  const runNetwork = new Map<string, string>();
  for (const r of runs) {
    const id = networkFor(r.targets, r.started_at);
    runNetwork.set(r.id, id);
    db.prepare('update scan_runs set network_id = ? where id = ?').run(id, r.id);
    db.prepare('update networks set last_scan_at = max(last_scan_at, ?) where id = ?').run(r.started_at, id);
  }
  const assets = db.prepare('select * from assets').all() as unknown as AssetRow[];
  for (const a of assets) {
    const networkId = runNetwork.get(a.last_run_id) ?? networkFor('Earlier scans', a.first_seen);
    db.prepare(
      `insert or ignore into assets_v2 (id, network_id, key, ip, mac, data, first_seen, last_seen, first_run_id, last_run_id)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(a.id, networkId, a.key, a.ip, a.mac, a.data, a.first_seen, a.last_seen, a.first_run_id, a.last_run_id);
  }
  db.exec(`
      drop table assets;
      alter table assets_v2 rename to assets;
      create index assets_network on assets(network_id);
      create index assets_ip on assets(ip);
      create index assets_last_seen on assets(last_seen);
      create index scan_runs_network on scan_runs(network_id);
      delete from networks where id not in (select network_id from assets);
    `);
}

/** The steps that bring a database from any earlier version to the current one, in order. */
export const MIGRATIONS: Migration[] = [
  `create table assets (
     id            text primary key,
     key           text not null unique,
     ip            text not null,
     mac           text,
     data          text not null,
     first_seen    text not null,
     last_seen     text not null,
     first_run_id  text not null,
     last_run_id   text not null
   );
   create index assets_ip on assets(ip);
   create index assets_last_seen on assets(last_seen);
   create table scan_runs (
     id           text primary key,
     targets      text not null,
     started_at   text not null,
     finished_at  text not null,
     status       text not null check (status in ('done','cancelled','failed')),
     scanned      integer not null,
     live         integer not null,
     new_assets   integer not null,
     open_ports   integer not null,
     risks        integer not null
   );`,
  groupIntoNetworks,
  // v3: networks left empty by scans that found nothing are not kept.
  'delete from networks where id not in (select network_id from assets);',
  // v4: SNMP access per network (the secret is encrypted by the caller) and the latest reading of
  // the network's managed devices.
  `create table snmp_credentials (
     network_id  text primary key references networks(id) on delete cascade,
     version     text not null,
     secret      text not null,
     updated_at  text not null
   );
   create table gear_snapshots (
     network_id    text primary key references networks(id) on delete cascade,
     collected_at  text not null,
     data          text not null
   );`,
  // v5: ranges scanned into a network besides the one that names it.
  'alter table networks add column also_scanned text;',
];

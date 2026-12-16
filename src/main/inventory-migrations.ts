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
  // v6: SNMP credentials kept in one place, chosen per network and remembered per device.
  moveToCredentials,
  // v7: one Zabbix endpoint and a system-key-store-encrypted API token.
  `create table zabbix_config (
     id              integer primary key check (id = 1),
     endpoint        text not null,
     encrypted_token text not null,
     updated_at      text not null
   );`,
];

/**
 * Creates the credential tables and turns the community each network had into a credential
 * named after its network and chosen for it, so no network has to be set up again. Two networks
 * of the same name give "Name" and "Name (2)"; a name is cut to the length a credential may have,
 * and a blank one gives "Network".
 */
/** Longest name a credential may have. */
const LABEL_LENGTH = 40;
/** A name as the store compares it: the letters A to Z in lower case, the rest as written. */
const folded = (label: string) => label.replace(/[A-Z]/g, (c) => c.toLowerCase());

function moveToCredentials(db: DatabaseSync): void {
  db.exec(`
    create table credentials (
      id              text primary key,
      label           text not null,
      version         text not null,
      secret          text not null,
      try_everywhere  integer not null default 0,
      created_at      text not null,
      updated_at      text not null
    );
    create table network_credentials (
      network_id     text not null references networks(id) on delete cascade,
      credential_id  text not null references credentials(id) on delete cascade,
      primary key (network_id, credential_id)
    );
    create table device_credentials (
      network_id     text not null references networks(id) on delete cascade,
      ip             text not null,
      credential_id  text not null references credentials(id) on delete cascade,
      primary key (network_id, ip)
    );
  `);
  const old = db
    .prepare(
      `select c.network_id, c.version, c.secret, c.updated_at, n.name from snmp_credentials c
       join networks n on n.id = c.network_id order by c.updated_at, c.rowid`,
    )
    .all() as { network_id: string; version: string; secret: string; updated_at: string; name: string }[];
  const insert = db.prepare('insert into credentials (id, label, version, secret, try_everywhere, created_at, updated_at) values (?, ?, ?, ?, 0, ?, ?)');
  const choose = db.prepare('insert into network_credentials (network_id, credential_id) values (?, ?)');
  const taken = new Set<string>();
  for (const row of old) {
    const base = row.name.trim().slice(0, LABEL_LENGTH).trimEnd() || 'Network';
    let label = base;
    for (let n = 2; taken.has(folded(label)); n++) label = `${base.slice(0, LABEL_LENGTH - ` (${n})`.length).trimEnd()} (${n})`;
    taken.add(folded(label));
    const id = randomUUID();
    insert.run(id, label, row.version, row.secret, row.updated_at, row.updated_at);
    choose.run(row.network_id, id);
  }
  db.exec('drop table snmp_credentials');
}

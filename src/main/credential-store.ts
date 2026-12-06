/**
 * The saved SNMP credentials: the store itself, which ones were chosen for each network, and
 * which one each device of a network answered to. Secrets arrive already encrypted and are kept
 * as they come; nothing here can read them.
 */
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

/** A credential as stored. `secret` is the encrypted community. */
export interface StoredCredential {
  id: string;
  label: string;
  version: string;
  secret: string;
  /** Tried on every network, including those it was not chosen for. */
  tryEverywhere: boolean;
  updatedAt: string; // ISO 8601 UTC
}

interface CredentialRow {
  id: string;
  label: string;
  version: string;
  secret: string;
  try_everywhere: number;
  updated_at: string;
}

const COLUMNS = 'c.id, c.label, c.version, c.secret, c.try_everywhere, c.updated_at';

const toCredential = (row: CredentialRow): StoredCredential => ({
  id: row.id,
  label: row.label,
  version: row.version,
  secret: row.secret,
  tryEverywhere: row.try_everywhere === 1,
  updatedAt: row.updated_at,
});

export class CredentialStore {
  constructor(private readonly db: DatabaseSync) {}

  /** Every credential, in the order they were added. */
  list(): StoredCredential[] {
    const rows = this.db.prepare(`select ${COLUMNS} from credentials c order by c.created_at, c.rowid`).all() as unknown as CredentialRow[];
    return rows.map(toCredential);
  }

  /** The label without surrounding spaces. Throws when it is empty or another credential has it, whatever its case. */
  private freeLabel(label: string, except?: string): string {
    const clean = label.trim();
    if (!clean) throw new Error('Give the credential a name.');
    const taken = this.db.prepare('select id from credentials where lower(label) = lower(?)').get(clean) as { id: string } | undefined;
    if (taken && taken.id !== except) throw new Error('A credential with this name already exists.');
    return clean;
  }

  add(entry: { label: string; version: string; secret: string; tryEverywhere: boolean }): StoredCredential {
    const label = this.freeLabel(entry.label);
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db
      .prepare('insert into credentials (id, label, version, secret, try_everywhere, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)')
      .run(id, label, entry.version, entry.secret, entry.tryEverywhere ? 1 : 0, now, now);
    return { id, label, version: entry.version, secret: entry.secret, tryEverywhere: entry.tryEverywhere, updatedAt: now };
  }

  rename(id: string, label: string): void {
    this.db.prepare('update credentials set label = ? where id = ?').run(this.freeLabel(label, id), id);
  }

  setTryEverywhere(id: string, on: boolean): void {
    this.db.prepare('update credentials set try_everywhere = ? where id = ?').run(on ? 1 : 0, id);
  }

  /** Removes a credential; networks and devices that used it forget it. */
  remove(id: string): void {
    this.db.prepare('delete from credentials where id = ?').run(id);
  }

  /** How many networks the credential was chosen for. */
  networksUsing(id: string): number {
    const row = this.db.prepare('select count(*) as n from network_credentials where credential_id = ?').get(id) as { n: number };
    return row.n;
  }

  /** The credentials chosen for a network, in the order they were added to the store. */
  chosen(networkId: string): string[] {
    const rows = this.db
      .prepare(
        `select n.credential_id from network_credentials n join credentials c on c.id = n.credential_id
         where n.network_id = ? order by c.created_at, c.rowid`,
      )
      .all(networkId) as { credential_id: string }[];
    return rows.map((r) => r.credential_id);
  }

  /** Replaces the credentials chosen for a network; ids of credentials that do not exist are left out. */
  choose(networkId: string, ids: string[]): void {
    const known = new Set(this.list().map((c) => c.id));
    const insert = this.db.prepare('insert or ignore into network_credentials (network_id, credential_id) values (?, ?)');
    this.db.exec('begin');
    try {
      this.db.prepare('delete from network_credentials where network_id = ?').run(networkId);
      for (const id of ids) if (known.has(id)) insert.run(networkId, id);
      this.db.exec('commit');
    } catch (err) {
      this.db.exec('rollback');
      throw err;
    }
  }

  /**
   * The credentials a reading of the network may use: the ones chosen for it, in the order they
   * were added, then the ones tried on every network.
   */
  candidates(networkId: string): StoredCredential[] {
    const rows = this.db
      .prepare(
        `select ${COLUMNS}, n.network_id is not null as picked from credentials c
         left join network_credentials n on n.credential_id = c.id and n.network_id = ?
         where n.network_id is not null or c.try_everywhere = 1
         order by picked desc, c.created_at, c.rowid`,
      )
      .all(networkId) as unknown as CredentialRow[];
    return rows.map(toCredential);
  }

  /** The credential each device of a network answered to at its last reading, by address. */
  remembered(networkId: string): Map<string, string> {
    const rows = this.db.prepare('select ip, credential_id from device_credentials where network_id = ? order by rowid').all(networkId) as {
      ip: string;
      credential_id: string;
    }[];
    return new Map(rows.map((r) => [r.ip, r.credential_id]));
  }

  /**
   * Records the credential each of these devices answered to, replacing what was remembered for
   * them. A credential or a network removed since the devices were asked is left out.
   */
  remember(networkId: string, answered: Map<string, string>): void {
    const upsert = this.db.prepare(
      `insert into device_credentials (network_id, ip, credential_id)
       select n.id, ?, c.id from networks n, credentials c where n.id = ? and c.id = ?
       on conflict(network_id, ip) do update set credential_id = excluded.credential_id`,
    );
    this.db.exec('begin');
    try {
      for (const [ip, credentialId] of answered) upsert.run(ip, networkId, credentialId);
      this.db.exec('commit');
    } catch (err) {
      this.db.exec('rollback');
      throw err;
    }
  }
}

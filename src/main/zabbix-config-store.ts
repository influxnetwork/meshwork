import type { DatabaseSync } from 'node:sqlite';

export interface StoredZabbixConfig {
  endpoint: string;
  encryptedToken: string;
  updatedAt: string;
}

export class ZabbixConfigStore {
  constructor(private readonly db: DatabaseSync) {}

  get(): StoredZabbixConfig | undefined {
    const row = this.db.prepare('select endpoint, encrypted_token, updated_at from zabbix_config where id = 1').get() as
      | { endpoint: string; encrypted_token: string; updated_at: string }
      | undefined;
    return row ? { endpoint: row.endpoint, encryptedToken: row.encrypted_token, updatedAt: row.updated_at } : undefined;
  }

  save(endpoint: string, encryptedToken: string): StoredZabbixConfig {
    const updatedAt = new Date().toISOString();
    this.db.prepare(
      `insert into zabbix_config (id, endpoint, encrypted_token, updated_at) values (1, ?, ?, ?)
       on conflict(id) do update set endpoint = excluded.endpoint, encrypted_token = excluded.encrypted_token, updated_at = excluded.updated_at`,
    ).run(endpoint, encryptedToken, updatedAt);
    return { endpoint, encryptedToken, updatedAt };
  }

  remove(): void {
    this.db.prepare('delete from zabbix_config where id = 1').run();
  }
}

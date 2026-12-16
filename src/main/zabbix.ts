import type { ZabbixConfigStatus, ZabbixSnapshot } from '@shared/zabbix';
import { normalizeZabbixSnapshot } from '@shared/zabbix';
import type { Vault } from './snmp-credentials';
import type { ZabbixConfigStore } from './zabbix-config-store';

interface ApiResponse<T> {
  result?: T;
  error?: { code?: number; message?: string; data?: string };
}

type Fetcher = typeof fetch;

function apiEndpoint(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Enter a valid Zabbix API address.');
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter a valid Zabbix API address.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTP(S) Zabbix URL without credentials, query parameters or fragments.');
  }
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Use HTTPS for Zabbix servers outside this computer.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/api_jsonrpc.php') ? path : `${path}/api_jsonrpc.php`;
  return url.toString();
}

function secret(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Enter a valid Zabbix API token.');
  const token = value.trim();
  if (!token) throw new Error('Enter a Zabbix API token.');
  return token;
}

export class ZabbixService {
  private requestId = 0;

  constructor(
    private readonly store: ZabbixConfigStore,
    private readonly vault: Vault,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  status(): ZabbixConfigStatus {
    const config = this.store.get();
    if (!config) return { configured: false };
    try {
      this.vault.decrypt(config.encryptedToken);
      return { endpoint: config.endpoint, configured: true, updatedAt: config.updatedAt };
    } catch {
      return { endpoint: config.endpoint, configured: true, locked: true, updatedAt: config.updatedAt };
    }
  }

  save(input: { endpoint: unknown; token?: unknown }): ZabbixConfigStatus {
    const endpoint = apiEndpoint(input.endpoint);
    const current = this.store.get();
    const token = input.token === undefined || input.token === '' ? undefined : secret(input.token);
    if (!token && !current) throw new Error('Enter a Zabbix API token.');
    let encryptedToken: string;
    if (token) {
      if (!this.vault.available()) throw new Error('The system key store is unavailable; the Zabbix API token cannot be protected.');
      encryptedToken = this.vault.encrypt(token);
    } else {
      if (!current) throw new Error('Enter a Zabbix API token.');
      try {
        this.vault.decrypt(current.encryptedToken);
      } catch {
        throw new Error('The saved Zabbix token cannot be read on this computer. Enter it again.');
      }
      encryptedToken = current.encryptedToken;
    }
    this.store.save(endpoint, encryptedToken);
    return this.status();
  }

  remove(): ZabbixConfigStatus {
    this.store.remove();
    return { configured: false };
  }

  async snapshot(): Promise<ZabbixSnapshot> {
    const config = this.store.get();
    if (!config) throw new Error('Configure the Zabbix API in Settings first.');
    let token: string;
    try {
      token = this.vault.decrypt(config.encryptedToken);
    } catch {
      throw new Error('The saved Zabbix token cannot be read on this computer. Enter it again in Settings.');
    }
    const endpoint = apiEndpoint(config.endpoint);
    const [hosts, triggers, problems] = await Promise.all([
      this.call(endpoint, token, 'host.get', {
        output: ['hostid', 'host', 'name', 'status', 'available'],
        selectInterfaces: ['ip', 'dns', 'available'],
      }),
      this.call(endpoint, token, 'trigger.get', {
        output: ['triggerid', 'description', 'priority', 'value', 'status'],
        selectHosts: ['hostid', 'host', 'name'],
        expandDescription: true,
        sortfield: 'priority',
        sortorder: 'DESC',
        limit: 500,
      }),
      this.call(endpoint, token, 'problem.get', {
        output: ['eventid', 'objectid', 'name', 'severity', 'clock', 'acknowledged'],
        selectHosts: ['hostid'],
        recent: false,
        sortfield: 'eventid',
        sortorder: 'DESC',
        limit: 500,
      }),
    ]);
    return normalizeZabbixSnapshot(hosts, triggers, problems);
  }

  private async call<T>(endpoint: string, token: string, method: string, params: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await this.fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json-rpc', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', method, params, id: ++this.requestId }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      const message = error instanceof Error && error.name === 'TimeoutError' ? 'The Zabbix request timed out.' : 'Could not reach the Zabbix API.';
      throw new Error(message, { cause: error });
    }
    if (!response.ok) throw new Error(`Zabbix returned HTTP ${response.status}.`);
    let payload: ApiResponse<T>;
    try {
      payload = (await response.json()) as ApiResponse<T>;
    } catch (error) {
      throw new Error('Zabbix returned an invalid JSON-RPC response.', { cause: error });
    }
    if (payload.error) {
      const detail = [payload.error.message, payload.error.data].filter(Boolean).join(': ');
      throw new Error(`Zabbix API error${payload.error.code === undefined ? '' : ` ${payload.error.code}`}${detail ? `: ${detail}` : '.'}`);
    }
    if (payload.result === undefined) throw new Error('Zabbix returned a response without a result.');
    return payload.result;
  }
}

export { apiEndpoint as normalizeZabbixEndpoint };

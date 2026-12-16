import { ipcMain } from 'electron';
import { CHANNEL } from '@shared/ipc/channels';
import type { ZabbixService } from '../zabbix';

function saveInput(value: unknown): { endpoint: string; token?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Zabbix settings.');
  const entry = value as Record<string, unknown>;
  if (typeof entry.endpoint !== 'string' || entry.endpoint.length > 2048) throw new Error('Invalid Zabbix API address.');
  if (entry.token !== undefined && typeof entry.token !== 'string') throw new Error('Invalid Zabbix API token.');
  return { endpoint: entry.endpoint, ...(typeof entry.token === 'string' ? { token: entry.token } : {}) };
}

export function registerZabbix(service: ZabbixService): void {
  ipcMain.handle(CHANNEL.zabbix.status, () => service.status());
  ipcMain.handle(CHANNEL.zabbix.save, (_event, input: unknown) => service.save(saveInput(input)));
  ipcMain.handle(CHANNEL.zabbix.remove, () => service.remove());
  ipcMain.handle(CHANNEL.zabbix.snapshot, () => service.snapshot());
}

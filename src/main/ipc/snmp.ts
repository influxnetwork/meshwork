/** Handlers of the SNMP reading of a network and of the saved credentials. */
import { ipcMain } from 'electron';
import type { GearSnapshot, PortTraffic } from '@shared/types';
import { CHANNEL } from '@shared/ipc/channels';
import type { Inventory } from '../inventory';
import type { CredentialService, NewCredential } from '../snmp-credentials';
import type { SnmpService } from '../snmp-service';

/** A text the renderer sent, or an error naming what was expected. */
function text(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length > 200) throw new Error(`Invalid ${what}`);
  return value;
}

/** The ids the renderer sent: a short list of texts. */
function ids(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Invalid list of credentials');
  return value.map((id) => text(id, 'credential'));
}

/** What the renderer sent to save a credential, checked field by field. */
function newCredential(value: unknown): NewCredential {
  const entry = (value ?? {}) as Partial<Record<keyof NewCredential, unknown>>;
  return {
    label: text(entry.label, 'name'),
    community: text(entry.community, 'community'),
    tryEverywhere: entry.tryEverywhere === true,
    networkId: entry.networkId === undefined ? undefined : text(entry.networkId, 'network'),
  };
}

function registerCredentials(credentials: CredentialService): void {
  ipcMain.handle(CHANNEL.credentials.list, () => credentials.list());
  ipcMain.handle(CHANNEL.credentials.add, (_e, entry: unknown) => credentials.add(newCredential(entry)));
  ipcMain.handle(CHANNEL.credentials.rename, (_e, id: unknown, label: unknown) => credentials.rename(text(id, 'credential'), text(label, 'name')));
  ipcMain.handle(CHANNEL.credentials.setTryEverywhere, (_e, id: unknown, on: unknown) => credentials.setTryEverywhere(text(id, 'credential'), on === true));
  ipcMain.handle(CHANNEL.credentials.remove, (_e, id: unknown) => credentials.remove(text(id, 'credential')));
}

export function registerSnmp(inventory: Inventory, snmp: SnmpService, credentials: CredentialService): void {
  const { readSnmp, readTraffic } = snmp;
  registerCredentials(credentials);
  ipcMain.handle(CHANNEL.snmp.settings, (_e, networkId: unknown) => credentials.settings(text(networkId, 'network')));
  ipcMain.handle(CHANNEL.snmp.choose, (_e, networkId: unknown, chosen: unknown) => credentials.choose(text(networkId, 'network'), ids(chosen)));
  ipcMain.handle(CHANNEL.snmp.snapshot, (_e, networkId: unknown) => inventory.gearSnapshot(String(networkId)));
  ipcMain.handle(CHANNEL.snmp.read, (_e, networkId: unknown): Promise<GearSnapshot> => readSnmp(String(networkId)));
  ipcMain.handle(CHANNEL.snmp.traffic, (_e, networkId: unknown): Promise<PortTraffic[]> => readTraffic(String(networkId)));
}

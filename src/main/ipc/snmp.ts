/** Handlers of the SNMP reading of a network. */
import { ipcMain, safeStorage } from 'electron';
import type { GearSnapshot, PortTraffic } from '@shared/types';
import { CHANNEL } from '@shared/ipc/channels';
import type { Inventory } from '../inventory';
import type { SnmpService } from '../snmp-service';

export function registerSnmp(inventory: Inventory, snmp: SnmpService): void {
  const { snmpSettings, readSnmp, readTraffic } = snmp;
  ipcMain.handle(CHANNEL.snmp.settings, (_e, networkId: unknown) => snmpSettings(String(networkId)));
  ipcMain.handle(CHANNEL.snmp.save, (_e, networkId: unknown, value: unknown) => {
    const id = String(networkId);
    const secret = typeof value === 'string' ? value.trim() : '';
    if (!secret || secret.length > 64 || !/^[\x21-\x7e]+$/.test(secret)) {
      throw new Error('The community must be 1 to 64 visible characters without spaces.');
    }
    if (!safeStorage.isEncryptionAvailable()) throw new Error('The system key store is not available to protect the community.');
    inventory.setSnmpSecret(id, 'v2c', safeStorage.encryptString(secret).toString('base64'));
    return snmpSettings(id);
  });
  ipcMain.handle(CHANNEL.snmp.clear, (_e, networkId: unknown) => {
    inventory.clearSnmpSecret(String(networkId));
    return snmpSettings(String(networkId));
  });
  ipcMain.handle(CHANNEL.snmp.snapshot, (_e, networkId: unknown) => inventory.gearSnapshot(String(networkId)));
  ipcMain.handle(CHANNEL.snmp.read, (_e, networkId: unknown): Promise<GearSnapshot> => readSnmp(String(networkId)));
  ipcMain.handle(CHANNEL.snmp.traffic, (_e, networkId: unknown): Promise<PortTraffic[]> => readTraffic(String(networkId)));
}

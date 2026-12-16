/**
 * IPC handlers behind window.api. Every input from the renderer is validated before use.
 */
import { safeStorage, type BrowserWindow } from 'electron';
import type { ScanEvent } from '@shared/types';
import { CHANNEL } from '@shared/ipc/channels';
import type { Inventory } from './inventory';
import { registerActions, registerVendors } from './ipc/actions';
import { registerApp, registerWifi } from './ipc/app';
import { registerDiagnose } from './ipc/diagnose';
import { registerFiles } from './ipc/files';
import { registerInventory, registerScan } from './ipc/inventory';
import { registerSnmp } from './ipc/snmp';
import { registerSwitchPort } from './ipc/switch-port';
import { ScannerHost } from './scanner-host';
import { createCredentialService, type Vault } from './snmp-credentials';
import { createSnmpService } from './snmp-service';
import { ZabbixService } from './zabbix';
import { registerZabbix } from './ipc/zabbix';

/** The system key store; what it encrypts is kept as base64 text. */
const keyStore: Vault = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (secret) => safeStorage.decryptString(Buffer.from(secret, 'base64')),
};

export function registerIpc(getWindow: () => BrowserWindow | undefined, inventory: Inventory): ScannerHost {
  const send = (event: ScanEvent) => getWindow()?.webContents.send(CHANNEL.scan.event, event);
  const scanner = new ScannerHost(inventory, send);
  const credentials = createCredentialService(inventory.credentials, keyStore);
  const snmp = createSnmpService(inventory, credentials);
  const zabbix = new ZabbixService(inventory.zabbixConfig, keyStore);

  registerApp();
  registerScan(scanner);
  registerInventory(getWindow, inventory, scanner);
  registerWifi();
  registerSnmp(inventory, snmp, credentials);
  registerFiles(getWindow);
  registerVendors(inventory);
  registerActions();
  registerDiagnose({ getWindow, inventory, readSnmp: snmp.readSnmp, snmpReady: (id) => credentials.settings(id).configured });
  registerSwitchPort(getWindow);
  registerZabbix(zabbix);

  return scanner;
}

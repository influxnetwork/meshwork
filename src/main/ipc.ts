/**
 * IPC handlers behind window.api. Every input from the renderer is validated before use.
 */
import type { BrowserWindow } from 'electron';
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
import { createSnmpService } from './snmp-service';

export function registerIpc(getWindow: () => BrowserWindow | undefined, inventory: Inventory): ScannerHost {
  const send = (event: ScanEvent) => getWindow()?.webContents.send(CHANNEL.scan.event, event);
  const scanner = new ScannerHost(inventory, send);
  const snmp = createSnmpService(inventory);

  registerApp();
  registerScan(scanner);
  registerInventory(getWindow, inventory, scanner);
  registerWifi();
  registerSnmp(inventory, snmp);
  registerFiles(getWindow);
  registerVendors(inventory);
  registerActions();
  registerDiagnose({ getWindow, inventory, readSnmp: snmp.readSnmp });
  registerSwitchPort(getWindow);

  return scanner;
}

/** Handlers of what is done to one device (SSH, its web page, remote desktop, ping) and of the vendor list. */
import { ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { CHANNEL } from '@shared/ipc/channels';
import { VendorDb } from '../../node/vendor-db';
import { pingFour } from '../diagnose';
import type { Inventory } from '../inventory';
import { setVendorAutoCheck, updateVendorDb, vendorDbPath, vendorDbStatus } from '../vendors';
import { launchDetached, systemRoot } from './launch';
import { assertIp, assertSshUser } from './validate';

export function registerVendors(inventory: Inventory): void {
  ipcMain.handle(CHANNEL.vendors.status, () => vendorDbStatus());
  ipcMain.handle(CHANNEL.vendors.setAutoCheck, (_e, every: unknown) => setVendorAutoCheck(every));
  ipcMain.handle(CHANNEL.vendors.update, async () => {
    const result = await updateVendorDb();
    if (!result.updated) return result;
    // Devices that were "Unknown" may now have a vendor.
    const db = VendorDb.fromFile(vendorDbPath());
    const named = inventory.fillVendors((mac) => db.lookup(mac));
    return named ? { ...result, message: `${result.message} ${named} devices in the inventory now show their vendor.`, inventoryChanged: true } : result;
  });
}

export function registerActions(): void {
  ipcMain.handle(CHANNEL.actions.ssh, async (_e, ip: unknown, user: unknown) => {
    const target = `${assertSshUser(user)}@${assertIp(ip)}`;
    if (process.platform !== 'win32') return shell.openExternal(`ssh://${target}`);
    // Windows has no ssh:// handler: open the built-in OpenSSH client in Windows Terminal, or in a console window.
    try {
      await launchDetached('wt.exe', ['new-tab', '--title', target, 'ssh', target]);
    } catch {
      // `target` is validated to letters, digits, dots, dashes, underscores and one @, so it is safe verbatim.
      await launchDetached(join(systemRoot(), 'System32', 'cmd.exe'), ['/c', `start "SSH" ssh ${target}`], true);
    }
  });
  ipcMain.handle(CHANNEL.actions.web, (_e, ip: unknown, secure: unknown) =>
    shell.openExternal(`${secure ? 'https' : 'http'}://${assertIp(ip)}/`),
  );
  ipcMain.handle(CHANNEL.actions.remoteDesktop, (_e, ip: unknown) =>
    process.platform === 'win32'
      ? // Windows has no rdp:// handler; the Remote Desktop client takes the host directly.
        launchDetached(join(systemRoot(), 'System32', 'mstsc.exe'), [`/v:${assertIp(ip)}`])
      : shell.openExternal(`rdp://full%20address=s:${assertIp(ip)}`),
  );
  ipcMain.handle(CHANNEL.actions.ping, (_e, ip: unknown) => pingFour(assertIp(ip)));
}

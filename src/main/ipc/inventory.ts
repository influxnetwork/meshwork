/** Handlers of scans and of the inventory they fill. */
import { dialog, ipcMain, type BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import { CHANNEL } from '@shared/ipc/channels';
import { describeTargets, localTargets } from '../../node/targets';
import { assetsToCsv, sortByIp, type Inventory } from '../inventory';
import { requestLocalNetworkAccess } from '../local-network';
import type { ScannerHost } from '../scanner-host';
import { validateSettings } from './validate';

export function registerScan(scanner: ScannerHost): void {
  ipcMain.handle(CHANNEL.scan.localTargets, () => localTargets());
  ipcMain.handle(CHANNEL.scan.parseTargets, (_e, text: unknown) => describeTargets(String(text ?? '').slice(0, 10_000)));
  ipcMain.handle(CHANNEL.scan.start, async (_e, settings: unknown) => {
    const valid = validateSettings(settings);
    await requestLocalNetworkAccess();
    return { runId: scanner.start(valid) };
  });
  ipcMain.handle(CHANNEL.scan.cancel, (_e, runId: unknown) => scanner.cancel(String(runId)));
}

export function registerInventory(getWindow: () => BrowserWindow | undefined, inventory: Inventory, scanner: ScannerHost): void {
  ipcMain.handle(CHANNEL.inventory.list, () => inventory.list());
  ipcMain.handle(CHANNEL.inventory.remove, (_e, id: unknown) => inventory.remove(String(id)));
  ipcMain.handle(CHANNEL.inventory.clear, () => {
    inventory.clear();
    scanner.inventoryCleared();
  });
  ipcMain.handle(CHANNEL.inventory.runs, () => inventory.runs());
  ipcMain.handle(CHANNEL.inventory.networks, () => inventory.networks());
  ipcMain.handle(CHANNEL.inventory.renameNetwork, (_e, id: unknown, name: unknown) => {
    const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (!clean || clean.length > 80) throw new Error('Network names must be 1 to 80 characters.');
    return inventory.renameNetwork(String(id), clean);
  });
  ipcMain.handle(CHANNEL.inventory.removeNetwork, (_e, id: unknown) => {
    inventory.removeNetwork(String(id));
    scanner.networkRemoved(String(id));
  });
  ipcMain.handle(CHANNEL.inventory.removeRun, (_e, id: unknown) => inventory.removeRun(String(id)));
  ipcMain.handle(CHANNEL.inventory.exportCsv, async (_e, ids: unknown) => {
    // Ids arrive in the order shown on screen; a full export with no ids is ordered by IP.
    const selected = Array.isArray(ids) && ids.length ? inventory.get(ids.map(String)) : sortByIp(inventory.list());
    const win = getWindow();
    const options = {
      title: 'Export devices',
      defaultPath: `devices-${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    };
    const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    const names = Object.fromEntries(inventory.networks().map((n) => [n.id, n.name]));
    writeFileSync(filePath, '﻿' + assetsToCsv(selected, names));
    return filePath;
  });
}

/** Handlers of scans and of the inventory they fill. */
import { dialog, ipcMain, type BrowserWindow } from 'electron';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { CHANNEL } from '@shared/ipc/channels';
import { DEVICE_TYPES, type DeviceType } from '@shared/types';
import { parseDevicesFile } from '@shared/import-devices';
import type { AssetPatch } from '@shared/ipc/bridge';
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

async function importFromDialog(getWindow: () => BrowserWindow | undefined, inventory: Inventory, networkId: unknown) {
  const win = getWindow();
  const options = {
    title: 'Import devices (CSV or JSON)',
    properties: ['openFile' as const],
    filters: [
      { name: 'CSV & JSON', extensions: ['csv', 'json'] },
      { name: 'CSV', extensions: ['csv'] },
      { name: 'JSON', extensions: ['json'] },
    ],
  };
  const { canceled, filePaths } = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  if (canceled || !filePaths[0]) return null;
  const filePath = filePaths[0];
  if (statSync(filePath).size > 20_000_000) throw new Error('The import file is too large (max 20 MB).');
  const parsed = parseDevicesFile(readFileSync(filePath, 'utf8'), filePath);
  const result = inventory.importDevices(parsed.entries, typeof networkId === 'string' && networkId ? networkId : undefined);
  return { filePath, format: parsed.format, total: parsed.entries.length + parsed.errors, ...result, errors: parsed.errors };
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
  ipcMain.handle(CHANNEL.inventory.importFile, (_e, networkId: unknown) => importFromDialog(getWindow, inventory, networkId));
  ipcMain.handle(CHANNEL.inventory.updateAsset, (_e, id: unknown, rawPatch: unknown) => {
    const p = rawPatch && typeof rawPatch === 'object' ? (rawPatch as Record<string, unknown>) : {};
    const type = typeof p.type === 'string' && (DEVICE_TYPES as readonly string[]).includes(p.type) ? (p.type as DeviceType) : undefined;
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
    const patch: AssetPatch = { type, hostname: str(p.hostname, 120), location: str(p.location, 120), notes: str(p.notes, 1000) };
    return inventory.updateAsset(String(id), patch);
  });
}

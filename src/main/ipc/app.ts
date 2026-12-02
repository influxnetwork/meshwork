/** Handlers of the app itself: what it is, its licences, its updates, the clipboard and the local network permission. */
import { app, clipboard, ipcMain, shell } from 'electron';
import type { AppInfo } from '@shared/types';
import { CHANNEL } from '@shared/ipc/channels';
import { appVersion } from '../app-info';
import { openAcknowledgements, openLicense } from '../licences';
import { requestLocalNetworkAccess } from '../local-network';
import { checkNow, dismissUpdateNotice, dismissWhatsNew, downloadUpdate, installUpdate, setUpdateMode, setUsageCount, updateStatus } from '../updates';
import { wifiAuthorize, wifiOpenLocationSettings, wifiScan } from '../wifi';

export function registerApp(): void {
  ipcMain.handle(CHANNEL.app.info, async (): Promise<AppInfo> => {
    // Without GPU compositing (remote desktop sessions, many virtual machines) every effect is drawn by the
    // CPU. The status is read once the GPU process has reported, and only an explicit "disabled" or
    // "unavailable" counts, so a normal computer never loses its effects by mistake.
    await app.getGPUInfo('basic').catch(() => undefined);
    const compositing = String((app.getGPUFeatureStatus() as unknown as Record<string, string>).gpu_compositing ?? '');
    return { platform: process.platform, version: appVersion(), lowGraphics: /^(disabled|unavailable)/.test(compositing) };
  });
  ipcMain.handle(CHANNEL.app.openAcknowledgements, () => openAcknowledgements());
  ipcMain.handle(CHANNEL.app.openLicense, () => openLicense());

  ipcMain.handle(CHANNEL.updates.status, () => updateStatus());
  ipcMain.handle(CHANNEL.updates.check, () => checkNow());
  ipcMain.handle(CHANNEL.updates.download, () => downloadUpdate());
  ipcMain.handle(CHANNEL.updates.install, () => installUpdate());
  ipcMain.handle(CHANNEL.updates.setMode, (_e, mode: unknown) => setUpdateMode(mode));
  ipcMain.handle(CHANNEL.updates.setUsageCount, (_e, on: unknown) => setUsageCount(on));
  ipcMain.handle(CHANNEL.updates.dismissNotice, () => dismissUpdateNotice());
  ipcMain.handle(CHANNEL.updates.dismissWhatsNew, () => dismissWhatsNew());
  ipcMain.handle(CHANNEL.app.openLocalNetworkSettings, async () => {
    if (process.platform !== 'darwin') return;
    // Registers the app with macOS first so it is listed on the settings page.
    await requestLocalNetworkAccess();
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork');
  });

  ipcMain.handle(CHANNEL.app.copyText, (_e, text: unknown) => {
    if (typeof text !== 'string' || text.length > 10_000) throw new Error('Nothing to copy');
    void clipboard.writeText(text);
  });
}

/** Handlers of the Wi-Fi survey. */
export function registerWifi(): void {
  ipcMain.handle(CHANNEL.wifi.scan, () => wifiScan());
  ipcMain.handle(CHANNEL.wifi.authorize, () => wifiAuthorize());
  ipcMain.handle(CHANNEL.wifi.openLocationSettings, () => wifiOpenLocationSettings());
}

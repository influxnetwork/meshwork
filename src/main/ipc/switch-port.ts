/** Handlers of the switch port finder: whether this build can listen, and the start and the end of a listening session. */
import { app, ipcMain, type BrowserWindow } from 'electron';
import { CHANNEL } from '@shared/ipc/channels';
import { clearLeftovers, SwitchPortListener, switchPortStatus } from '../switch-port';

export function registerSwitchPort(getWindow: () => BrowserWindow | undefined): void {
  clearLeftovers(app.getPath('temp'));
  const switchPort = new SwitchPortListener(
    () => app.getPath('temp'),
    app.getName(),
    (event) => getWindow()?.webContents.send(CHANNEL.diagnose.switchPortEvent, event),
  );
  // Windows takes seconds to list its adapters the first time: asked now, the answer is there when the page wants it.
  if (process.platform === 'win32') void switchPortStatus();
  ipcMain.handle(CHANNEL.diagnose.switchPortStatus, async () => ({ ...(await switchPortStatus()), listening: switchPort.active }));
  ipcMain.handle(CHANNEL.diagnose.switchPortStart, () => switchPort.start());
  ipcMain.handle(CHANNEL.diagnose.switchPortStop, () => switchPort.stop());
  // The capture runs with administrator rights: it must not stay behind when the app closes.
  app.on('before-quit', () => switchPort.stop());
}

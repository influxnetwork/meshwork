/** The licence texts shipped with the app, opened in the system's text viewer. */
import { app, shell } from 'electron';
import { join } from 'node:path';

/** Opens the bundled list of third-party licences in the system's text viewer. */
export async function openAcknowledgements(): Promise<void> {
  const file = app.isPackaged
    ? join(process.resourcesPath, 'licenses', 'THIRD_PARTY_LICENSES.txt')
    : join(import.meta.dirname, '..', '..', 'resources', 'licenses', 'THIRD_PARTY_LICENSES.txt');
  const error = await shell.openPath(file);
  if (error) throw new Error(`Could not open the licences: ${error}`);
}

/** Opens the licence terms of Meshwork itself in the system's text viewer. */
export async function openLicense(): Promise<void> {
  const file = app.isPackaged
    ? join(process.resourcesPath, 'licenses', 'LICENSE.txt')
    : join(import.meta.dirname, '..', '..', 'resources', 'licenses', 'LICENSE.txt');
  const error = await shell.openPath(file);
  if (error) throw new Error(`Could not open the licence: ${error}`);
}

/**
 * What the app knows about itself, for the modules of the main process that report it.
 */
import { app } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let version: string | undefined;

/** The app's version. Unpackaged runs start from the build folder, where Electron reports its own version. */
export function appVersion(): string {
  if (version) return version;
  version = app.getVersion();
  if (!app.isPackaged) {
    try {
      const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { version?: string };
      if (pkg.version) version = pkg.version;
    } catch {
      // keep Electron's value
    }
  }
  return version;
}

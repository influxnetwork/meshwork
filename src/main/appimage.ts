/**
 * Launcher integration for the Linux AppImage. An AppImage is not installed, so the desktop has no
 * `meshwork.desktop` to match the window against and shows a generic icon in the dock and launcher.
 * On first run from an AppImage the user is asked once; on yes, an entry and the icons are written
 * under ~/.local/share, pointing at the AppImage. The entry follows the file if it is moved.
 */
import { app, dialog, type BrowserWindow } from 'electron';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ENTRY = 'meshwork.desktop';

type Choice = 'yes' | 'no';

/** Quotes a path for the Exec key of a desktop entry. */
export function execQuote(path: string): string {
  return `"${path.replace(/(["`$\\])/g, '\\$1').replace(/%/g, '%%')}"`;
}

export function desktopEntry(appImage: string): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Meshwork',
    'Comment=Network toolkit for on-site work: discover, inventory, map and diagnose networks.',
    `Exec=${execQuote(appImage)} %U`,
    'Icon=meshwork',
    'Terminal=false',
    'Categories=Network;',
    'StartupWMClass=meshwork',
    '',
  ].join('\n');
}

function choiceFile(): string {
  return join(app.getPath('userData'), 'appimage-integration.json');
}

function readChoice(): Choice | undefined {
  try {
    const v = (JSON.parse(readFileSync(choiceFile(), 'utf8')) as { choice?: unknown }).choice;
    return v === 'yes' || v === 'no' ? v : undefined;
  } catch {
    return undefined;
  }
}

function install(appImage: string): void {
  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  mkdirSync(join(data, 'applications'), { recursive: true });
  writeFileSync(join(data, 'applications', ENTRY), desktopEntry(appImage));
  // The icons inside the AppImage are mounted at APPDIR while it runs; copy them out.
  const from = join(process.env.APPDIR ?? '', 'usr', 'share', 'icons', 'hicolor');
  if (!existsSync(from)) return;
  for (const size of readdirSync(from)) {
    const icon = join(from, size, 'apps', 'meshwork.png');
    if (!existsSync(icon)) continue;
    const to = join(data, 'icons', 'hicolor', size, 'apps');
    mkdirSync(to, { recursive: true });
    copyFileSync(icon, join(to, 'meshwork.png'));
  }
}

/** Offers launcher integration once, and keeps an accepted entry pointing at the current AppImage. */
export async function integrateAppImage(parent: () => BrowserWindow | undefined): Promise<void> {
  const appImage = process.platform === 'linux' ? process.env.APPIMAGE : undefined;
  if (!appImage) return;
  try {
    const choice = readChoice();
    if (choice === 'no') return;
    const entry = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'applications', ENTRY);
    if (choice === 'yes') {
      // Rewrite only when the file moved, or the entry was removed.
      if (!existsSync(entry) || readFileSync(entry, 'utf8') !== desktopEntry(appImage)) install(appImage);
      return;
    }
    const options = {
      type: 'question' as const,
      buttons: ['Add to launcher', 'Not now', 'Never'],
      defaultId: 0,
      cancelId: 1,
      message: 'Add Meshwork to your application launcher?',
      detail: 'This gives Meshwork its icon in the dock and the application list. It adds a launcher entry and icons under ~/.local/share that point at this AppImage.',
    };
    const win = parent();
    const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    if (response === 1) return;
    if (response === 0) install(appImage);
    writeFileSync(choiceFile(), JSON.stringify({ choice: response === 0 ? 'yes' : 'no' }));
  } catch {
    // The launcher entry is a convenience; the app works without it.
  }
}

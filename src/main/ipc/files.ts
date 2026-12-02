/** Handlers that write a file the user chose: the map as an image, the site report, the list of connections. */
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHANNEL } from '@shared/ipc/channels';
import { printPdf } from '../report';
import { decodeImage } from './validate';

export function registerFiles(getWindow: () => BrowserWindow | undefined): void {
  ipcMain.handle(CHANNEL.map.saveImage, async (_e, dataUrl: unknown, suggestedName: unknown) => {
    const image = decodeImage(dataUrl);
    if (!image) throw new Error('The map image could not be read.');
    const name = typeof suggestedName === 'string' && /^[\w.-]{1,120}$/.test(suggestedName) ? suggestedName : `network-map.${image.ext}`;
    const win = getWindow();
    const options = {
      title: 'Export map',
      defaultPath: name.endsWith(`.${image.ext}`) ? name : `${name}.${image.ext}`,
      filters: [{ name: image.ext.toUpperCase(), extensions: [image.ext] }],
    };
    const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    writeFileSync(filePath, image.data);
    return filePath;
  });

  ipcMain.handle(CHANNEL.report.pdf, async (_e, html: unknown, suggestedName: unknown, mode: unknown) => {
    if (typeof html !== 'string' || !html.startsWith('<!doctype html>') || html.length > 120_000_000) throw new Error('The report could not be made.');
    const base = typeof suggestedName === 'string' && /^[\w.-]{1,120}$/.test(suggestedName) ? suggestedName.replace(/\.pdf$/i, '') : 'site-visit-report';
    const pdf = await printPdf(html);
    if (mode === 'preview') {
      // A preview opens in the system's PDF viewer from a temporary file.
      const path = join(app.getPath('temp'), `${base}-preview-${Date.now()}.pdf`);
      writeFileSync(path, pdf);
      const err = await shell.openPath(path);
      if (err) throw new Error(err);
      return path;
    }
    const win = getWindow();
    const options = { title: 'Save report', defaultPath: `${base}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] };
    const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    writeFileSync(filePath, pdf);
    return filePath;
  });
  ipcMain.handle(CHANNEL.report.show, (_e, path: unknown) => {
    if (typeof path === 'string' && path.toLowerCase().endsWith('.pdf')) shell.showItemInFolder(path);
  });
  ipcMain.handle(CHANNEL.map.saveCsv, async (_e, csv: unknown, suggestedName: unknown) => {
    if (typeof csv !== 'string' || csv.length > 20_000_000) throw new Error('The list could not be exported.');
    const base = typeof suggestedName === 'string' && /^[\w.-]{1,120}$/.test(suggestedName) ? suggestedName : 'connections';
    const win = getWindow();
    const options = {
      title: 'Export connections',
      defaultPath: base.endsWith('.csv') ? base : `${base}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    };
    const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return null;
    // A byte-order mark lets spreadsheets open the file as UTF-8.
    writeFileSync(filePath, '\ufeff' + csv);
    return filePath;
  });
}

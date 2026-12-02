/** The map as an image, for a file and for the site report. */
import { useReactFlow } from '@xyflow/react';
import type { Network } from '@shared/types';
import { useStore } from '../store';
import type { MapCapture } from '../ReportDialog';
import { renderMap } from './export-image';
import type { ViewPrefs } from './prefs';
import { fileSafe } from './view-model';

/** `exportImage` saves the map to a file; `captureMap` draws it for the report. */
export function useMapExport(network: Network | undefined, prefs: ViewPrefs, updatePrefs: (patch: Partial<ViewPrefs>) => void) {
  const toast = useStore((s) => s.toast);
  const { getNodes } = useReactFlow();

  const exportImage = async (format: 'png' | 'svg') => {
    if (!network) return;
    try {
      const image = await renderMap(getNodes, format, true);
      if (!image) return;
      const safe = fileSafe(network.name);
      const view = prefs.clients ? 'topology' : 'infrastructure';
      const path = await window.api.map.saveImage(image.data, `${safe}-${view}-${new Date().toISOString().slice(0, 10)}.${format}`);
      if (path) toast('success', `Saved the map to ${path}`);
    } catch (err) {
      toast('error', `Could not export the map: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  /**
   * The map for the report: drawn in the requested view and the light theme (paper is white), then
   * the screen is put back as it was.
   */
  const captureMap = async (view: 'topology' | 'infrastructure'): Promise<MapCapture | undefined> => {
    const clients = view === 'topology';
    const before = prefs.clients;
    const root = document.documentElement;
    const theme = root.dataset.theme;
    const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    try {
      if (clients !== before) {
        updatePrefs({ clients });
        // The new view is laid out over a few frames.
        for (let i = 0; i < 4; i++) await frame();
        await new Promise((r) => setTimeout(r, 300));
      }
      root.dataset.theme = 'light';
      await frame();
      await frame();
      const image = await renderMap(getNodes, 'png', false);
      return image ? { dataUrl: image.data, width: image.width, height: image.height } : undefined;
    } finally {
      if (theme) root.dataset.theme = theme;
      else delete root.dataset.theme;
      if (clients !== before) updatePrefs({ clients: before });
    }
  };

  return { exportImage, captureMap };
}

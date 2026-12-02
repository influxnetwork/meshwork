/** What the WiFi page remembers on this computer, as state: the charts panel, the notes and the options. */
import { useState } from 'react';
import { readOptions, type WifiOptions } from '../wifi-model';
import { DOCK_KEY, DOCK_MAX, DOCK_MIN, NOTES_KEY, OPTIONS_KEY, readDock, readNotes, type DockState, type DockTab } from './stored';

/** The charts panel: open or folded, its tab and its height, which a drag of its top edge or the arrow keys change. */
export function useDock() {
  const [dock, setDockState] = useState<DockState>(() => readDock(localStorage.getItem(DOCK_KEY)));
  const setDock = (patch: Partial<DockState>) =>
    setDockState((d) => {
      const next = { ...d, ...patch };
      localStorage.setItem(DOCK_KEY, JSON.stringify(next));
      return next;
    });
  const showDock = (tab: DockTab) => setDock({ tab, open: true });
  const resizeDock = (h: number) => setDock({ height: Math.round(Math.max(DOCK_MIN, Math.min(DOCK_MAX, h))) });
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = dock.height;
    const move = (ev: PointerEvent) => resizeDock(h0 + (y0 - ev.clientY));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing-rows');
    };
    document.body.classList.add('resizing-rows');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return { dock, setDock, showDock, resizeDock, startResize };
}

/** What `useDock` gives. */
export type Dock = ReturnType<typeof useDock>;

/** The notes on access points, by BSSID. An empty text removes the note. */
export function useNotes() {
  const [notes, setNotes] = useState<Record<string, string>>(readNotes);
  const updateNote = (bssid: string, text: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (text) next[bssid] = text;
      else delete next[bssid];
      localStorage.setItem(NOTES_KEY, JSON.stringify(next));
      return next;
    });
  };
  return { notes, updateNote };
}

/** The options of the page. */
export function useWifiOptions() {
  const [options, setOptions] = useState<WifiOptions>(() => readOptions(localStorage.getItem(OPTIONS_KEY)));
  const updateOptions = (o: WifiOptions) => {
    setOptions(o);
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(o));
  };
  return { options, updateOptions };
}

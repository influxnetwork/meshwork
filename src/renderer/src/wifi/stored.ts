/** What the WiFi page keeps on this computer: its options, the charts panel and the notes on access points. */
export const OPTIONS_KEY = 'wifi-options';
export const DOCK_KEY = 'wifi-dock';
export const DOCK_MIN = 160;
export const DOCK_MAX = 560;

export type DockTab = 'graph' | 'signal' | 'advisor';
export const DOCK_TABS: { id: DockTab; label: string }[] = [
  { id: 'graph', label: 'Channel graph' },
  { id: 'signal', label: 'Signal' },
  { id: 'advisor', label: 'Channel advisor' },
];

/** Bottom charts panel: open or collapsed, active tab and height in pixels. */
export interface DockState {
  open: boolean;
  tab: DockTab;
  height: number;
}

export function readDock(raw: string | null): DockState {
  const d: DockState = { open: true, tab: 'graph', height: 250 };
  try {
    const v = raw ? (JSON.parse(raw) as Partial<DockState>) : {};
    if (typeof v.open === 'boolean') d.open = v.open;
    if (v.tab === 'graph' || v.tab === 'signal' || v.tab === 'advisor') d.tab = v.tab;
    if (typeof v.height === 'number' && Number.isFinite(v.height)) d.height = Math.max(DOCK_MIN, Math.min(DOCK_MAX, v.height));
  } catch {
    // Unreadable stored state falls back to the defaults.
  }
  return d;
}

export const NOTES_KEY = 'wifi-notes';

/** Notes the user attached to access points, keyed by BSSID. */
export function readNotes(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(NOTES_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

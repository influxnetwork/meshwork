import { create } from 'zustand';
import { DEFAULT_SETTINGS, type ScanSettings } from '@shared/types';
import { inventoryActions, networkActions, scanActions } from './store-actions';
import { applyEvent } from './store-events';
import type { State, Theme } from './store-types';

export type { Theme, Toast, View } from './store-types';
export { cleanError } from './clean-error';

const SETTINGS_KEY = 'scan-settings';
const THEME_KEY = 'theme';

function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function initialSettings(): ScanSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<ScanSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let toastSeq = 0;

export const useStore = create<State>((set, get) => ({
  view: 'discover',
  theme: initialTheme(),
  settings: initialSettings(),
  assets: {},
  runs: [],
  networks: [],
  networkFilter: 'all',
  scan: { running: false, seen: [] },
  toasts: [],

  // Leaving the map drops a request to show a device that could not be shown, so it does not fire on a later visit.
  setView: (view) => set(view === 'map' ? { view } : { view, mapFocus: undefined }),

  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, theme);
    set({ theme });
  },

  setSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    set({ settings });
  },

  select: (selectedId) => set({ selectedId }),

  openNetwork: (id) => set({ view: 'inventory', networkFilter: id ?? 'all' }),

  showOnMap: (networkId, nodeId) => set({ view: 'map', mapFocus: { networkId, nodeId } }),

  clearMapFocus: () => set({ mapFocus: undefined }),

  setNetworkFilter: (networkFilter) => set({ networkFilter }),

  ...networkActions(set, get),

  ...inventoryActions(set, get),

  ...scanActions(set, get),

  toast: (kind, text) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    if (kind !== 'error') setTimeout(() => get().dismissToast(id), 5000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  refreshVendors: async () => set({ vendors: await window.api.vendors.status() }),

  refreshZabbix: async () => {
    const snapshot = await window.api.zabbix.snapshot();
    set({ zabbixSnapshot: snapshot });
    return snapshot;
  },

  handleEvent: (event) => applyEvent(event, set, get),
}));

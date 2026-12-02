/** What the map remembers between sessions: the keys it is stored under and the values a first run starts with. */

export const NETWORK_KEY = 'map-network';
export const VIEW_KEY = 'map-view';
export const layoutKey = (networkId: string) => `map-layout:${networkId}`;

export interface ViewPrefs {
  clients: boolean;
  ip: boolean;
  vendor: boolean;
  /** Animate links with live port traffic. */
  live: boolean;
  collapsed: string[];
}

export const DEFAULT_PREFS: ViewPrefs = { clients: true, ip: true, vendor: false, live: true, collapsed: [] };

export const SIDE_KEY = 'map-side';

export const SECTIONS_KEY = 'map-sections';
export const DEFAULT_SECTIONS: Record<string, boolean> = { network: true, snmp: true, view: true, arrange: true, legend: false };

export function readJson<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

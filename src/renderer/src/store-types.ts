/** What the store of the interface holds and what can be done to it. */
import type { Asset, AppInfo, Network, ScanEvent, ScanProgress, ScanSettings, ScanSummary, VendorDbStatus } from '@shared/types';
import type { ZabbixSnapshot } from '@shared/zabbix';

export type View = 'map' | 'discover' | 'inventory' | 'diagnose' | 'wifi' | 'zabbix';
export type Theme = 'dark' | 'light';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface ScanState {
  runId?: string;
  running: boolean;
  progress?: ScanProgress;
  /** Asset ids seen in the current or last run, newest first. */
  seen: string[];
  /** Inventory network the current or last run is saved to. */
  networkId?: string;
  summary?: ScanSummary;
  error?: string;
}

export interface State {
  info?: AppInfo;
  view: View;
  theme: Theme;
  settings: ScanSettings;
  assets: Record<string, Asset>;
  runs: ScanSummary[];
  networks: Network[];
  /** Network shown in Network Inventory, or every network. */
  networkFilter: 'all' | string;
  vendors?: VendorDbStatus;
  zabbixSnapshot?: ZabbixSnapshot;
  scan: ScanState;
  selectedId?: string;
  toasts: Toast[];
  /** Device the map should show when it opens: a network and the node to zoom to. */
  mapFocus?: { networkId: string; nodeId: string };

  setView(view: View): void;
  toggleTheme(): void;
  setSettings(patch: Partial<ScanSettings>): void;
  select(id?: string): void;
  /** Shows one network (or all) in Network Inventory and switches to it. */
  openNetwork(id: 'all' | string | undefined): void;
  /** Switches to the map and zooms to one node of one network. */
  showOnMap(networkId: string, nodeId: string): void;
  clearMapFocus(): void;
  setNetworkFilter(id: 'all' | string): void;
  renameNetwork(id: string, name: string): Promise<void>;
  removeNetwork(id: string): Promise<void>;
  removeRun(id: string): Promise<void>;
  load(): Promise<void>;
  startScan(): Promise<void>;
  /** Scans `targets` with the current settings and adds what is found to an existing network. */
  scanInto(networkId: string, targets: string): Promise<void>;
  cancelScan(): Promise<void>;
  removeAsset(id: string): Promise<void>;
  toast(kind: Toast['kind'], text: string): void;
  dismissToast(id: number): void;
  handleEvent(event: ScanEvent): void;
  refreshVendors(): Promise<void>;
  refreshZabbix(): Promise<ZabbixSnapshot>;
}

/** How a part of the store changes it and reads it. */
export type SetState = (patch: Partial<State> | ((state: State) => Partial<State>)) => void;
export type GetState = () => State;

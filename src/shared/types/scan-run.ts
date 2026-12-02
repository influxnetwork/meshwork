/** A scan while it runs: its progress, its summary and the events it sends. */
import type { DiscoveredHost } from './scan';
import type { NetworkIdentity, Network, Asset } from './inventory';

export type ScanPhase = 'liveness' | 'names' | 'ports' | 'identify' | 'analysis' | 'done';

export interface ScanProgress {
  runId: string;
  phase: ScanPhase;
  done: number;
  total: number;
  live: number;
}

export interface ScanSummary {
  runId: string;
  /** Network the scan was saved to; absent on summaries from the scanner process itself. */
  networkId?: string;
  targets: string;
  startedAt: string;
  finishedAt: string;
  status: 'done' | 'cancelled' | 'failed';
  scanned: number;
  live: number;
  newAssets: number;
  openPorts: number;
  risks: number;
  /** True when devices answered but the OS returned an empty ARP table (MAC addresses withheld by the OS). */
  macHidden?: boolean;
  /** True when a local scan reached no device but this computer (the OS blocked local network traffic). */
  lanBlocked?: boolean;
  /** True when the scan was stopped because its network was deleted while it ran; nothing of it was saved. */
  discarded?: boolean;
}

export type ScanEvent =
  | { type: 'progress'; progress: ScanProgress }
  | { type: 'host'; runId: string; host: DiscoveredHost }
  /** Scanner → main: which network is being scanned. Sent before any host of the run. */
  | { type: 'network-identity'; runId: string; identity: NetworkIdentity }
  /** Main → UI: the inventory network a run is saved to. */
  | { type: 'network'; runId: string; network: Network }
  /** Main → UI: a network was dropped because its scan found no devices. */
  | { type: 'network-removed'; networkId: string }
  | { type: 'asset'; asset: Asset }
  | { type: 'done'; summary: ScanSummary }
  | { type: 'error'; runId: string; message: string };

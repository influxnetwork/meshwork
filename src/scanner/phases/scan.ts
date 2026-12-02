/** A scan in progress: what its phases share, how it tells its progress and how it ends. */
import { setMaxListeners } from 'node:events';
import type { DiscoveredHost, ScanEvent, ScanPhase, ScanSettings, Timing } from '@shared/types';
import type { VendorDb } from '../../node/vendor-db';
import { allPorts, parsePortList, serviceName, TOP_PORTS } from '../../node/ports';
import { Semaphore, type Neighbor6 } from '../../node/probes';
import { countAddresses, MAX_TARGETS, parseTargets, type Ipv4Range } from '../../node/targets';

export interface TimingProfile {
  /** Hosts processed at the same time. */
  hosts: number;
  /** Sockets and child processes open at the same time (kept under default file limits). */
  sockets: number;
  connectMs: number;
  pingMs: number;
  nameMs: number;
  /** How long the identify phase listens for answers to its network-wide queries. */
  listenMs: number;
}

export const TIMING: Record<Timing, TimingProfile> = {
  cautious: { hosts: 16, sockets: 48, connectMs: 1500, pingMs: 1000, nameMs: 1500, listenMs: 3000 },
  balanced: { hosts: 48, sockets: 128, connectMs: 900, pingMs: 800, nameMs: 1200, listenMs: 2500 },
  aggressive: { hosts: 96, sockets: 200, connectMs: 600, pingMs: 600, nameMs: 1000, listenMs: 2000 },
};

export interface EngineOptions {
  runId: string;
  settings: ScanSettings;
  vendors: VendorDb;
  signal: AbortSignal;
  emit(event: ScanEvent): void;
  /** Reads the OS neighbour (ARP) table; defaults to reading it in this process. */
  readArp?: () => Promise<Map<string, string>>;
  /** Reads the OS IPv6 neighbour table; defaults to reading it in this process. */
  readNeighbors6?: () => Promise<Neighbor6[]>;
}

/** Runs `worker` over `items` with at most `limit` in flight; stops early when aborted. */
export async function forEachLimited<T>(items: T[], limit: number, signal: AbortSignal, worker: (item: T) => Promise<void>) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!signal.aborted && next < items.length) {
      const item = items[next++] as T;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

export function newHost(ip: string): DiscoveredHost {
  return { ip, names: [], aliveVia: [], ports: [], type: 'unknown', typeConfidence: 0, evidence: [], risks: [] };
}

export function addPort(host: DiscoveredHost, port: number) {
  // The port scan finds ports in ascending order: appending keeps the list sorted without a search.
  const last = host.ports.at(-1);
  if (!last || last.port < port) {
    host.ports.push({ port, service: serviceName(port) });
    return;
  }
  if (!host.ports.some((p) => p.port === port)) {
    host.ports.push({ port, service: serviceName(port) });
    host.ports.sort((a, b) => a.port - b.port);
  }
}

export function portsFor(settings: ScanSettings): number[] {
  switch (settings.portProfile) {
    case 'none':
      return [];
    case 'all':
      return allPorts();
    case 'custom':
      return parsePortList(settings.customPorts);
    case 'top':
    default:
      return TOP_PORTS;
  }
}

/** What a scan holds while it runs. Its phases read and write it. */
export interface Scan extends EngineOptions {
  timing: TimingProfile;
  /** Bounds the sockets and child processes open at the same time. */
  sockets: Semaphore;
  ranges: Ipv4Range[];
  /** How many addresses the targets cover. */
  total: number;
  /** The ports the port scan checks. */
  ports: number[];
  startedAt: string;
  /** The hosts found so far, by address. */
  hosts: Map<string, DiscoveredHost>;
  /** The phase the scan is in, and how far that phase is. */
  phase: ScanPhase;
  done: number;
  phaseTotal: number;
  /** The system gave no MAC addresses, although devices answered on this computer's subnet. */
  macHidden: boolean;
  /** Nothing on this computer's subnet could be reached: the system keeps the app off the local network. */
  lanBlocked: boolean;
  /** Tells the progress, at most every 150 ms unless forced. */
  progress(force?: boolean): void;
  /** Sends a host as it is now. */
  publish(host: DiscoveredHost): void;
}

/** Reads the targets and the ports of a scan and makes what its phases share. Throws when the targets cover nothing or too much. */
export function startScan(opts: EngineOptions): Scan {
  const { runId, settings, signal, emit } = opts;
  // Every connection in flight listens for Stop; there can be as many as the profile's sockets.
  setMaxListeners(0, signal);
  const startedAt = new Date().toISOString();
  const timing = TIMING[settings.timing];
  const sockets = new Semaphore(timing.sockets);

  const { ranges, errors } = parseTargets(settings.targets);
  const total = countAddresses(ranges);
  if (!total) throw new Error(errors[0] ?? 'Add at least one IP address, range or CIDR block.');
  if (total > MAX_TARGETS) throw new Error(`That is ${total.toLocaleString()} addresses; the limit is ${MAX_TARGETS.toLocaleString()}.`);
  const ports = portsFor(settings);

  let lastProgress = 0;
  const scan: Scan = {
    ...opts,
    timing,
    sockets,
    ranges,
    total,
    ports,
    startedAt,
    hosts: new Map<string, DiscoveredHost>(),
    phase: 'liveness',
    done: 0,
    phaseTotal: total,
    macHidden: false,
    lanBlocked: false,
    progress: (force = false) => {
      const now = Date.now();
      if (!force && now - lastProgress < 150) return;
      lastProgress = now;
      emit({ type: 'progress', progress: { runId, phase: scan.phase, done: scan.done, total: scan.phaseTotal, live: scan.hosts.size } });
    },
    publish: (host) => emit({ type: 'host', runId, host: structuredClone(host) }),
  };
  return scan;
}

/** Starts a phase: nothing of it done yet, out of `total`. */
export function startPhase(scan: Scan, phase: ScanPhase, total: number): void {
  scan.phase = phase;
  scan.done = 0;
  scan.phaseTotal = total;
  scan.progress(true);
}

/** Ends the scan: tells the last progress and the summary of what was found. */
export function finish(scan: Scan, status: 'done' | 'cancelled'): void {
  scan.phase = 'done';
  scan.progress(true);
  const all = [...scan.hosts.values()];
  const { emit } = scan;
  emit({
    type: 'done',
    summary: {
      runId: scan.runId,
      targets: scan.settings.targets,
      startedAt: scan.startedAt,
      finishedAt: new Date().toISOString(),
      status,
      scanned: scan.total,
      live: all.length,
      newAssets: 0,
      openPorts: all.reduce((n, h) => n + h.ports.length, 0),
      risks: all.reduce((n, h) => n + h.risks.length, 0),
      macHidden: scan.macHidden,
      lanBlocked: scan.lanBlocked,
    },
  });
}

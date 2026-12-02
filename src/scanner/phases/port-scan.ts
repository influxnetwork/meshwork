/** Phase 3 of a scan: TCP port scan on live hosts. A fixed set of workers takes checks one at a time. */
import type { DiscoveredHost } from '@shared/types';
import { tcpProbe } from '../../node/probes';
import { addPort, startPhase, type Scan } from './scan';

/** Port lists longer than this wait per host only as long as the host takes to answer. */
export const ADAPTIVE_MIN_PORTS = 1024;
/** How often hosts that gained open ports are sent during the port scan. */
const PUBLISH_EVERY_MS = 250;
/** Shortest wait for a port when it is adapted to the host. */
export const MIN_PORT_WAIT_MS = 300;

/**
 * How long to wait for a port on one host. Starts at ten times the host's ping time (never under
 * MIN_PORT_WAIT_MS nor over the timing profile's limit) and grows to four times the slowest
 * answer seen, so a host that answers slowly gets more time. Without a ping time it waits the
 * full limit until the host has answered once.
 */
export class PortWait {
  private slowest = 0;
  constructor(
    private readonly max: number,
    private readonly rttMs?: number,
  ) {}

  get ms(): number {
    if (this.rttMs === undefined && this.slowest === 0) return this.max;
    const want = Math.max(MIN_PORT_WAIT_MS, (this.rttMs ?? 0) * 10, this.slowest * 4);
    return Math.min(this.max, Math.ceil(want));
  }

  answered(ms: number) {
    this.slowest = Math.max(this.slowest, ms);
  }
}

/**
 * Every (host, port) check of the port scan, port by port across all hosts, so that one host
 * behind a firewall shares the connections with the others instead of holding them all. Ports a
 * host already showed open are skipped. Yields lazily: nothing is queued up front.
 */
export function* portChecks(hosts: DiscoveredHost[], ports: number[]): Generator<[DiscoveredHost, number]> {
  const known = hosts.map((h) => new Set(h.ports.map((p) => p.port)));
  for (const p of ports) {
    for (let i = 0; i < hosts.length; i++) if (!known[i]?.has(p)) yield [hosts[i] as DiscoveredHost, p];
  }
}

/** Number of checks portChecks yields. */
export function countPortChecks(hosts: DiscoveredHost[], ports: number[]): number {
  const wanted = new Set(ports);
  return hosts.reduce((n, h) => n + ports.length - h.ports.filter((p) => wanted.has(p.port)).length, 0);
}

/** What the workers of one port scan share. */
interface PortRun {
  scan: Scan;
  /** True when each host is waited for only as long as it takes to answer. */
  adaptive: boolean;
  waits: Map<DiscoveredHost, PortWait>;
  /** Hosts with new open ports, sent at most every PUBLISH_EVERY_MS, not once per port. */
  changed: Set<DiscoveredHost>;
  /**
   * A port that stayed silent while its host's wait was shorter than it later became is
   * checked again with the longer wait, so a host slower than its ping time loses no ports.
   */
  recheck: [DiscoveredHost, number][];
}

/** Checks whether one host answers on one port. */
async function checkPort(run: PortRun, host: DiscoveredHost, port: number, retry: boolean): Promise<void> {
  const { scan, adaptive, changed, recheck } = run;
  const { signal, timing } = scan;
  const wait = run.waits.get(host) as PortWait;
  const used = adaptive ? wait.ms : timing.connectMs;
  const started = performance.now();
  const result = await tcpProbe(host.ip, port, used, signal);
  if (result === 'open' || result === 'closed') wait.answered(performance.now() - started);
  if (result === 'open') {
    addPort(host, port);
    changed.add(host);
  } else if (result === 'silent' && adaptive && !retry && !signal.aborted && wait.ms > used) {
    recheck.push([host, port]);
    scan.phaseTotal++;
  }
  scan.done++;
  scan.progress();
}

/** A worker: takes checks from `next` until there are none or the scan is stopped. */
const worker = (run: PortRun, next: () => [DiscoveredHost, number] | undefined, retry: boolean) => async () => {
  for (let item = next(); item && !run.scan.signal.aborted; item = next()) await checkPort(run, item[0], item[1], retry);
};

/** Scans the ports of the live hosts. Returns false when there was nothing to check. */
export async function scanPorts(scan: Scan, live: DiscoveredHost[]): Promise<boolean> {
  const { ports, timing } = scan;
  if (!ports.length || !live.length) return false;
  const total = countPortChecks(live, ports);
  if (!total) return false;
  startPhase(scan, 'ports', total);
  const adaptive = ports.length > ADAPTIVE_MIN_PORTS;
  const run: PortRun = { scan, adaptive, waits: new Map(live.map((h) => [h, new PortWait(timing.connectMs, adaptive ? h.rttMs : undefined)])), changed: new Set(), recheck: [] };
  const checks = portChecks(live, ports);
  const flush = () => {
    for (const host of run.changed) scan.publish(host);
    run.changed.clear();
  };
  const flusher = setInterval(flush, PUBLISH_EVERY_MS);
  const fromChecks = () => {
    const n = checks.next();
    return n.done ? undefined : n.value;
  };
  try {
    await Promise.all(Array.from({ length: Math.min(timing.sockets, total) }, worker(run, fromChecks, false)));
    let r = 0;
    await Promise.all(Array.from({ length: Math.min(timing.sockets, run.recheck.length) }, worker(run, () => run.recheck[r++], true)));
  } finally {
    clearInterval(flusher);
  }
  flush();
  scan.progress(true);
  return true;
}

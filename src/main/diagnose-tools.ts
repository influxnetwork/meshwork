/**
 * The tools of the Diagnose page run from the main process: the live ping, the port test, the DNS
 * lookup, the path MTU and traceroute. Commands run without a shell, with validated input.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { Resolver, getServers, lookup } from 'node:dns/promises';
import {
  isTraceTarget,
  parseMacTraceLine,
  parseTraceDestination,
  parseWindowsTraceLine,
  compareAnswers,
  explainMtu,
  type DnsLookup,
  type DnsRecordType,
  type MtuResult,
  type PortCheck,
  type TraceEvent,
  type TraceHop,
} from '@shared/diagnose';
import { parsePingOutput, ping, Semaphore, tcpProbe } from '../node/probes';
import { parsePortList, serviceName } from '../node/ports';
import { sandboxNetHelper } from '../node/sandbox-net';

// ---------------------------------------------------------------- live ping and port test

/** One echo request to an address or host name, for the live ping chart. */
export async function pingOnce(target: string): Promise<{ alive: boolean; rttMs?: number }> {
  const r = await ping(target, 1000);
  return { alive: r.alive, rttMs: r.rttMs };
}

/** Most ports one test may check, so a typo like "1-65535" does not run for minutes. */
export const MAX_TEST_PORTS = 1024;

/** Connects to every listed port on one host; open means a service accepted the connection. */
export async function checkPorts(host: string, ports: string): Promise<PortCheck> {
  const list = parsePortList(ports);
  if (!list.length) throw new Error('Enter at least one port.');
  if (list.length > MAX_TEST_PORTS) throw new Error(`Test up to ${MAX_TEST_PORTS} ports at a time.`);
  let ip = host;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    try {
      ip = (await lookup(host, { family: 4 })).address;
    } catch {
      throw new Error(`Could not resolve ${host}.`);
    }
  }
  const gate = new Semaphore(64);
  const started = Date.now();
  const results = await Promise.all(
    list.map(async (port) => {
      const release = await gate.acquire();
      try {
        const t = Date.now();
        const state = await tcpProbe(ip, port, 1500);
        return { port, state, service: serviceName(port), ms: state === 'open' ? Date.now() - t : undefined };
      } finally {
        release();
      }
    }),
  );
  return { host, ip, results, ms: Date.now() - started };
}

// ---------------------------------------------------------------- DNS lookup and path MTU

/** Public server each lookup is compared against. */
const PUBLIC_DNS = '1.1.1.1';

/** Looks a name up (or an address, in reverse) on this computer's DNS servers and on a public one. */
export async function dnsLookup(name: string, type: DnsRecordType): Promise<DnsLookup> {
  const reverse = /^\d+\.\d+\.\d+\.\d+$/.test(name);
  const kind: DnsRecordType = reverse ? 'PTR' : type === 'PTR' ? 'A' : type;
  const own = getServers()
    .filter((x) => !x.startsWith('fe80'))
    .sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')))
    .slice(0, 2);
  const servers: { server: string; source: 'Network' | 'Public' }[] = [...own.map((server) => ({ server, source: 'Network' as const })), { server: PUBLIC_DNS, source: 'Public' as const }];
  const answers = await Promise.all(
    servers.map(async ({ server, source }) => {
      const r = new Resolver({ timeout: 3000, tries: 1 });
      r.setServers([server]);
      const t = Date.now();
      try {
        const records: string[] = reverse
          ? await r.reverse(name)
          : kind === 'A'
            ? await r.resolve4(name)
            : kind === 'AAAA'
              ? await r.resolve6(name)
              : kind === 'CNAME'
                ? await r.resolveCname(name)
                : kind === 'MX'
                  ? (await r.resolveMx(name)).sort((a, b) => a.priority - b.priority).map((m) => `${m.priority} ${m.exchange}`)
                  : (await r.resolveTxt(name)).map((parts) => parts.join(''));
        return { server, source, ms: Date.now() - t, records };
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        const error = code === 'ENOTFOUND' || code === 'ENODATA' ? 'No such record' : code === 'ETIMEOUT' || code === 'ECONNREFUSED' ? 'No answer from server' : (code ?? 'Lookup failed');
        return { server, source, ms: Date.now() - t, records: [], error };
      }
    }),
  );
  return { name, type: kind, answers, agreement: compareAnswers(answers) };
}

/** One echo of `payload` bytes that routers may not fragment; true when it arrived whole. */
function pingUnfragmented(target: string, payload: number): Promise<boolean> {
  return new Promise((resolve) => {
    const win = process.platform === 'win32';
    const args = win ? ['-n', '1', '-f', '-l', String(payload), '-w', '1000', target] : ['-c', '1', '-D', '-s', String(payload), '-W', '1000', target];
    let out = '';
    const child = spawn(win ? 'ping' : '/sbin/ping', args, { shell: false, windowsHide: true });
    const timer = setTimeout(() => child.kill(), 3000);
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.on('error', () => resolve(false));
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(parsePingOutput(out, code).alive);
    });
  });
}

/** IPv4 and ICMP headers added to an echo payload. */
const HEADERS = 28;

/** Finds the largest unfragmented packet to a target by halving the range between 576 and 1500 bytes. */
export async function pathMtu(target: string): Promise<MtuResult> {
  let probes = 1;
  if (!(await pingUnfragmented(target, 56)))
    return { target, probes, status: 'fail', explanation: `${target} does not answer ping, so the path size cannot be measured. Try the gateway or a public address.` };
  let lo = 576 - HEADERS;
  let hi = 1500 - HEADERS;
  probes++;
  if (await pingUnfragmented(target, hi)) return { target, mtu: 1500, probes, ...explainMtu(1500) };
  probes++;
  if (!(await pingUnfragmented(target, lo))) return { target, mtu: undefined, probes, status: 'fail', explanation: 'Even small packets are refused when fragmenting is not allowed. A device on the path drops them.' };
  // lo passes and hi fails: narrow down to the largest size that passes.
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    probes++;
    if (await pingUnfragmented(target, mid)) lo = mid;
    else hi = mid;
  }
  const mtu = lo + HEADERS;
  return { target, mtu, probes, ...explainMtu(mtu) };
}

// ---------------------------------------------------------------- traceroute

/** Silent hops in a row after which a trace stops: the rest of the path does not answer. */
const SILENT_LIMIT = 5;
const traces = new Map<string, ChildProcess>();

/** Starts a trace; events arrive through `emit` until a 'done' or 'error' event. */
export function startTrace(id: string, target: string, emit: (e: TraceEvent) => void): void {
  if (!isTraceTarget(target)) throw new Error('Enter an IPv4 address or a host name.');
  const win = process.platform === 'win32';
  const helper = sandboxNetHelper();
  const [cmd, args] = win
    ? ['tracert', ['-d', '-w', '1000', '-h', '30', target]]
    : helper
      ? [helper, ['trace', target, '30', '3', '1']]
      : ['/usr/sbin/traceroute', ['-n', '-I', '-q', '3', '-w', '1', '-m', '30', target]];
  const child = spawn(cmd as string, args as string[], { shell: false, windowsHide: true });
  traces.set(id, child);
  let destination = /^\d+\.\d+\.\d+\.\d+$/.test(target) ? target : undefined;
  let last: TraceHop | undefined;
  let silent = 0;
  let stoppedEarly = false;
  let buffer = '';
  let errText = '';
  emit({ id, kind: 'start', target, destination });

  const onLine = (line: string) => {
    if (!destination && !/^\s*\d+\s/.test(line)) destination = parseTraceDestination(line);
    const hop = win ? parseWindowsTraceLine(line) : parseMacTraceLine(line, last);
    if (!hop) return;
    // A hop can arrive in several lines (extra responders); each event replaces the hop with that number.
    last = hop;
    emit({ id, kind: 'hop', hop });
    silent = hop.times.length && hop.times.every((t) => t === null) ? silent + 1 : 0;
    if (silent >= SILENT_LIMIT) {
      stoppedEarly = true;
      child.kill();
    }
  };
  const read = (d: Buffer) => {
    buffer += d.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    lines.forEach(onLine);
  };
  child.stdout.on('data', read);
  child.stderr.on('data', (d: Buffer) => {
    const text = d.toString();
    errText += text;
    text.split(/\r?\n/).forEach((l) => {
      if (!destination) destination = parseTraceDestination(l);
    });
  });
  child.on('error', () => {
    traces.delete(id);
    emit({ id, kind: 'error', message: `Could not start ${win ? 'tracert' : 'traceroute'}.` });
  });
  child.on('close', (code) => {
    if (buffer) onLine(buffer);
    traces.delete(id);
    if (!last && code !== 0 && !stoppedEarly) {
      const reason = /unknown host|cannot resolve|unable to resolve|could not find host/i.test(errText) ? `Could not resolve ${target}.` : `The trace to ${target} failed.`;
      emit({ id, kind: 'error', message: reason });
      return;
    }
    emit({ id, kind: 'done', reached: !!destination && (last?.ip === destination || !!last?.others.includes(destination)), destination, stoppedEarly });
  });
}

export function cancelTrace(id: string): void {
  traces.get(id)?.kill();
}

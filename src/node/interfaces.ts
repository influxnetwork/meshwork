/** This computer's network interfaces, the subnets they are on and its default gateways. */
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { intToIp, ipToInt } from './targets';

/** Extracts default gateways from `route print -4 0.0.0.0` (Windows) or `route -n get default` (macOS). */
export function parseDefaultGateways(out: string, platform: NodeJS.Platform): string[] {
  if (platform === 'win32') {
    const gateways = [...out.matchAll(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s/gm)].map((m) => m[1] as string);
    return [...new Set(gateways)];
  }
  const m = /gateway:\s*(\d+\.\d+\.\d+\.\d+)/.exec(out);
  return m?.[1] ? [m[1]] : [];
}

export function defaultGateways(): Promise<string[]> {
  return new Promise((resolve) => {
    let out = '';
    const [cmd, args] =
      process.platform === 'win32' ? ['route', ['print', '-4', '0.0.0.0']] : ['/sbin/route', ['-n', 'get', 'default']];
    const child = spawn(cmd as string, args as string[], { shell: false, windowsHide: true });
    const timer = setTimeout(() => child.kill(), 2000);
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.on('error', () => resolve([]));
    child.on('close', () => {
      clearTimeout(timer);
      resolve(parseDefaultGateways(out, process.platform));
    });
  });
}

/** An IPv4 interface of this machine: its address and the subnet it sits on. */
export interface LocalInterface {
  address: string;
  /** Subnet in CIDR notation, e.g. "10.0.0.0/24". */
  cidr: string;
  /** OS interface name, e.g. "en0" or "Ethernet". */
  name?: string;
  /** IPv6 zone index of the interface (Windows addresses link-local multicast by number). */
  scopeId?: number;
  /** This machine's own IPv6 addresses on the interface. */
  ipv6?: string[];
}

/** Subnet of an address with a prefix length, in CIDR notation. */
export function subnetOf(address: string, prefix: number): string {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return `${intToIp((ipToInt(address) & mask) >>> 0)}/${prefix}`;
}

export function inSubnet(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split('/');
  return subnetOf(ip, Number(bits)) === `${base}/${bits}`;
}

export function localInterfaces(): LocalInterface[] {
  const out: LocalInterface[] = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    const v6 = (addrs ?? []).filter((a) => a.family === 'IPv6' && !a.internal);
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const prefix = Number(a.cidr?.split('/')[1] ?? 24);
      out.push({
        address: a.address,
        cidr: subnetOf(a.address, prefix),
        name,
        scopeId: v6.find((x) => x.scopeid)?.scopeid,
        ipv6: v6.map((x) => x.address.split('%')[0] as string),
      });
    }
  }
  return out;
}

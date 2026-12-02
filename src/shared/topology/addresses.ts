/** Addresses as the map orders and tells them apart: IPv4 sort keys, networks, private ranges, MAC addresses. */
import type { Asset } from '../types';

/** Numeric sort key for IPv4 addresses; other strings sort after them. */
export function ipKey(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return Number.MAX_SAFE_INTEGER;
  return (parts[0] as number) * 256 ** 3 + (parts[1] as number) * 65536 + (parts[2] as number) * 256 + (parts[3] as number);
}

export const byIp = (a: Asset, b: Asset) => ipKey(a.ip) - ipKey(b.ip);

/** Network address of `ip` with a prefix length, as CIDR text. */
export function cidrOf(ip: string, prefix: number): string {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const n = (ipKey(ip) & mask) >>> 0;
  return `${[n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')}/${prefix}`;
}

/** Addresses that are not routed on the internet: private, shared (CGNAT), loopback, link-local. */
export function isPrivateIp(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}

export const lower = (mac?: string) => mac?.toLowerCase();

export const looksLikeMac = (s?: string) => !!s && /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(s);

export function isPrivateMac(mac: string): boolean {
  return (parseInt(mac.slice(0, 2), 16) & 0x02) !== 0;
}

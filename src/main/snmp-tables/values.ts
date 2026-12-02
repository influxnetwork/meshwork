/** Reading single values and table columns out of SNMP walks. Values may be numbers, bigints, strings or byte buffers, as SNMP libraries return them. */
import type { Duplex } from '@shared/types';

export interface Varbind {
  oid: string;
  value: unknown;
}

/** Index parts after a table column OID, or undefined when the OID is outside it. */
export function suffix(oid: string, base: string): number[] | undefined {
  const o = oid.replace(/^\./, '');
  if (!o.startsWith(`${base}.`)) return undefined;
  return o.slice(base.length + 1).split('.').map(Number);
}

export function num(v: unknown): number | undefined {
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (Buffer.isBuffer(v)) {
    // Counter64 values arrive as big-endian bytes.
    if (!v.length) return undefined;
    let n = 0n;
    for (const b of v) n = (n << 8n) | BigInt(b);
    return Number(n);
  }
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return undefined;
}

export function text(v: unknown): string | undefined {
  if (typeof v === 'string') return v.trim() || undefined;
  if (Buffer.isBuffer(v)) {
    const s = v.toString('utf8').replace(/\0+$/, '').trim();
    // Binary identifiers (MAC addresses) are not text.
    return s && !/[\u0000-\u0008\u000e-\u001f�]/.test(s) ? s : undefined;
  }
  return undefined;
}

/** A port's own unicast address; all-zero, broadcast and multicast values say nothing about the port. */
export function portMac(v: unknown): string | undefined {
  const mac = macOf(v);
  if (!mac || mac === '00:00:00:00:00:00') return undefined;
  return parseInt(mac.slice(0, 2), 16) & 1 ? undefined : mac;
}

/** Duplex from dot3StatsDuplexStatus or cdpCacheDuplex (both: 2 half, 3 full). */
export function duplexOf(v: unknown): Duplex | undefined {
  const n = num(v);
  return n === 2 ? 'half' : n === 3 ? 'full' : undefined;
}

export function macOf(v: unknown): string | undefined {
  if (Buffer.isBuffer(v) && v.length === 6) return [...v].map((b) => b.toString(16).padStart(2, '0')).join(':');
  // Some agents give the address written out ("AA:00:00:00:00:02") in the bytes of the value.
  if (Buffer.isBuffer(v) && v.length >= 12 && v.length <= 17) {
    const written = v.toString('latin1');
    return /^[0-9a-f]{2}([:.-]?[0-9a-f]{2}){5}$/i.test(written) ? macOf(written) : undefined;
  }
  if (typeof v === 'string') {
    const hex = v.replace(/[^0-9a-f]/gi, '');
    if (hex.length === 12) return hex.toLowerCase().match(/../g)?.join(':');
  }
  return undefined;
}

/** MAC address written in an OID index as six decimal octets. */
export function macFromIndex(parts: number[]): string | undefined {
  if (parts.length !== 6 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return undefined;
  return parts.map((p) => p.toString(16).padStart(2, '0')).join(':');
}

/** Values of one table column keyed by the joined index. */
export function column(walk: Varbind[], base: string): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const vb of walk) {
    const idx = suffix(vb.oid, base);
    if (idx) out.set(idx.join('.'), vb.value);
  }
  return out;
}

export function scalar(walk: Varbind[], oid: string): unknown {
  return walk.find((vb) => vb.oid.replace(/^\./, '') === oid)?.value;
}

/** Bridge port numbers set in an 802.1Q port list (a bitmap; the first octet's high bit is port 1). */
export function portList(v: unknown): number[] {
  const bytes = Buffer.isBuffer(v) ? [...v] : typeof v === 'string' ? (v.match(/[0-9a-f]{2}/gi) ?? []).map((h) => parseInt(h, 16)) : [];
  const ports: number[] = [];
  bytes.forEach((byte, i) => {
    for (let bit = 0; bit < 8; bit++) if (byte & (0x80 >> bit)) ports.push(i * 8 + bit + 1);
  });
  return ports;
}

/** Prefix length of a netmask given as dotted text or four bytes; 32 when unknown. */
export function prefixOf(mask: unknown): number {
  const parts = Buffer.isBuffer(mask) && mask.length === 4 ? [...mask] : typeof mask === 'string' ? mask.split('.').map(Number) : [];
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return 32;
  return parts.reduce((bits, p) => bits + p.toString(2).replace(/0/g, '').length, 0);
}

/** IPv4 addresses as numbers and as members of networks. */

/**
 * An IPv4 address as a number, to order addresses by. A part that is not a number counts as 0,
 * so any text gives a number; text that is no address has no meaningful place in the order.
 */
export const ipv4Number = (ip: string): number => ip.split('.').reduce((n, part) => n * 256 + (Number(part) || 0), 0);

/** True when an IPv4 address is inside a CIDR range ("10.0.0.0/24"). */
export function inCidr(address: string | undefined, cidr: string): boolean {
  const m = /^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/.exec(cidr);
  if (!address || !m) return false;
  const n = (ip: string) => ip.split('.').reduce((acc, o) => (acc << 8) + (Number(o) & 255), 0) >>> 0;
  const bits = Number(m[2]);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (n(address) & mask) === (n(m[1] as string) & mask);
}

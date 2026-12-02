/** What a managed device knows at the IP layer: the addresses it talks to, its own addresses and its default route. */
import { OID } from './oids';
import { column, macOf, num, prefixOf, scalar, suffix } from './values';
import type { GearWalks } from './walks';

/** ARP table: ifIndex.a.b.c.d → MAC. It holds at least the device's own gateway. */
export function readArp(w: GearWalks): { ip: string; mac: string }[] {
  const arp: { ip: string; mac: string }[] = [];
  for (const vb of w.ipNetToMedia) {
    const idx = suffix(vb.oid, OID.ipNetToMedia);
    const mac = macOf(vb.value);
    if (idx && idx.length === 5 && mac && mac !== '00:00:00:00:00:00') arp.push({ ip: idx.slice(1).join('.'), mac });
  }
  // The newer table: ifIndex.addressType.length.address; only IPv4 entries (type 1, length 4).
  for (const vb of arp.length ? [] : (w.ipNetToPhysical ?? [])) {
    const idx = suffix(vb.oid, OID.ipNetToPhysical);
    const mac = macOf(vb.value);
    if (idx && idx.length === 7 && idx[1] === 1 && idx[2] === 4 && mac && mac !== '00:00:00:00:00:00') arp.push({ ip: idx.slice(3).join('.'), mac });
  }
  return arp;
}

/** Own addresses: index is the address itself; the mask gives the network on that interface. */
export function readAddresses(w: GearWalks): { ip: string; prefix: number; ifIndex: number }[] {
  const masks = column(w.ipAdEntNetMask, OID.ipAdEntNetMask);
  const addresses: { ip: string; prefix: number; ifIndex: number }[] = [];
  for (const [ip, v] of column(w.ipAdEntIfIndex, OID.ipAdEntIfIndex)) {
    const ifIndex = num(v);
    if (ifIndex === undefined || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) continue;
    addresses.push({ ip, prefix: prefixOf(masks.get(ip)), ifIndex });
  }
  return addresses;
}

/** The next hop of the classic route table, which answers by OID, as text. */
function classicNextHop(w: GearWalks): string | undefined {
  const classicHop = scalar(w.system, OID.ipRouteNextHopDefault);
  return typeof classicHop === 'string' ? classicHop : Buffer.isBuffer(classicHop) && classicHop.length === 4 ? [...classicHop].join('.') : undefined;
}

/** Default route: the classic table answers by OID; the CIDR tables carry the next hop in the index. */
export function readDefaultRoute(w: GearWalks): { nextHop?: string; ifIndex?: number } | undefined {
  const classicHopText = classicNextHop(w);
  if (classicHopText && classicHopText !== '0.0.0.0') return { nextHop: classicHopText, ifIndex: num(scalar(w.system, OID.ipRouteIfIndexDefault)) };
  for (const vb of w.defaultRoutes) {
    const cidr = suffix(vb.oid, OID.ipCidrRouteIfIndexDefault);
    const inet = suffix(vb.oid, OID.inetCidrRouteIfIndexDefault);
    // ipCidrRouteTable index after dest+mask: tos.nextHop(4); inetCidrRouteTable: policy….type.len.nextHop(4).
    const hop = (cidr ?? inet)?.slice(-4);
    if (hop && hop.length === 4 && hop.every((p) => p >= 0 && p <= 255) && hop.join('.') !== '0.0.0.0') {
      return { nextHop: hop.join('.'), ifIndex: num(vb.value) };
    }
  }
  return undefined;
}

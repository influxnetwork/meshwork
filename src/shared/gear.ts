/**
 * Readings of managed devices taken over SNMP. A router or layer 3 switch answers on each of its
 * addresses, so a scan of several of its networks reads it once per address.
 */
import { sharedAddressProtocol } from './shared-address';
import type { GearDevice, GearNeighbor } from './types';

const placeholder = (ip: string) => ip === '0.0.0.0' || ip.startsWith('127.');

/**
 * True when two readings can be the same device: their bridge addresses agree when both have one,
 * otherwise their names agree when both have one.
 */
function sameDevice(a: GearDevice, b: GearDevice): boolean {
  if (a.mac && b.mac) return a.mac === b.mac;
  if (a.sysName && b.sysName) return a.sysName === b.sysName;
  return true;
}

/** The addresses a reading lists as the device's own, in a fixed order. */
const listed = (d: GearDevice): string[] => (d.addresses ?? []).map((a) => a.ip).filter((ip) => !placeholder(ip)).sort();

/** True for a device that routes and holds an address in more than one network. */
export const routesBetweenNetworks = (d: GearDevice): boolean => !!d.forwarding && listed(d).length > 1;

/** The readings kept so far: in order, by each address they hold, and by the whole list of addresses of each. */
interface Kept {
  out: GearDevice[];
  owner: Map<string, GearDevice>;
  bySet: Map<string, GearDevice>;
}

/** The reading already kept that shows the same device as `d`: the holder of its address, else the one that lists the same addresses (`key`). */
function earlierReading(kept: Kept, d: GearDevice, key: string | undefined): GearDevice | undefined {
  const holder = kept.owner.get(d.ip);
  const twin = key !== undefined ? kept.bySet.get(key) : undefined;
  return holder && sameDevice(holder, d) ? holder : twin && sameDevice(twin, d) ? twin : undefined;
}

/** Gives a reading that was kept another address, wherever it is held. */
function readdress(kept: Kept, same: GearDevice, ip: string): void {
  const moved = { ...same, ip };
  kept.out[kept.out.indexOf(same)] = moved;
  for (const [held, o] of kept.owner) if (o === same) kept.owner.set(held, moved);
  for (const [k, o] of kept.bySet) if (o === same) kept.bySet.set(k, moved);
}

/**
 * One reading per device: a reading taken on an address that an earlier reading lists as one of
 * its own is the same device, and is left out, unless the two readings show different devices (a
 * leftover address on one device can be another device's own). So is a reading that lists exactly
 * the addresses an earlier one lists: a router also answers on the network and broadcast addresses
 * of its links, which are not in its list. The first reading of a device is the one kept; when it
 * was taken on an address the device does not list and a later one on an address it does, the
 * reading kept is given that address. Order is kept.
 */
export function uniqueGear(devices: GearDevice[]): GearDevice[] {
  const kept: Kept = { out: [], owner: new Map(), bySet: new Map() };
  const { out, owner, bySet } = kept;
  for (const d of devices) {
    const own = listed(d);
    const key = own.join(',');
    const same = earlierReading(kept, d, own.length ? key : undefined);
    if (same) {
      if (!listed(same).includes(same.ip) && own.includes(d.ip)) readdress(kept, same, d.ip);
      continue;
    }
    out.push(d);
    owner.set(d.ip, d);
    for (const ip of own) if (!owner.has(ip)) owner.set(ip, d);
    if (own.length && !bySet.has(key)) bySet.set(key, d);
  }
  return out;
}

/** True for the address of one interface: not zeros, not that of a group, not one that routers share. */
const usable = (mac?: string): mac is string => !!mac && mac !== '00:00:00:00:00:00' && (parseInt(mac.slice(0, 2), 16) & 1) === 0 && !sharedAddressProtocol(mac);

/** What a read device says of itself: the address of the interface each of its own addresses is on, else its bridge address for the address it was read at. */
function ownMacs(d: GearDevice): [string, string][] {
  const own: [string, string][] = [];
  for (const a of d.addresses ?? []) {
    const mac = d.interfaces.find((i) => i.ifIndex === a.ifIndex)?.mac;
    if (!placeholder(a.ip) && usable(mac)) own.push([a.ip, mac]);
  }
  if (usable(d.mac) && !own.some(([ip]) => ip === d.ip)) own.push([d.ip, d.mac]);
  return own;
}

/**
 * The address a neighbour announced for itself: that of its chassis, else that of its port when
 * it names itself by a network address, as a telephone does. A neighbour that names itself by
 * other text may have many ports: the address of the one that spoke is not that of its management.
 */
const announcedMac = (n: GearNeighbor): string | undefined => n.chassisMac ?? (!n.chassisId || n.chassisId === n.mgmtIp ? n.portMac : undefined);

/**
 * The MAC address behind each address a reading knows. What a device holds for an address it
 * talks to (its ARP table) comes first, the first device that knows one telling it; then what the
 * device at that address says of itself, unless two devices say an address is theirs (routers
 * that share one); then what a neighbour announced with its management address over LLDP or CDP.
 * An address that answers with one that routers share is given none: it is no device of its own.
 * A scan of a remote network sees none of them.
 */
export function addressMacs(devices: GearDevice[]): Map<string, string> {
  const macs = new Map<string, string>();
  const shared = new Set(devices.flatMap((d) => d.arp.filter((e) => sharedAddressProtocol(e.mac)).map((e) => e.ip)));
  const add = (ip: string | undefined, mac: string | undefined) => {
    if (ip && !placeholder(ip) && usable(mac) && !macs.has(ip) && !shared.has(ip)) macs.set(ip, mac);
  };
  for (const d of devices) for (const e of d.arp) add(e.ip, e.mac);
  const own = devices.map(ownMacs);
  const holders = new Map<string, number>();
  for (const list of own) for (const [ip] of list) holders.set(ip, (holders.get(ip) ?? 0) + 1);
  for (const list of own) for (const [ip, mac] of list) if (holders.get(ip) === 1) add(ip, mac);
  for (const d of devices) for (const n of d.neighbors) add(n.mgmtIp, announcedMac(n));
  return macs;
}

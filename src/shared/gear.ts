/**
 * Readings of managed devices taken over SNMP. A router or layer 3 switch answers on each of its
 * addresses, so a scan of several of its networks reads it once per address.
 */
import type { GearDevice } from './types';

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

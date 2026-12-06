/** Map builder: what the managed switches learned on the ports that do not lead to other gear, and what each such port holds. */
import { isVirtualMac } from '../../model';
import { byLastBytes, relaysOnPort, type Relay } from '../../relayed-address';
import type { GearDevice, GearFdbEntry } from '../../types';
import { ipKey } from '../addresses';
import type { Builder, Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Heard } from './neighbours';
import type { Ways } from './ways-out';

export type PortsKnown = GearIndex & Pick<Ways, 'uplink'> & Pick<Heard, 'behind'>;

/** One address as one managed device learned it. */
export interface Learned {
  d: GearDevice;
  f: GearFdbEntry;
}

/** What the readings say of the ports, worked out once before any end device is placed. Ports are named "ip|ifIndex". */
export interface Ports {
  /** How many addresses each port learned. */
  macsOnPort: ReadonlyMap<string, number>;
  /** Addresses that belong to network gear already on the map: they are not end devices. */
  gearMacs: ReadonlySet<string>;
  /** Port → the extenders on it that rewrite the addresses of the devices behind them. */
  relayAt: ReadonlyMap<string, Relay[]>;
  /** Rewritten addresses that stand for an inventory device: they are not drawn as addresses apart. */
  standsFor: ReadonlySet<string>;
  /** MAC address → the vendor a switch gave for it. */
  fdbVendor: ReadonlyMap<string, string | undefined>;
  /** Port → the MAC address of the virtualization host on it. */
  hostOfPort: ReadonlyMap<string, string>;
  /** MAC address → every port it was learned on that does not lead to other gear, the one it is plugged into first. */
  learnedOn: ReadonlyMap<string, Learned[]>;
}

/** What each port holds, from the readings, the cables found and the nodes drawn so far. */
export function portFacts(known: PortsKnown, draft: Draft): Ports {
  const { devices } = known;
  const transit = transitPorts(known, draft.gearPorts);
  const macsOnPort = new Map<string, number>();
  for (const d of devices) for (const f of d.fdb) macsOnPort.set(`${d.ip}|${f.ifIndex}`, (macsOnPort.get(`${d.ip}|${f.ifIndex}`) ?? 0) + 1);
  const gearMacs = gearMacAddresses(known, draft.b);
  const { relayAt, standsFor } = relaysByPort(known, transit);
  const fdbVendor = new Map<string, string | undefined>();
  for (const d of devices) for (const f of d.fdb) if (!fdbVendor.get(f.mac)) fdbVendor.set(f.mac, f.vendor);
  const hostOfPort = hostsByPort(known, { transit, gearMacs, relayAt, fdbVendor });
  const learnedOn = learnedByMac(devices, transit, relayAt);
  orderLearned(learnedOn, macsOnPort, relayAt);
  return { macsOnPort, gearMacs, relayAt, standsFor, fdbVendor, hostOfPort, learnedOn };
}

/** The extender on a port that a learned address belongs to. */
export function relayOn(relayAt: ReadonlyMap<string, Relay[]>, key: string, mac: string): Relay | undefined {
  return relayAt.get(key)?.find((r) => r.members.includes(mac));
}

/**
 * The ports leading to the gateway or to other managed devices, whose own tables place what is
 * past them. A port to gear that gave no table is not one: what it learned is behind that gear.
 */
function transitPorts(known: PortsKnown, gearPorts: ReadonlySet<string>): Set<string> {
  const transit = new Set<string>(gearPorts);
  for (const [key, node] of known.behind) if (known.gearOf.has(node)) transit.delete(key);
  for (const d of known.devices) {
    const up = known.uplink.get(d.ip);
    if (up !== undefined) transit.add(`${d.ip}|${up}`);
  }
  return transit;
}

/** Addresses that belong to network gear already on the map are not end devices. */
function gearMacAddresses(known: PortsKnown, b: Builder): Set<string> {
  const { devices, gatewayMac } = known;
  const gearMacs = new Set<string>();
  if (gatewayMac) gearMacs.add(gatewayMac);
  for (const d of devices) {
    if (d.mac) gearMacs.add(d.mac);
    // Its own ports: one seen on another port has come back through a loop, it is not a device.
    for (const i of d.interfaces) if (i.mac) gearMacs.add(i.mac);
    for (const n of d.neighbors) if (n.chassisMac) gearMacs.add(n.chassisMac);
  }
  for (const mac of inventoryGearMacs(known, b)) gearMacs.add(mac);
  return gearMacs;
}

/** The MAC addresses the inventory holds for the managed devices, then for every device already drawn as a node of its own. */
function inventoryGearMacs(known: PortsKnown, b: Builder): string[] {
  const { rest, macOfAsset, gearId } = known;
  const macs: string[] = [];
  for (const id of gearId.values()) {
    const a = rest.find((x) => x.id === id);
    const mac = a ? macOfAsset(a) : undefined;
    if (mac) macs.push(mac);
  }
  for (const n of b.nodes) {
    const a = n.assetId ? rest.find((x) => x.id === n.assetId) : undefined;
    const mac = a && n.kind === 'device' && !n.parent ? macOfAsset(a) : undefined;
    if (mac) macs.push(mac);
  }
  return macs;
}

/**
 * Extenders that rewrite the addresses of the devices behind them, by the port that learned those
 * addresses. A rewritten address that stands for an inventory device, and the extender's own
 * when the inventory holds the extender, is that device: it is not drawn as an address apart.
 */
function relaysByPort(known: PortsKnown, transit: ReadonlySet<string>): { relayAt: Map<string, Relay[]>; standsFor: Set<string> } {
  const { devices, rest, macOfAsset } = known;
  const inventoryMacs = byLastBytes(rest.flatMap((a) => macOfAsset(a) ?? []));
  const relayAt = new Map<string, Relay[]>();
  const standsFor = new Set<string>();
  for (const d of devices) {
    const byPort = new Map<number, string[]>();
    for (const f of d.fdb) if (f.ifIndex !== undefined && !transit.has(`${d.ip}|${f.ifIndex}`)) byPort.set(f.ifIndex, [...(byPort.get(f.ifIndex) ?? []), f.mac]);
    for (const [ifIndex, macs] of byPort) {
      const relays = relaysOnPort(macs, inventoryMacs);
      if (!relays.length) continue;
      relayAt.set(`${d.ip}|${ifIndex}`, relays);
      for (const r of relays) {
        for (const mac of r.alias.keys()) standsFor.add(mac);
        if (r.self && r.realMac) standsFor.add(r.self);
      }
    }
  }
  return { relayAt, standsFor };
}

/**
 * Ports holding one physical machine and its virtual machines: a virtualization host, not an
 * unmanaged switch. Returns, for each such port, the MAC address of the host.
 */
function hostsByPort(known: PortsKnown, ports: { transit: ReadonlySet<string> } & Pick<Ports, 'gearMacs' | 'relayAt' | 'fdbVendor'>): Map<string, string> {
  const { devices, rest, macOfAsset, behind } = known;
  const { transit, gearMacs, relayAt, fdbVendor } = ports;
  const isVm = (mac: string) => isVirtualMac(mac, fdbVendor.get(mac) ?? rest.find((a) => macOfAsset(a) === mac)?.vendor);
  const hostOfPort = new Map<string, string>();
  for (const d of devices) {
    const byPort = new Map<number, Set<string>>();
    for (const f of d.fdb) if (f.ifIndex !== undefined && !gearMacs.has(f.mac)) byPort.set(f.ifIndex, (byPort.get(f.ifIndex) ?? new Set()).add(f.mac));
    for (const [ifIndex, macs] of byPort) {
      const key = `${d.ip}|${ifIndex}`;
      if (macs.size < 2 || transit.has(key) || behind.has(key) || relayAt.has(key)) continue;
      const physical = [...macs].filter((m) => !isVm(m));
      if (physical.length === 1 && physical.length < macs.size) hostOfPort.set(key, physical[0] as string);
    }
  }
  return hostOfPort;
}

/** Every port an address was learned on that does not lead to other gear, in the order the devices were read. */
function learnedByMac(devices: GearDevice[], transit: ReadonlySet<string>, relayAt: ReadonlyMap<string, Relay[]>): Map<string, Learned[]> {
  const learnedOn = new Map<string, Learned[]>();
  for (const d of devices) {
    const first = new Set<string>();
    for (const f of d.fdb) {
      // The first entry a device holds for an address stands for it.
      if (first.has(f.mac)) continue;
      first.add(f.mac);
      if (f.ifIndex === undefined || transit.has(`${d.ip}|${f.ifIndex}`)) continue;
      // A rewritten address is also where the device it stands for was learned.
      const relay = relayOn(relayAt, `${d.ip}|${f.ifIndex}`, f.mac);
      const real = relay?.alias.get(f.mac) ?? (relay?.self === f.mac ? relay.realMac : undefined);
      for (const mac of real ? [f.mac, real] : [f.mac]) {
        const list = learnedOn.get(mac);
        if (list) list.push({ d, f });
        else learnedOn.set(mac, [{ d, f }]);
      }
    }
  }
  return learnedOn;
}

/**
 * Puts the ports each address was learned on nearest first. The port with the fewest addresses
 * is the one the device is plugged into: each switch further away learns it together with
 * everything else behind that port. Equal counts go to the lowest switch address, so the order
 * the devices were read in does not change the map. An extender is where its rewritten address
 * was learned, also when a port learned its real one.
 */
function orderLearned(learnedOn: Map<string, Learned[]>, macsOnPort: ReadonlyMap<string, number>, relayAt: ReadonlyMap<string, Relay[]>): void {
  const shared = (x: Learned) => macsOnPort.get(`${x.d.ip}|${x.f.ifIndex}`) ?? 0;
  for (const list of learnedOn.values()) list.sort((p, q) => shared(p) - shared(q) || ipKey(p.d.ip) - ipKey(q.d.ip));
  for (const relays of relayAt.values()) {
    for (const r of relays) {
      const list = r.realMac ? learnedOn.get(r.realMac) : undefined;
      const at = list?.findIndex((x) => x.f.mac === r.self) ?? -1;
      if (list && at > 0) list.unshift(...list.splice(at, 1));
    }
  }
}

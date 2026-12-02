/** The interfaces of a managed device, the link bundles among them, its bridge ports and their spanning tree state. */
import type { GearInterface, StpState } from '@shared/types';
import { OID } from './oids';
import { column, num, portMac, text } from './values';
import type { GearWalks } from './walks';

/** The interfaces of a device and the ways to find one. */
export interface Ports {
  interfaces: GearInterface[];
  byIndex: Map<number, GearInterface>;
  /** By name and by description, in lower case; a name wins over the description of another. */
  byName: Map<string, GearInterface>;
  /** Bridge port → interface index. */
  bridge: Map<number, number>;
  /** The bridge ports, in order. */
  bridgePorts: number[];
  /** The interface index of a port number of the MAC table. */
  portToIf: (port: number) => number | undefined;
}

/** dot1dStpPortState values, by number. */
const STP_STATES: readonly (StpState | undefined)[] = [undefined, 'disabled', 'blocking', 'listening', 'learning', 'forwarding', 'broken'];

/** Every interface that has a name or a description, by index. */
function readInterfaces(w: GearWalks): GearInterface[] {
  const names = column(w.ifName, OID.ifName);
  const descrs = column(w.ifDescr, OID.ifDescr);
  const aliases = column(w.ifAlias, OID.ifAlias);
  const oper = column(w.ifOperStatus, OID.ifOperStatus);
  const speeds = column(w.ifHighSpeed, OID.ifHighSpeed);
  const physical = column(w.ifPhysAddress ?? [], OID.ifPhysAddress);
  const indexes = new Set([...names.keys(), ...descrs.keys()].map(Number));
  return [...indexes]
    .sort((a, b) => a - b)
    .map((ifIndex) => {
      const key = String(ifIndex);
      const speed = num(speeds.get(key));
      return {
        ifIndex,
        name: text(names.get(key)) ?? text(descrs.get(key)) ?? `if${ifIndex}`,
        descr: text(descrs.get(key)),
        alias: text(aliases.get(key)),
        up: num(oper.get(key)) === 1,
        speedMbps: speed || undefined,
        mac: portMac(physical.get(key)),
      };
    });
}

/**
 * Link bundles: an interface that runs over two or more ports which carry nothing else. A port
 * that several interfaces run over carries subinterfaces instead, and is no member of a bundle.
 */
function markBundles(w: GearWalks, byIndex: Map<number, GearInterface>): void {
  const over = new Map<number, number[]>(); // port → the interfaces that run over it
  const under = new Map<number, number[]>(); // interface → the ports it runs over
  for (const key of column(w.ifStack ?? [], OID.ifStackStatus).keys()) {
    const parts = key.split('.').map(Number);
    const [higher, lower] = parts;
    if (parts.length !== 2 || !higher || !lower) continue;
    over.set(lower, [...(over.get(lower) ?? []), higher]);
    under.set(higher, [...(under.get(higher) ?? []), lower]);
  }
  for (const [higher, ports] of under) {
    if (ports.length < 2 || !byIndex.has(higher) || ports.some((p) => over.get(p)?.length !== 1)) continue;
    for (const p of ports) {
      const member = byIndex.get(p);
      if (member) member.memberOf = higher;
    }
  }
}

function namesOf(interfaces: GearInterface[]): Map<string, GearInterface> {
  const byName = new Map<string, GearInterface>();
  for (const i of interfaces) {
    byName.set(i.name.toLowerCase(), i);
    if (i.descr && !byName.has(i.descr.toLowerCase())) byName.set(i.descr.toLowerCase(), i);
  }
  return byName;
}

/** Bridge ports map to interfaces; most switches number them alike, which is the fallback. */
function bridgeOf(w: GearWalks): Map<number, number> {
  const bridge = new Map<number, number>();
  for (const [k, v] of column(w.basePortIfIndex, OID.basePortIfIndex)) {
    const ifIndex = num(v);
    if (ifIndex !== undefined) bridge.set(Number(k), ifIndex);
  }
  return bridge;
}

export function readPorts(w: GearWalks): Ports {
  const interfaces = readInterfaces(w);
  const byIndex = new Map(interfaces.map((i) => [i.ifIndex, i]));
  markBundles(w, byIndex);
  const byName = namesOf(interfaces);
  const bridge = bridgeOf(w);
  // Some switches (TP-Link among them) number MAC-table ports by position (1, 2, 3…) instead of by
  // bridge port: a number missing from the bridge table is read as a position in it, and only as an
  // interface index when the device publishes no bridge table at all.
  const bridgePorts = [...bridge.keys()].sort((a, b) => a - b);
  const portToIf = (port: number): number | undefined => {
    const direct = bridge.get(port);
    if (direct !== undefined) return direct;
    if (bridgePorts.length) return bridge.get(bridgePorts[port - 1] ?? -1);
    return byIndex.has(port) ? port : undefined;
  };
  return { interfaces, byIndex, byName, bridge, bridgePorts, portToIf };
}

/**
 * Spanning tree state of each bridge port, on its interface. The table is indexed by bridge port
 * number, so only the bridge table maps it (no positional reading, unlike the MAC table).
 */
export function readStp(w: GearWalks, { bridge, byIndex }: Ports): void {
  for (const [k, v] of column(w.stpPortState ?? [], OID.stpPortState)) {
    const n = Number(k);
    const ifIndex = bridge.size ? bridge.get(n) : byIndex.has(n) ? n : undefined;
    const port = ifIndex !== undefined ? byIndex.get(ifIndex) : undefined;
    const state = STP_STATES[num(v) ?? 0];
    if (port && state) port.stp = state;
  }
}

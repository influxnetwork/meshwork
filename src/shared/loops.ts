/**
 * Finds network loops in what managed switches report over LLDP and in their MAC tables.
 *
 * A switch sends LLDP out of every port. When two of its ports are joined through other gear (an
 * unmanaged switch, a router's built-in ports, a cable plugged back in), the switch receives its own
 * announcement on the other port and lists itself as a neighbour, and learns the address of one of
 * its own ports on the other. That is a loop: spanning tree, if on, blocks one of the ports; if off,
 * broadcasts circle until the network stops working.
 */
import type { GearDevice, GearInterface, GearNeighbor } from './types';

/** A loop on one managed switch: the ports that are connected to each other. */
export interface NetworkLoop {
  switchIp: string;
  switchName?: string;
  /** Port names, in the switch's order (e.g. ["gi1", "gi21"]). */
  ports: string[];
  /** Those of the ports that spanning tree blocks in the default instance, when any does. */
  blocked?: string[];
}

const norm = (s: string) => s.toLowerCase();

/** True when a switch and a neighbour both have a name and it is the same. */
const sameName = (d: GearDevice, n: GearNeighbor) => !!n.sysName && !!d.sysName && norm(n.sysName) === norm(d.sysName);

/**
 * True when the neighbour on a port is the switch itself. A matching chassis MAC proves it; a
 * different one does not rule it out, because many switches announce a chassis MAC over LLDP that
 * differs from the bridge address read over SNMP, so the management address is checked as well.
 */
export function isSelf(d: GearDevice, n: GearNeighbor): boolean {
  const bothMacs = !!n.chassisMac && !!d.mac;
  if (bothMacs && norm(n.chassisMac as string) === norm(d.mac as string)) return true;
  if (n.mgmtIp) {
    const sameAddress = n.mgmtIp === d.ip || !!d.addresses?.some((a) => a.ip === n.mgmtIp);
    // Members of a stack or a redundant pair can share one management address: with different
    // chassis MACs, the name must match too.
    return bothMacs ? sameAddress && sameName(d, n) : sameAddress;
  }
  if (bothMacs) return false;
  // Only a name to go by: trusted when nothing else identifies the neighbour.
  // CDP identifies a device by its name, so there the chassis id is the name.
  return (!n.chassisId || n.chassisId === n.sysName) && sameName(d, n);
}

/** The switch's own port that a neighbour names as its remote port ("gi1", "GigabitEthernet1", an alias). */
function ownPort(d: GearDevice, remotePort: string | undefined) {
  if (!remotePort) return undefined;
  const r = norm(remotePort);
  return d.interfaces.find((i) => norm(i.name) === r || (i.descr && norm(i.descr) === r) || (i.alias && norm(i.alias) === r));
}

/** What a reading shows of the loops on one switch. */
interface Evidence {
  /** Notes a port that is part of a loop, with its interface index when it has one. */
  add: (name: string, ifIndex?: number) => void;
  /** Notes two ports that are joined to each other. */
  join: (a: GearInterface, b: GearInterface) => void;
}

/** True for two cables of one link bundle: they lead to the same equipment by design. */
const bundled = (a?: GearInterface, b?: GearInterface) => a?.memberOf !== undefined && a.memberOf === b?.memberOf;

/** The ports on which a switch hears itself over LLDP or CDP, and the port each announcement left through. */
function heardItself(d: GearDevice, { add, join }: Evidence): void {
  for (const n of d.neighbors) {
    if (!isSelf(d, n)) continue;
    const local = n.localIfIndex !== undefined ? d.interfaces.find((i) => i.ifIndex === n.localIfIndex) : undefined;
    // The announcement left through the other port: the neighbour entry names it.
    const remote = ownPort(d, n.remotePort);
    if (bundled(local, remote)) continue;
    add(local?.name ?? n.localPort, local?.ifIndex ?? n.localIfIndex);
    if (remote) add(remote.name, remote.ifIndex);
    if (local && remote && local.ifIndex !== remote.ifIndex) join(local, remote);
  }
}

/**
 * The MAC table tells a loop too, also without LLDP: the address of one of the switch's own ports,
 * learned on another of its ports, left through the first and came back through the second.
 * Only addresses that belong to a single interface tell which port sent them.
 */
function learnedItself(d: GearDevice, { add, join }: Evidence): void {
  const owners = new Map<string, GearInterface[]>();
  for (const i of d.interfaces) if (i.mac) owners.set(norm(i.mac), [...(owners.get(norm(i.mac)) ?? []), i]);
  const byIndex = new Map(d.interfaces.map((i) => [i.ifIndex, i]));
  for (const f of d.fdb) {
    const mine = owners.get(norm(f.mac));
    const owner = mine?.length === 1 ? mine[0] : undefined;
    const learnedOn = f.ifIndex !== undefined ? byIndex.get(f.ifIndex) : undefined;
    if (!owner || !learnedOn || owner.ifIndex === learnedOn.ifIndex || bundled(owner, learnedOn)) continue;
    add(learnedOn.name, learnedOn.ifIndex);
    add(owner.name, owner.ifIndex);
    join(learnedOn, owner);
  }
}

/** The ports of a loop on one switch by name, and the sets of ports joined to each other, each set keyed by one of its ports. */
function loopsOn(d: GearDevice): { found: Map<string, number>; sets: Map<number, Set<GearInterface>> } {
  const found = new Map<string, number>();
  const sets = new Map<number, Set<GearInterface>>();
  const setOf = (i: GearInterface) => [...sets.values()].find((set) => set.has(i));
  const evidence: Evidence = {
    add: (name, ifIndex) => {
      if (!found.has(name)) found.set(name, ifIndex ?? Number.MAX_SAFE_INTEGER);
    },
    join: (a, b) => {
      const merged = new Set([...(setOf(a) ?? [a]), ...(setOf(b) ?? [b])]);
      for (const [key, set] of sets) if (set.has(a) || set.has(b)) sets.delete(key);
      sets.set(a.ifIndex, merged);
    },
  };
  heardItself(d, evidence);
  learnedItself(d, evidence);
  return { found, sets };
}

/**
 * The ports of a switch that its reading shows joined to each other in a loop: one list for each
 * set of two or more ports, lowest interface first. A loop of which only one port is known is not
 * among them.
 */
export function joinedPorts(d: GearDevice): GearInterface[][] {
  return [...loopsOn(d).sets.values()].map((set) => [...set].sort((a, b) => a.ifIndex - b.ifIndex)).sort((x, y) => (x[0]?.ifIndex ?? 0) - (y[0]?.ifIndex ?? 0));
}

/** Every switch that sees itself over LLDP or in its MAC table, with the ports that are joined. */
export function findLoops(devices: GearDevice[]): NetworkLoop[] {
  const out: NetworkLoop[] = [];
  for (const d of devices) {
    const { found } = loopsOn(d);
    if (!found.size) continue;
    const ports = [...found].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([name]) => name);
    const blocked = ports.filter((name) => d.interfaces.find((i) => i.name === name)?.stp === 'blocking');
    out.push({ switchIp: d.ip, switchName: d.sysName, ports, ...(blocked.length ? { blocked } : {}) });
  }
  return out;
}

/** One sentence naming the joined ports, e.g. "gi1 and gi21 are connected to each other through other gear", and the port spanning tree blocks. */
export function describeLoop(loop: NetworkLoop): string {
  const names = loop.ports;
  if (names.length === 1) return `${names[0]} receives the switch's own announcements: it is connected back to this switch through other gear`;
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const held = loop.blocked?.length ? `; spanning tree holds the loop by blocking ${loop.blocked.join(' and ')}` : '';
  return `${list} are connected to each other through other gear${held}`;
}

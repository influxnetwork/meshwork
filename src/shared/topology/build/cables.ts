/** The cables between network gear that the map builder finds, with what is known of each end. */
import type { GearInterface } from '../../types';
import { type RoutedVlan } from '../types';

/** What is known of one end of a cable: the port, as named and as read, the device's address, the networks routed there and, on a link bundle, its member ports. */
export interface CableEnd {
  port?: string;
  iface?: GearInterface;
  ip?: string;
  routes?: RoutedVlan[];
  members?: string[];
}

/** One cable between two pieces of network gear, with what is known about each end. */
export interface Cable {
  a: string;
  b: string;
  ends: Map<string, CableEnd>;
  /** How many cables a link bundle stands for, when this cable is one. */
  bundled?: number;
}

/** The cables between network gear found so far. */
export interface Cabling {
  cables: Map<string, Cable>;
  /** "a|b" (sorted) → the cables joining a and b. */
  between: Map<string, Cable[]>;
  /**
   * The cable between x and y. Without `local` (x's own port), the first one. With it, the cable
   * already on that port; else one whose x end is not read yet (preferring the one whose y end is
   * the port y was announced on, `remote`); else a new cable.
   */
  cable: (x: string, y: string, local?: GearInterface, remote?: string) => Cable;
  /** Records what is known of one end of a cable, keeping what a device read of its own port. */
  setEnd: (c: Cable, node: string, end: { port?: string; iface?: GearInterface; ip?: string }) => void;
}

/** Where the traffic of a cable is read: whichever end is a port a managed device measures, `first` before `second`. */
export function trafficOn(first: CableEnd, second: CableEnd): { ip: string; ifIndex: number } | undefined {
  const measured = first.iface && first.ip ? first : second;
  return measured.iface && measured.ip ? { ip: measured.ip, ifIndex: measured.iface.ifIndex } : undefined;
}

/** A port name in a form that compares equal however long the device or its neighbour wrote it. */
export const portKey = (name?: string) => name?.toLowerCase().replace(/^([a-z]{2})[a-z-]*\s*(?=\d)/, '$1');

/** An empty set of cables, with the two ways of adding to it. */
export function newCabling(): Cabling {
  const cables = new Map<string, Cable>();
  const between = new Map<string, Cable[]>(); // "a|b" (sorted) → the cables joining a and b
  /**
   * The cable between x and y. Without `local` (x's own port), the first one. With it, the cable
   * already on that port; else one whose x end is not read yet (preferring the one whose y end is
   * the port y was announced on, `remote`); else a new cable: a device that reaches the same
   * neighbour through two of its own ports has two cables to it.
   */
  const cable = (x: string, y: string, local?: GearInterface, remote?: string): Cable => {
    const key = [x, y].sort().join('|');
    const list = between.get(key) ?? [];
    const found = !local
      ? list[0]
      : (list.find((c) => c.ends.get(x)?.iface?.ifIndex === local.ifIndex) ??
        list.filter((c) => !c.ends.get(x)?.iface).sort((p, q) => Number(portKey(q.ends.get(y)?.port) === portKey(remote)) - Number(portKey(p.ends.get(y)?.port) === portKey(remote)))[0]);
    if (found) return found;
    const c: Cable = { a: x, b: y, ends: new Map() };
    cables.set(list.length ? `${key}#${list.length}` : key, c);
    between.set(key, [...list, c]);
    return c;
  };
  const setEnd = (c: Cable, node: string, end: { port?: string; iface?: GearInterface; ip?: string }) => {
    const prev = c.ends.get(node) ?? {};
    // A device's own reading of its port beats the name its neighbour announced.
    c.ends.set(node, { port: end.iface?.name ?? prev.port ?? end.port, iface: end.iface ?? prev.iface, ip: end.ip ?? prev.ip });
  };
  return { cables, between, cable, setEnd };
}

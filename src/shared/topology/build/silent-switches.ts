/** Map builder stage: cables for the switches that announce no neighbours, from the addresses they learned. */
import type { GearDevice } from '../../types';
import { ipKey } from '../addresses';
import type { Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Heard } from './neighbours';
import type { Ways } from './ways-out';

type Known = GearIndex & Pick<Ways, 'uplink'> & Pick<Heard, 'behind'>;

/** A device above another, and which port the other is on there. */
interface Above {
  d: GearDevice;
  port: number;
}

/**
 * Cables for the switches that announce no neighbours, worked out from the addresses each learned:
 * a switch is plugged into the deepest device above it, and one whose uplink is still no cable
 * reaches the gateway through it.
 */
export function joinSilentSwitches(known: Known, draft: Draft): void {
  const above = devicesAbove(known.devices, devicesBelow(known));
  plugIntoDeepest(known, draft, above);
  reachGatewayByUplink(known, draft);
}

/**
 * Device → each device below it, with the port it is on. A device that knows its uplink, or is
 * the gateway, has below it every device whose own address it learned on another port.
 */
function devicesBelow(known: Known): Map<string, Map<string, number>> {
  const { devices, gatewayNode, ownMacs, gearId, uplink } = known;
  const ownerOf = new Map<string, GearDevice[]>(); // own MAC address → the devices that hold it
  for (const d of devices) for (const mac of ownMacs(d)) ownerOf.set(mac, [...(ownerOf.get(mac) ?? []), d]);
  const below = new Map<string, Map<string, number>>();
  for (const x of devices) {
    const up = uplink.get(x.ip);
    below.set(x.ip, up !== undefined || gearId.get(x.ip) === gatewayNode ? learnedBelow(x, up, ownerOf) : new Map());
  }
  return below;
}

/** The devices whose own address `x` learned on a port other than its uplink, each with that port. */
function learnedBelow(x: GearDevice, up: number | undefined, ownerOf: ReadonlyMap<string, GearDevice[]>): Map<string, number> {
  const seen = new Map<string, number>();
  for (const f of x.fdb) {
    if (f.ifIndex === undefined || f.ifIndex === up) continue;
    for (const y of ownerOf.get(f.mac) ?? []) if (y !== x && !seen.has(y.ip)) seen.set(y.ip, f.ifIndex);
  }
  return seen;
}

/**
 * Device → the devices above it. When each of two devices has the other below, their tables
 * disagree and neither counts.
 */
function devicesAbove(devices: GearDevice[], below: ReadonlyMap<string, ReadonlyMap<string, number>>): Map<string, Above[]> {
  const above = new Map<string, Above[]>();
  for (const y of devices) {
    above.set(
      y.ip,
      devices.flatMap((x) => {
        const port = below.get(x.ip)?.get(y.ip);
        return port !== undefined && !below.get(y.ip)?.has(x.ip) ? [{ d: x, port }] : [];
      }),
    );
  }
  return above;
}

/**
 * How deep each device is: the length of the longest row of devices each above the next that
 * ends at it. Depths are worked out lowest address first, so the order the devices were read in
 * does not change the map.
 */
function depthReader(devices: GearDevice[], above: ReadonlyMap<string, Above[]>): (d: GearDevice) => number {
  const depths = new Map<string, number>();
  const depth = (d: GearDevice, path = new Set<string>()): number => {
    const known = depths.get(d.ip);
    if (known !== undefined) return known;
    // Tables that put a device above itself through others: the row stops there.
    if (path.has(d.ip)) return 0;
    path.add(d.ip);
    const over = [...(above.get(d.ip) ?? [])].sort((p, q) => ipKey(p.d.ip) - ipKey(q.d.ip));
    const found = Math.max(0, ...over.map((x) => depth(x.d, path) + 1));
    path.delete(d.ip);
    depths.set(d.ip, found);
    return found;
  };
  for (const d of [...devices].sort((p, q) => ipKey(p.ip) - ipKey(q.ip))) depth(d);
  return (d) => depth(d);
}

/**
 * A switch whose uplink is not a cable yet is plugged into the deepest device above it. Counting
 * the devices above would not do: a switch cabled to two cores has as many above it as the switch
 * plugged into it, which one of the cores never learns. Equal depths go to the lowest address.
 * A port where a neighbour announced itself keeps that neighbour only.
 */
function plugIntoDeepest(known: Known, draft: Draft, above: ReadonlyMap<string, Above[]>): void {
  const { devices, iface, gearId, uplink, behind } = known;
  const { gearPorts } = draft;
  const { cable, setEnd } = draft.cabling;
  const depth = depthReader(devices, above);
  const announced = new Set(gearPorts);
  for (const y of devices) {
    const up = uplink.get(y.ip);
    if (up === undefined || announced.has(`${y.ip}|${up}`)) continue;
    const self = gearId.get(y.ip) as string;
    const free = (x: Above) => !announced.has(`${x.d.ip}|${x.port}`) && !behind.has(`${x.d.ip}|${x.port}`);
    const parent = (above.get(y.ip) ?? [])
      .filter((x) => depth(x.d) < depth(y) && gearId.get(x.d.ip) !== self && free(x))
      .sort((p, q) => depth(q.d) - depth(p.d) || ipKey(p.d.ip) - ipKey(q.d.ip))[0];
    if (!parent) continue;
    const node = gearId.get(parent.d.ip) as string;
    const c = cable(node, self, iface(parent.d, parent.port));
    setEnd(c, node, { iface: iface(parent.d, parent.port), ip: parent.d.ip });
    setEnd(c, self, { iface: iface(y, up), ip: y.ip });
    gearPorts.add(`${parent.d.ip}|${parent.port}`).add(`${y.ip}|${up}`);
  }
}

/**
 * A switch whose uplink is still not a cable to other gear reaches the gateway through it
 * (learned from its MAC table, so the gateway's port is unknown unless the gateway answers SNMP).
 */
function reachGatewayByUplink(known: Known, draft: Draft): void {
  const { devices, gatewayNode, iface, gearId, uplink } = known;
  const { cable, setEnd } = draft.cabling;
  for (const d of devices) {
    const up = uplink.get(d.ip);
    if (up === undefined || draft.gearPorts.has(`${d.ip}|${up}`)) continue;
    setEnd(cable(gatewayNode, gearId.get(d.ip) as string), gearId.get(d.ip) as string, { iface: iface(d, up), ip: d.ip });
  }
}

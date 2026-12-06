/** Map builder: the equipment that joins two or more ports of one switch in a loop, and the cables to it. */
import { isSelf, joinedPorts } from '../../loops';
import type { GearDevice, GearInterface } from '../../types';
import { shortPort } from '../ports';
import { type MapEdge } from '../types';
import type { Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Identify } from './neighbour-identity';
import type { Ways } from './ways-out';

type Known = Pick<GearIndex, 'devices' | 'gearId' | 'gatewayMac'> & Pick<Ways, 'uplink' | 'wayOut'>;

/** What the loops of the managed switches left on the map. */
export interface LoopSegments {
  /** "ip|ifIndex" of every port joined in a loop → the node of what joins them. */
  segmentOf: ReadonlyMap<string, string>;
  /** The second cable of each loop, and any further one: drawn over the tree, like a redundant link. */
  loopLinks: MapEdge[];
  /**
   * "ip|ifIndex" of every port in a loop on all of whose ports one device, and no other, is
   * heard → that loop. The device is cabled to each of those ports or stands for what joins
   * them, so the cables go to it and no other node is drawn.
   */
  heardAlone: ReadonlyMap<string, Loop>;
}

/** One loop on a switch: the port its equipment hangs from and the other ports joined to it. */
export interface Loop {
  d: GearDevice;
  self: string;
  main: GearInterface;
  others: GearInterface[];
}

const key = (d: GearDevice, i: GearInterface) => `${d.ip}|${i.ifIndex}`;

/**
 * Draws, for every set of ports of a switch that its reading shows joined in a loop, a node for
 * what joins them: it hangs from the first port that spanning tree does not block, and each
 * other port gets a cable of its own to it, marked blocked when spanning tree blocks that port.
 * Nothing is drawn for a set with a port that leads to the gateway or to other managed gear, or
 * with no port forwarding: there the reading does not tell what the loop passes through.
 */
export function drawLoopSegments(known: Known, draft: Draft, identify: Identify): LoopSegments {
  const segmentOf = new Map<string, string>();
  const heardAlone = new Map<string, Loop>();
  const loopLinks: MapEdge[] = [];
  for (const d of known.devices) {
    const self = known.gearId.get(d.ip) as string;
    for (const ports of joinedPorts(d)) {
      const main = ports.find((i) => i.stp === undefined || i.stp === 'forwarding');
      if (!main || ports.some((i) => leadsToGear(known, identify, d, i))) continue;
      const loop: Loop = { d, self, main, others: ports.filter((i) => i !== main) };
      if (oneDeviceHeard(d, ports)) {
        for (const i of ports) heardAlone.set(key(d, i), loop);
        continue;
      }
      const id = `segment:${d.ip}:${main.ifIndex}`;
      draft.b.node({ id, kind: 'device', deviceType: 'switch', ...describe(loop) });
      draft.b.link({ source: self, target: id, inferred: false, sourcePort: main.name, speedMbps: main.speedMbps, traffic: { ip: d.ip, ifIndex: main.ifIndex } });
      for (const i of ports) segmentOf.set(key(d, i), id);
      loopLinks.push(...loop.others.map((i) => secondCable(loop, id, i)));
    }
  }
  return { segmentOf, loopLinks, heardAlone };
}

/** What tells one neighbour from another: its chassis or port address, else its management address, name or chassis id. */
export const neighbourKey = (n: GearDevice['neighbors'][number]) => n.chassisMac ?? n.portMac ?? n.mgmtIp ?? n.sysName ?? n.chassisId;

/** True when, besides the switch itself, one device and no other is heard on the ports, on every one of them. */
function oneDeviceHeard(d: GearDevice, ports: GearInterface[]): boolean {
  const heardOn = (i: GearInterface) => d.neighbors.filter((n) => n.localIfIndex === i.ifIndex && !isSelf(d, n)).map(neighbourKey);
  const keys = new Set(ports.flatMap(heardOn));
  const [only] = keys;
  return keys.size === 1 && only !== undefined && ports.every((i) => heardOn(i).length > 0);
}

/** True when a port is the way up of its switch, or a managed device or the gateway is heard or learned on it. */
function leadsToGear(known: Known, identify: Identify, d: GearDevice, i: GearInterface): boolean {
  if (known.uplink.get(d.ip) === i.ifIndex || known.wayOut.get(d.ip)?.ifIndex === i.ifIndex) return true;
  const self = known.gearId.get(d.ip);
  if (d.neighbors.some((n) => n.localIfIndex === i.ifIndex && ![undefined, self].includes(identify(d, n).peer))) return true;
  const gear = new Set([known.gatewayMac, ...known.devices.filter((x) => x !== d).flatMap((x) => [x.mac, ...x.interfaces.map((p) => p.mac)])]);
  return d.fdb.some((f) => f.ifIndex === i.ifIndex && gear.has(f.mac));
}

/** The name and the line under it: an unmanaged segment when the ports show other devices, else just the ports that are joined. */
function describe({ d, main, others }: Loop): { label: string; detail: string } {
  const ports = [main, ...others].sort((x, y) => x.ifIndex - y.ifIndex);
  const names = ports.map((i) => shortPort(i.name));
  const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const own = new Set([d.mac, ...d.interfaces.map((i) => i.mac)]);
  const onThem = (ifIndex?: number) => ports.some((i) => i.ifIndex === ifIndex);
  const shared = d.fdb.some((f) => onThem(f.ifIndex) && !own.has(f.mac)) || d.neighbors.some((n) => onThem(n.localIfIndex) && !isSelf(d, n));
  return shared
    ? { label: 'Unmanaged segment', detail: `${list} of this switch are joined through it` }
    : { label: 'Looped ports', detail: `${list} of this switch are joined, by a cable or through equipment that was not read` };
}

/** The cable from one more port in the loop to what joins the ports, with the port that names at its far end when one is known. */
export function secondCable({ d, self }: Loop, id: string, i: GearInterface, targetPort?: string): MapEdge {
  const blocked = i.stp === 'blocking';
  return {
    id: `${self}~${id}~${i.ifIndex}`,
    source: self,
    target: id,
    inferred: false,
    sourcePort: shortPort(i.name),
    ...(targetPort ? { targetPort: shortPort(targetPort) } : {}),
    speedMbps: i.speedMbps,
    traffic: { ip: d.ip, ifIndex: i.ifIndex },
    stp: blocked ? 'blocked' : undefined,
    blockedPort: blocked ? { node: self, port: shortPort(i.name) } : undefined,
    loop: true,
  };
}

/** Map builder stage: an unmanaged switch between a managed switch and the device above it. */
import type { GearDevice, GearInterface } from '../../types';
import { shortPort } from '../ports';
import { type MapEdge } from '../types';
import { portKey } from './cables';
import { type Builder } from './draft';
import type { GearIndex } from './gear-index';
import type { Heard } from './neighbours';

type Known = Pick<GearIndex, 'gearId' | 'gearOf'> & Pick<Heard, 'beside' | 'heardOn'>;

/** A port on a managed device, with the devices heard there that still hang from it. */
interface Hanging {
  d: GearDevice;
  port: GearInterface;
  ids: string[];
}

/**
 * Draws an unmanaged switch above a managed one where the readings show one must stand between
 * it and the device above. A device heard on the port its switch hangs from, where the device
 * above was heard too, is plugged into neither: a port is one cable, and LLDP announcements are
 * not passed on by the device above. An unmanaged switch stands between the two, with those
 * devices on it.
 */
export function drawSegmentsAbove(known: Known, b: Builder): void {
  const hangsFrom = new Map<string, Hanging>(); // "ip|ifIndex" → the devices heard there that still hang from it
  for (const x of known.beside) {
    if (!sharesPortAbove(known, b, x)) continue;
    const key = `${x.d.ip}|${x.port.ifIndex}`;
    const found = hangsFrom.get(key) ?? { d: x.d, port: x.port, ids: [] };
    if (!found.ids.includes(x.id)) found.ids.push(x.id);
    hangsFrom.set(key, found);
  }
  for (const hanging of hangsFrom.values()) insertSegment(b, known.gearId.get(hanging.d.ip) as string, hanging);
}

/**
 * True when a neighbour still hangs from the port its switch hangs from, and the device above was
 * heard on that port too. Not when the device above is managed and learned the neighbour on
 * another of its ports: the neighbour is beyond it.
 */
function sharesPortAbove(known: Known, b: Builder, x: Heard['beside'][number]): boolean {
  const { gearId, gearOf, heardOn } = known;
  const self = gearId.get(x.d.ip) as string;
  if (!b.edges.some((e) => e.source === self && e.target === x.id && e.sourcePort === x.port.name)) return false;
  const above = cableAbove(b, self, x.port.name);
  if (!above || !heardOn.get(`${x.d.ip}|${x.port.ifIndex}`)?.some((h) => h.peer === above.source)) return false;
  const over = gearOf.get(above.source);
  const facing = over?.interfaces.filter((i) => portKey(i.name) === portKey(above.sourcePort)) ?? [];
  return !(over && x.mac && over.fdb.some((f) => f.mac === x.mac && !facing.some((i) => i.ifIndex === f.ifIndex)));
}

/** The link a node hangs from, when it is its only one, a single known cable, and arrives on the port named. */
function cableAbove(b: Builder, self: string, port: string): MapEdge | undefined {
  const up = b.edges.filter((e) => e.target === self);
  return up.length === 1 && !up[0]?.inferred && !up[0]?.bundle && up[0]?.targetPort === port ? up[0] : undefined;
}

/** Puts an unmanaged switch on the link above `self`, and moves to it the devices heard on that port. */
function insertSegment(b: Builder, self: string, { d, port, ids }: Hanging): void {
  const above = b.edges.find((e) => e.target === self) as MapEdge;
  const segment = `segment:above:${d.ip}:${port.ifIndex}`;
  b.node({ id: segment, kind: 'device', label: 'Unmanaged switch', detail: `Between two managed devices · heard on ${shortPort(port.name)}`, deviceType: 'switch' });
  const measuredHere = above.traffic?.ip === d.ip;
  b.edges = b.edges.filter((e) => e !== above);
  b.edges.push({ ...above, id: `${above.source}->${segment}`, target: segment, targetPort: undefined, traffic: measuredHere ? undefined : above.traffic, routes: above.routesAtTarget ? undefined : above.routes, routesAtTarget: undefined });
  b.link({ source: segment, target: self, inferred: false, targetPort: port.name, speedMbps: port.speedMbps, traffic: { ip: d.ip, ifIndex: port.ifIndex }, routes: above.routesAtTarget ? above.routes : undefined, routesAtTarget: above.routesAtTarget });
  for (const e of b.edges) if (e.source === self && ids.includes(e.target) && e.sourcePort === port.name) Object.assign(e, { id: `${segment}->${e.target}`, source: segment, sourcePort: undefined, traffic: undefined, poe: undefined, poeWatts: undefined });
}

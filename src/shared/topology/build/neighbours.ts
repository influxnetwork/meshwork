/** Map builder stage: what the managed devices heard over LLDP and CDP, as cables between gear and as nodes for every other neighbour. */
import { routesBetweenNetworks } from '../../gear';
import { sharedAddressProtocol } from '../../shared-address';
import type { DeviceType, GearDevice, GearInterface } from '../../types';
import { ipKey } from '../addresses';
import { neighbourType } from '../classify';
import { type MapEdge, type MapNode } from '../types';
import type { Draft } from './draft';
import type { GearIndex } from './gear-index';
import { gearHeardOn, heardApart, type HeardOn } from './heard-through';
import { drawLoopSegments, neighbourKey, secondCable, type LoopSegments } from './loop-segments';
import { neighbourIdentifier, type Identified, type Neighbour } from './neighbour-identity';
import type { Ways } from './ways-out';

/** What the neighbours the devices announced left for the later stages. */
export interface Heard {
  /** "ip|ifIndex" → the node of the neighbour drawn on that port, or of the gear heard there that gave no table of learned addresses. */
  behind: ReadonlyMap<string, string>;
  /** Neighbours that are not gear, heard over LLDP, with the port they hang from. */
  beside: { d: GearDevice; port: GearInterface; id: string; mac?: string }[];
  /**
   * Device → the neighbour its way out passes, with the links still to draw (`hang`) when its
   * route is what places it. The walk of the trees draws those links and clears `hang`.
   */
  through: Map<string, { id: string; hang?: () => void }>;
  /** "ip|ifIndex" → the gear heard on that port, with the port it gave, as a name or an address (`named`). */
  heardOn: HeardOn;
  /** The second cable of each loop on one switch, drawn over the tree. */
  loopLinks: LoopSegments['loopLinks'];
}

type Known = GearIndex & Ways;

/** Where a neighbour hangs: the device, with its address and port as numbers, lowest first. */
type Rank = readonly [number, number];

/** The stage while it runs: what it reads, what it draws into and what it has found so far. */
interface Stage {
  known: Known;
  draft: Draft;
  /** Neighbour → the address of the device that has it above, on its way out. */
  passes: ReadonlyMap<string, string>;
  /** "ip|ifIndex|node": gear heard on that port through another device. */
  apart: ReadonlySet<string>;
  behind: Map<string, string>;
  /** "ip|ifIndex" of the ports joined in a loop → the node of what joins them. */
  segmentOf: LoopSegments['segmentOf'];
  heardAlone: LoopSegments['heardAlone'];
  /** The further cables of loops, to the one device heard on their ports: drawn once that device hangs from the switch. */
  further: (() => MapEdge)[];
  /** Neighbour node → the device and port it hangs from. */
  heardFrom: Map<string, { source: string; rank: Rank }>;
  beside: Heard['beside'];
  through: Heard['through'];
}

/** One neighbour as one device heard it, with what it is. */
interface HeardNeighbour extends Identified {
  d: GearDevice;
  n: Neighbour;
  /** The node of the device that heard it. */
  self: string;
}

/**
 * Draws what the devices heard over LLDP and CDP. A neighbour that is a managed device, or the
 * gateway, becomes a cable between gear, unless the two only hear each other through a third
 * device. Any other neighbour (an access point, a small switch) becomes a node on the port it was
 * heard on, or above the device when that port is the one its default route leaves through.
 */
export function drawNeighbours(known: Known, draft: Draft): Heard {
  const identify = neighbourIdentifier(known);
  const heardOn = gearHeardOn(known, identify);
  const { segmentOf, loopLinks, heardAlone } = drawLoopSegments(known, draft, identify);
  // What a switch learned on the ports of a loop is on the equipment that joins them.
  const s: Stage = { known, draft, passes: neighboursOnWayOut(known), apart: heardApart(known, heardOn), behind: new Map(segmentOf), segmentOf, heardAlone, further: [], heardFrom: new Map(), beside: [], through: new Map() };
  for (const d of known.devices) {
    const self = known.gearId.get(d.ip) as string;
    for (const n of d.neighbors) drawNeighbour(s, { d, n, self, ...identify(d, n) });
  }
  // A further cable of a loop goes to the device heard on its ports when that device hangs from the switch.
  const hangs = (source: string, target: string) => draft.b.edges.some((e) => e.source === source && e.target === target);
  const further = s.further.map((cable) => cable()).filter((e, i, all) => hangs(e.source, e.target) && all.findIndex((x) => x.id === e.id) === i);
  return { behind: s.behind, beside: s.beside, through: s.through, heardOn, loopLinks: [...loopLinks, ...further] };
}

/** What a device's way out leads to: the node drawn for it when the device heads a tree, else the node its route leads to. */
const aboveOf = (known: Known, self: string) => (known.exits.get(self)?.nextHop ? known.exitNode.get(self) : known.routeParent.get(self));

/**
 * A neighbour heard on the port a device's default route leaves through stands above that
 * device. When several devices hear the same neighbour that way, the one with the lowest address
 * has it above, whatever order the devices were read in. Returns, for each such neighbour, the
 * address of that device.
 */
function neighboursOnWayOut(known: Known): Map<string, string> {
  const { devices, gearId, gearOf, wayOut } = known;
  const passes = new Map<string, string>();
  for (const d of devices) {
    const way = wayOut.get(d.ip);
    const above = aboveOf(known, gearId.get(d.ip) as string);
    if (!way || way.via || !above || gearOf.has(above)) continue;
    for (const n of d.neighbors) {
      const key = neighbourKey(n);
      if (!key || n.localIfIndex !== way.ifIndex) continue;
      const holder = passes.get(key);
      if (holder === undefined || ipKey(d.ip) < ipKey(holder)) passes.set(key, d.ip);
    }
  }
  return passes;
}

/** Draws one neighbour: a cable when it is network gear, else a node above or below the device that heard it. */
function drawNeighbour(s: Stage, h: HeardNeighbour): void {
  const { d, n, self, port, a, nMac, peer } = h;
  const { draft } = s;
  if (peer === self) return;
  if (peer && port && s.apart.has(`${d.ip}|${port.ifIndex}|${peer}`)) return;
  if (peer) {
    cableToGear(draft, h, peer);
    behindSilentGear(s, h, peer);
    return;
  }
  const id = a?.id ?? `lldp:${nMac ?? n.chassisId ?? `${d.ip}:${n.localPort}`}`;
  if (a) draft.placed.add(a.id);
  // A neighbour that heads a tree (the device a default route leads to) is drawn there
  // already: this device hangs from it, so no link is drawn down to it.
  if (s.known.exits.has(id)) {
    if (port) draft.gearPorts.add(`${d.ip}|${port.ifIndex}`);
    return;
  }
  draft.b.node(neighbourNode(s.known, h, id));
  const onWayOut = aboveOnWayOut(s, h, id);
  if (onWayOut) hangAbove(s, h, id, onWayOut);
  else hangBelow(s, h, id);
}

/** A neighbour that is network gear: a cable between the two, with what each end said of its port. */
function cableToGear(draft: Draft, h: HeardNeighbour, peer: string): void {
  const { d, n, self, port, remotePort } = h;
  const { cable, setEnd } = draft.cabling;
  const c = cable(self, peer, port, remotePort);
  setEnd(c, self, { iface: port, port: n.localPort, ip: d.ip });
  setEnd(c, peer, { port: remotePort });
  if (port) draft.gearPorts.add(`${d.ip}|${port.ifIndex}`);
}

/**
 * What a switch learned on its port to gear that gave no table of learned addresses is behind
 * that gear, whose own reading cannot place it. Not on the way up of the switch, nor to the gateway,
 * nor to gear that routes between networks, which stands above the switch.
 */
function behindSilentGear(s: Stage, h: HeardNeighbour, peer: string): void {
  const { d, port } = h;
  const { gearOf, uplink, wayOut, gatewayNode } = s.known;
  // The default route of a device that does not route is that of its own management: it names no way up.
  const routesOut = d.forwarding && wayOut.get(d.ip)?.ifIndex === port?.ifIndex;
  if (!port || peer === gatewayNode || uplink.get(d.ip) === port.ifIndex || routesOut) return;
  const gear = gearOf.get(peer);
  if (!d.fdb.length || !gear || gear.fdb.length || routesBetweenNetworks(gear)) return;
  // Of two such devices heard on one port, the one with the lowest address stands, whatever the order of the reading.
  const key = `${d.ip}|${port.ifIndex}`;
  const other = gearOf.get(s.behind.get(key) ?? '');
  if (!other || ipKey(gear.ip) < ipKey(other.ip)) s.behind.set(key, peer);
}

/** The node of a neighbour that is not network gear, described by what it announced. */
function neighbourNode(known: Known, h: HeardNeighbour, id: string): MapNode {
  const { n, a, nMac } = h;
  const vendor = nMac ? known.devices.flatMap((x) => x.fdb).find((f) => f.mac === nMac)?.vendor : undefined;
  const ip = nMac ? known.ipOfMac.get(nMac) : undefined;
  const announcedType = announcedKind(known, h);
  const via = n.protocols && !n.protocols.includes('lldp') ? 'CDP' : 'LLDP';
  return {
    id,
    kind: 'device',
    assetId: a?.id,
    ip: n.mgmtIp ?? ip,
    label: neighbourLabel(n, { vendor, ip, nMac }),
    detail: n.sysDescr ?? n.platform ?? (nMac ? `Announced over ${via} · ${nMac}` : `Announced over ${via}`),
    announced: !!n.sysName,
    announcedVia: via,
    // What a device says it is over LLDP or CDP beats a guess from its open ports.
    deviceType: announcedType !== 'unknown' ? announcedType : inventoryKind(a),
  };
}

/** The name a neighbour is shown by: the one it announced, else its vendor, its address, its MAC address. */
function neighbourLabel(n: Neighbour, known: { vendor?: string; ip?: string; nMac?: string }): string {
  const { vendor, ip, nMac } = known;
  return n.sysName ?? (vendor && vendor !== 'Private address' ? vendor : undefined) ?? ip ?? nMac ?? 'Unknown device';
}

/** What the scan made of a device, when it made something of it. */
const inventoryKind = (a: HeardNeighbour['a']): DeviceType => (a && a.type !== 'unknown' ? a.type : 'unknown');

/**
 * What a neighbour says it is. One that says it routes, on a port where the switch also learned
 * other devices, switches: their frames cross it unrouted. Addresses routers share are its own.
 */
function announcedKind(known: Known, h: HeardNeighbour): DeviceType {
  const { n, a, nMac, learnedHere } = h;
  const carries = (!!a || !!nMac) && learnedHere.some((f) => f.mac !== nMac && f.mac !== n.chassisMac && f.mac !== n.portMac && !sharedAddressProtocol(f.mac) && !!known.byMac.get(f.mac) && known.byMac.get(f.mac) !== a);
  const said = neighbourType(n.sysName, n.sysDescr ?? n.platform, n.capabilities);
  return said === 'router' && carries ? 'switch' : said;
}

/**
 * Where a neighbour stands when it is on the way out of the device that heard it: heard on the
 * port the default route of that device leaves through, when that route leads to equipment that
 * was not read. It stands above the device, under what the route leads to (`above`). How it is
 * cabled further up is not known.
 */
function aboveOnWayOut(s: Stage, h: HeardNeighbour, id: string): { above: string; port: GearInterface } | undefined {
  const { known, passes, through } = s;
  const { d, n, self, port } = h;
  const way = known.wayOut.get(d.ip);
  const above = aboveOf(known, self);
  const nKey = neighbourKey(n);
  if (!port || !way || way.via || way.ifIndex !== port.ifIndex) return undefined;
  if (!above || known.gearOf.has(above) || above === id) return undefined;
  return !!nKey && passes.get(nKey) === d.ip && !through.has(self) ? { above, port } : undefined;
}

/**
 * Hangs a neighbour above the device that heard it. A device that heads a tree is hung at once;
 * any other when its route is what places it, and should a cable place it first, the neighbour
 * hangs below it like any other.
 */
function hangAbove(s: Stage, h: HeardNeighbour, id: string, at: { above: string; port: GearInterface }): void {
  const { heardFrom, through } = s;
  const { b } = s.draft;
  const { d, self, remotePort } = h;
  const { above, port } = at;
  const earlier = heardFrom.get(id);
  if (earlier) b.edges = b.edges.filter((e) => !(e.source === earlier.source && e.target === id));
  heardFrom.set(id, { source: above, rank: [-1, -1] });
  const hang = () => {
    b.edges = b.edges.filter((e) => !(e.source === above && e.target === self));
    b.link({ source: above, target: id, inferred: true });
    b.link({
      source: id,
      target: self,
      inferred: false,
      sourcePort: remotePort,
      targetPort: port.name,
      speedMbps: port.speedMbps,
      traffic: { ip: d.ip, ifIndex: port.ifIndex },
    });
  };
  if (s.known.exits.get(self)?.nextHop) {
    hang();
    through.set(self, { id });
  } else through.set(self, { id, hang });
}

/**
 * Hangs a neighbour from the port it was heard on. A neighbour heard on several ports, of one
 * device or of several, hangs from one of them: the lowest address, then the lowest port,
 * whatever order the devices were read in.
 */
function hangBelow(s: Stage, h: HeardNeighbour, id: string): void {
  const { behind, heardFrom, beside } = s;
  const { b } = s.draft;
  const { d, n, self, port, nMac, a } = h;
  if (port && hungOnLoop(s, h, id, port)) return;
  if (port) behind.set(`${d.ip}|${port.ifIndex}`, id);
  const rank = [ipKey(d.ip), port?.ifIndex ?? Number.MAX_SAFE_INTEGER] as const;
  const earlier = heardFrom.get(id);
  if (earlier && comesFirst(earlier.rank, rank)) return;
  if (earlier) b.edges = b.edges.filter((e) => !(e.source === earlier.source && e.target === id));
  heardFrom.set(id, { source: self, rank });
  if (port && (!n.protocols || n.protocols.includes('lldp'))) beside.push({ d, port, id, mac: nMac ?? (a ? s.known.macOfAsset(a) : undefined) });
  b.link(linkBelow(h, id));
}

/**
 * Places a neighbour heard on a port in a loop, and returns true, unless that port is the one it
 * hangs from like any other neighbour. Under the node that joins the ports it is one more device
 * there; where it is the one device heard on the loop it hangs from the port that forwards, and
 * each further port gets a cable to it over the tree.
 */
function hungOnLoop(s: Stage, h: HeardNeighbour, id: string, port: GearInterface): boolean {
  const key = `${h.d.ip}|${port.ifIndex}`;
  const segment = s.segmentOf.get(key);
  if (segment && !s.heardFrom.has(id)) {
    s.heardFrom.set(id, { source: segment, rank: [ipKey(h.d.ip), port.ifIndex] });
    s.draft.b.link({ source: segment, target: id, inferred: false, targetPort: h.remotePort });
  }
  const loop = s.heardAlone.get(key);
  if (!loop || port === loop.main) return !!segment;
  s.behind.set(key, id);
  s.further.push(() => secondCable(loop, id, port, h.remotePort));
  return true;
}

/** True when the place a neighbour already hangs from comes before, or is, another one. */
const comesFirst = (earlier: Rank, rank: Rank) => earlier[0] < rank[0] || (earlier[0] === rank[0] && earlier[1] <= rank[1]);

/** The link from the device that heard a neighbour down to it, on the port it was heard on. */
function linkBelow(h: HeardNeighbour, id: string): Omit<MapEdge, 'id'> {
  const { d, n, self, port, remotePort } = h;
  return {
    source: self,
    target: id,
    inferred: false,
    sourcePort: port?.name ?? n.localPort,
    targetPort: remotePort,
    speedMbps: port?.speedMbps,
    poe: port?.poe,
    poeWatts: port?.poeWatts,
    traffic: port ? { ip: d.ip, ifIndex: port.ifIndex } : undefined,
  };
}

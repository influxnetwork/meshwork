/** Map builder stage: every device that is not network gear, placed on the port that learned it. */
import type { Relay } from '../../relayed-address';
import type { GearDevice, GearFdbEntry, GearInterface } from '../../types';
import { isPrivateMac } from '../addresses';
import { groupId } from '../classify';
import { type MapEdge, type MapNode } from '../types';
import { type Member, assetMember, type Draft } from './draft';
import { portFacts, relayOn, type Ports, type PortsKnown } from './learned-ports';

/** The stage while it runs: what it reads, what it draws into and the nodes it has made. */
interface Placing {
  facts: PortsKnown;
  draft: Draft;
  ports: Ports;
  /** Port → the node of the virtualization host on it. */
  hostNodes: Map<string, string>;
  /** Port and extender → the node of that extender. */
  relayNodes: Map<string, string>;
  /** Node → the devices to group under it. */
  members: Map<string, Member[]>;
}

/** Where one address was learned: the device, its entry, the port ("ip|ifIndex" and as read) and the member to place there. */
interface Spot {
  d: GearDevice;
  f: GearFdbEntry;
  key: string;
  port?: GearInterface;
  /** The device to place, with the port it is on when it is plugged straight into it. */
  member: (port?: GearInterface) => Member;
}

const portInfo = (p?: GearInterface): Partial<MapNode> => (p ? { port: p.name, poe: p.poe, poeWatts: p.poeWatts } : {});

/**
 * Places every device that is not network gear on the port where a managed switch learned its
 * MAC address: the inventory devices first, then the addresses the inventory does not have.
 * A port with several addresses holds an extender, a virtualization host with its virtual
 * machines, the neighbour heard there, or an unmanaged segment.
 */
export function placeEndDevices(facts: PortsKnown, draft: Draft): void {
  const p: Placing = { facts, draft, ports: portFacts(facts, draft), hostNodes: new Map(), relayNodes: new Map(), members: new Map() };
  placeUnknown(p, placeInventory(p));
  for (const [parent, list] of p.members) draft.b.groups(parent, list, false, true);
  // Under a virtualization host, the group holds its virtual machines.
  for (const hostId of p.hostNodes.values()) {
    const g = draft.b.nodes.find((n) => n.id === groupId('computers', hostId));
    if (g) g.title = 'Virtual machines';
  }
}

/** Places the inventory devices a switch learned. Returns the MAC addresses accounted for: theirs, and those of network gear and of extenders' devices. */
function placeInventory(p: Placing): Set<string> {
  const { rest, macOfAsset } = p.facts;
  const known = new Set<string>([...p.ports.gearMacs, ...p.ports.standsFor]);
  for (const a of rest) {
    const mac = macOfAsset(a);
    if (mac) known.add(mac);
    if (p.draft.placed.has(a.id) || !mac) continue;
    place(p, mac, (port) => assetMember(a, portInfo(port)));
  }
  return known;
}

/** Places the addresses switches learned that the inventory does not have, each named by its vendor. */
function placeUnknown(p: Placing, known: Set<string>): void {
  const vendorOf = new Map<string, string | undefined>();
  for (const d of p.facts.devices) for (const f of d.fdb) if (!vendorOf.has(f.mac) || f.vendor) vendorOf.set(f.mac, f.vendor);
  for (const mac of vendorOf.keys()) {
    if (known.has(mac)) continue;
    known.add(mac);
    const vendor = vendorOf.get(mac);
    const label = vendor && vendor !== 'Private address' ? vendor : isPrivateMac(mac) ? 'Private address' : 'Unknown device';
    place(p, mac, (port) => ({
      id: `mac:${mac}`,
      type: 'unknown',
      node: { label, detail: mac, ...portInfo(port) },
    }));
  }
}

/** Puts one learned address under the node that owns its port; an address no port learned is not placed. */
function place(p: Placing, mac: string, make: (port?: GearInterface) => Member): void {
  const learned = p.ports.learnedOn.get(mac)?.[0];
  if (!learned) return;
  const { d, f } = learned;
  // The VLAN the address was learned in comes with it.
  const member = (port?: GearInterface): Member => {
    const m = make(port);
    return f.vlan ? { ...m, node: { ...m.node, vlan: f.vlan } } : m;
  };
  const key = `${d.ip}|${f.ifIndex}`;
  const spot: Spot = { d, f, key, port: p.facts.iface(d, f.ifIndex), member };
  const neighbour = p.facts.behind.get(key);
  const host = p.ports.hostOfPort.get(key);
  const relay = relayOn(p.ports.relayAt, key, f.mac);
  if (relay) placeBehindRelay(p, spot, relay);
  else if (host) placeOnHost(p, spot, host, mac);
  else if (neighbour) placeBehindNeighbour(p, spot, neighbour);
  else if ((p.ports.macsOnPort.get(key) ?? 0) <= 1) placeOnPort(p, spot);
  else placeOnSegment(p, spot);
}

/** Adds a device to those grouped under a node. */
function add(p: Placing, parent: string, member: Member): void {
  p.members.set(parent, [...(p.members.get(parent) ?? []), member]);
  p.draft.placed.add(member.id);
}

/** The link from a managed device down to a node on one of its ports. */
function linkFromPort(p: Placing, spot: Spot, target: string): Omit<MapEdge, 'id'> {
  const { d, port } = spot;
  return {
    source: p.facts.gearId.get(d.ip) as string,
    target,
    inferred: false,
    sourcePort: port?.name,
    speedMbps: port?.speedMbps,
    poe: port?.poe,
    poeWatts: port?.poeWatts,
    traffic: port ? { ip: d.ip, ifIndex: port.ifIndex } : undefined,
  };
}

/** The extender's own address is the extender; every other one is a device behind it. */
function placeBehindRelay(p: Placing, spot: Spot, relay: Relay): void {
  const relayId = relayNode(p, spot, relay);
  if (spot.f.mac !== relay.self) add(p, relayId, spot.member());
}

/** The host itself is the node on the port; each virtual machine joins it, typed as one. */
function placeOnHost(p: Placing, spot: Spot, host: string, mac: string): void {
  const hostId = hostNode(p, spot, host);
  if (mac === host) return;
  const m = spot.member();
  add(p, hostId, { ...m, type: 'vm', node: { ...m.node, deviceType: 'vm' } });
}

/** A device learned on a port where a neighbour was heard is behind that neighbour: over Wi-Fi when it is an access point. */
function placeBehindNeighbour(p: Placing, spot: Spot, neighbour: string): void {
  const m = spot.member();
  const viaAp = p.draft.b.nodes.find((n) => n.id === neighbour)?.deviceType === 'ap';
  add(p, neighbour, viaAp ? { ...m, node: { ...m.node, wireless: true } } : m);
}

/** The only device on a port is plugged into it. */
function placeOnPort(p: Placing, spot: Spot): void {
  const { d, port } = spot;
  const m = spot.member(port);
  add(p, p.facts.gearId.get(d.ip) as string, port ? { ...m, node: { ...m.node, traffic: { ip: d.ip, ifIndex: port.ifIndex } } } : m);
}

/** Several devices on a port with no LLDP neighbour: an unmanaged switch, hub or bridge. */
function placeOnSegment(p: Placing, spot: Spot): void {
  const { d, f, port } = spot;
  const { b } = p.draft;
  const segment = `segment:${d.ip}:${f.ifIndex}`;
  if (!b.has(segment)) {
    b.node({ id: segment, kind: 'device', label: 'Unmanaged segment', detail: `Several devices on ${port?.name ?? 'one port'}`, deviceType: 'switch' });
    b.link(linkFromPort(p, spot, segment));
  }
  add(p, segment, spot.member());
}

/** The node of the virtualization host on a port, made the first time it is needed. */
function hostNode(p: Placing, spot: Spot, hostMac: string): string {
  const { rest, macOfAsset } = p.facts;
  const { b, placed } = p.draft;
  const known = p.hostNodes.get(spot.key);
  if (known) return known;
  const a = rest.find((x) => macOfAsset(x) === hostMac);
  const id = a?.id ?? `mac:${hostMac}`;
  if (a) placed.add(a.id);
  const vendor = p.ports.fdbVendor.get(hostMac);
  b.node({
    id,
    kind: 'device',
    assetId: a?.id,
    label: a ? undefined : vendor && vendor !== 'Private address' ? vendor : 'Virtualization host',
    detail: `Virtualization host · ${hostMac}`,
    deviceType: 'server',
  });
  b.link(linkFromPort(p, spot, id));
  p.hostNodes.set(spot.key, id);
  return id;
}

/**
 * The node of an extender on a port, made the first time it is needed. It hangs from the
 * neighbour heard on that port (the access point it repeats), else from the port itself.
 */
function relayNode(p: Placing, spot: Spot, relay: Relay): string {
  const { rest, macOfAsset, behind } = p.facts;
  const { b, placed } = p.draft;
  const { d, key, port } = spot;
  const known = p.relayNodes.get(`${key}|${relay.prefix}`);
  if (known) return known;
  const a = relay.realMac ? rest.find((x) => macOfAsset(x) === relay.realMac) : undefined;
  const id = a?.id ?? `relay:${d.ip}:${port?.ifIndex ?? ''}:${relay.prefix}`;
  p.relayNodes.set(`${key}|${relay.prefix}`, id);
  // An extender already drawn another way keeps its place; the devices behind it join it there.
  if (a && placed.has(a.id) && b.has(a.id)) return id;
  if (a) placed.add(a.id);
  const neighbour = behind.get(key);
  b.node({
    id,
    kind: 'device',
    assetId: a?.id,
    label: a ? undefined : 'Wi-Fi extender',
    detail: 'Wi-Fi extender · the devices behind it show under addresses it rewrites',
    deviceType: 'ap',
    typeRead: true,
  });
  b.link(neighbour ? { source: neighbour, target: id, inferred: false } : linkFromPort(p, spot, id));
  return id;
}

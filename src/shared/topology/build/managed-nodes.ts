/** Map builder stage: one node per managed device. */
import { readType } from '../../fingerprint';
import type { Asset, DeviceType, GearDevice } from '../../types';
import { ipKey, cidrOf } from '../addresses';
import { INFRASTRUCTURE, switchesFrames } from '../classify';
import { type SharedGateway } from '../types';
import { vlanOfInterface } from '../vlan';
import type { Builder, Draft } from './draft';
import type { Sources } from './sources';

/** The managed devices as nodes. */
export interface Managed {
  /** Every address of a managed device → the id of its node. */
  gearId: ReadonlyMap<string, string>;
  /** Node id → the managed device drawn there. */
  gearOf: ReadonlyMap<string, GearDevice>;
}

type Address = NonNullable<GearDevice['addresses']>[number];

/**
 * One node per managed device, the gateway's node when the device is the gateway. Marks on each
 * what the readings say it is and the addresses it shares with other routers, and sets aside the
 * inventory entries that are addresses of a managed device or the edges of a network one holds.
 */
export function drawManagedNodes(sources: Sources, draft: Draft): Managed {
  const { devices, gatewayNode } = sources;
  const gearId = new Map<string, string>();
  for (const d of devices) {
    // The gateway may answer SNMP too: then it is the same node, not a second one.
    if (isGatewayDevice(sources, d)) {
      gearId.set(d.ip, gatewayNode);
      markGateway(sources, draft, d);
    } else gearId.set(d.ip, drawDevice(sources, draft, d));
  }
  claimAddresses(sources, draft.placed, gearId);
  const gearOf = new Map(devices.map((d) => [gearId.get(d.ip) as string, d]));
  markSharedGateways(sources, draft.b, gearOf);
  setAsideNetworkEdges(sources, draft.placed, gearId);
  return { gearId, gearOf };
}

/** True when a device routes and does not switch: it is a router, whatever the scan guessed. */
const routesOnly = (d: GearDevice) => !!d.forwarding && !d.bridgePorts && !d.fdb.length;

/**
 * True when a device that switches frames is drawn as a switch whatever the scan guessed: the
 * scan's guess stands only when it names another kind of network gear (an access point, say).
 */
const switchRead = (d: GearDevice, a?: Asset) => switchesFrames(d) && !(a && INFRASTRUCTURE.includes(a.type));

/**
 * What the reading of a managed device says it is, to stand over the scan's guess; undefined when
 * the reading settles nothing. What the device gives about itself comes first, then what it does:
 * routing without switching, or switching frames. `a` is the inventory device the scan found for
 * it, when there is one; `isGateway` says the device is the network's gateway.
 */
function kindRead(d: GearDevice, a?: Asset, isGateway = false): DeviceType | undefined {
  const said = readType(d);
  // The gateway routes for the network: of what it says it is, only a kind that routes stands there.
  if (said !== 'unknown' && (!isGateway || said === 'firewall' || said === 'router')) return said;
  if (routesOnly(d)) return 'router';
  return switchRead(d, a) ? 'switch' : undefined;
}

/** True when a managed device is the gateway, also when it was read on one of its other addresses. */
function isGatewayDevice(sources: Sources, d: GearDevice): boolean {
  const { gatewayIp, isGateway } = sources;
  return isGateway(d.ip, d.mac) || (!!gatewayIp && !!d.addresses?.some((x) => x.ip === gatewayIp));
}

/** Marks the gateway's node with what the reading of the gateway says. */
function markGateway(sources: Sources, draft: Draft, d: GearDevice): void {
  const { gateway, gatewayNode, gatewayIp } = sources;
  const node = draft.b.nodes.find((n) => n.id === gatewayNode);
  if (!node) return;
  Object.assign(node, { managed: true, label: node.label ?? d.sysName, detail: d.sysDescr, identity: d.sysObjectId });
  const { held, self } = sharedGatewayHolder(sources, d);
  if (held) node.sharedGateway = true;
  if (self && node.assetId === gateway?.id) {
    Object.assign(node, { assetId: self.id, ip: gatewayIp });
    draft.placed.add(self.id);
  }
  const kind = kindRead(d, gateway, true);
  if (kind) Object.assign(node, { deviceType: kind, typeRead: true });
}

/**
 * A gateway address routers share is not the device's own: the node is the inventory device on
 * the address the device itself has in that network (`self`), and holds the shared one (`held`)
 * for lookups by address. When several devices list the shared address, the first one read stands.
 */
function sharedGatewayHolder(sources: Sources, d: GearDevice): { held?: Address; self?: Asset } {
  const { gatewayIp, sharedIps, byIpAddr } = sources;
  const held = gatewayIp && sharedIps.has(gatewayIp) ? d.addresses?.find((x) => x.ip === gatewayIp) : undefined;
  const mine = held ? d.addresses?.find((x) => !sharedIps.has(x.ip) && x.prefix === held.prefix && cidrOf(x.ip, x.prefix) === cidrOf(held.ip, held.prefix)) : undefined;
  return { held, self: mine ? byIpAddr.get(mine.ip) : undefined };
}

/** Draws the node of a managed device that is not the gateway, and returns its id. */
function drawDevice(sources: Sources, draft: Draft, d: GearDevice): string {
  const { byMac, byIpAddr } = sources;
  const a = byIpAddr.get(d.ip) ?? (d.mac ? byMac.get(d.mac) : undefined);
  const id = a?.id ?? `gear:${d.ip}`;
  if (a) draft.placed.add(a.id);
  const kind = kindRead(d, a);
  draft.b.node({ id, kind: 'device', assetId: a?.id, ip: d.ip, label: d.sysName, detail: d.sysDescr, identity: d.sysObjectId, deviceType: kind ?? 'switch', typeRead: kind ? true : undefined, managed: true });
  return id;
}

/**
 * Every address of a managed device is the same node: a router or layer 3 switch answers on one
 * address per network, the scan finds each of them, and neighbours announce any of them.
 */
function claimAddresses(sources: Sources, placed: Set<string>, gearId: Map<string, string>): void {
  for (const d of sources.devices) {
    const node = gearId.get(d.ip) as string;
    for (const x of d.addresses ?? []) {
      if (x.ip === '0.0.0.0' || x.ip.startsWith('127.')) continue;
      if (!gearId.has(x.ip)) gearId.set(x.ip, node);
      const other = sources.byIpAddr.get(x.ip);
      if (other) placed.add(other.id);
    }
  }
}

/**
 * A router that holds an address it shares with others says so on its card: which address, by
 * which protocol, and whether the readings show it answering for it.
 */
function markSharedGateways(sources: Sources, b: Builder, gearOf: ReadonlyMap<string, GearDevice>): void {
  const { devices, sharedBy } = sources;
  const holders = new Map<string, number>(); // shared address → how many devices list it
  for (const d of devices) for (const x of d.addresses ?? []) if (sharedBy.has(x.ip)) holders.set(x.ip, (holders.get(x.ip) ?? 0) + 1);
  for (const [id, d] of gearOf) {
    const held = (d.addresses ?? []).flatMap((x) => sharedGateway(sources, d, x, holders));
    const node = b.nodes.find((n) => n.id === id);
    if (node && held.length) node.gateways = held.sort((p, q) => (p.vlan ?? 0) - (q.vlan ?? 0) || ipKey(p.ip) - ipKey(q.ip));
  }
}

/**
 * What a router's card says of one of its addresses, when it is one routers share. With GLBP
 * every router answers, so none is singled out as active; nor is any when the interface is down
 * or when several routers list the address.
 */
function sharedGateway(sources: Sources, d: GearDevice, x: Address, holders: ReadonlyMap<string, number>): SharedGateway[] {
  const protocol = sources.sharedBy.get(x.ip);
  if (!protocol || x.prefix <= 0 || x.prefix >= 32) return [];
  const on = sources.iface(d, x.ifIndex);
  const port = on?.name;
  const vlan = vlanOfInterface(port);
  const active = !x.assumed && protocol !== 'GLBP' && on?.up !== false && holders.get(x.ip) === 1;
  return [{ ip: x.ip, protocol, network: cidrOf(x.ip, x.prefix), ...(vlan !== undefined ? { vlan } : {}), ...(port ? { port } : {}), active }];
}

/**
 * The network and broadcast addresses of a network a managed device holds answer a scan (the
 * device itself replies on them) but are no device: the inventory entries on them are not drawn.
 * An entry with a MAC address of its own is a device whatever its address, and stays.
 */
function setAsideNetworkEdges(sources: Sources, placed: Set<string>, gearId: ReadonlyMap<string, string>): void {
  const { devices, rest, macOfAsset } = sources;
  const edgeAddresses = new Set<number>();
  for (const d of devices) {
    for (const x of d.addresses ?? []) {
      if (!Number.isInteger(x.prefix) || x.prefix <= 0 || x.prefix > 30 || x.ip === '0.0.0.0' || x.ip.startsWith('127.') || ipKey(x.ip) === Number.MAX_SAFE_INTEGER) continue;
      const first = ipKey(cidrOf(x.ip, x.prefix).split('/')[0] as string);
      edgeAddresses.add(first).add(first + 2 ** (32 - x.prefix) - 1);
    }
  }
  for (const a of rest) if (!gearId.has(a.ip) && !macOfAsset(a) && edgeAddresses.has(ipKey(a.ip))) placed.add(a.id);
}

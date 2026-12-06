/**
 * What the devices read over SNMP tell of the devices of the inventory: their own type, system and
 * name, and those their neighbours announced over LLDP or CDP. A scan guesses these from outside;
 * a device that says what it is knows better.
 */
import { readVerdict } from './fingerprint';
import { routesBetweenNetworks } from './gear';
import { neighbourType, switchesFrames } from './topology/classify';
import type { Asset, DeviceType, GearDevice, GearNeighbor } from './types';

/** What a reading tells of one device: only what it knows. */
interface Told {
  type?: DeviceType;
  confidence?: number;
  os?: string;
  osConfidence?: number;
  name?: string;
  /** Why the type is that one. */
  why?: string;
}

const ANNOUNCED: Partial<Record<DeviceType, string>> = { phone: 'a telephone', ap: 'an access point', switch: 'a switch', router: 'a router', firewall: 'a firewall', printer: 'a printer', camera: 'a camera' };

/**
 * What a device read over SNMP tells of itself. A definition that knows it gives its type and
 * system. Else its tables do, for a device the scan typed on little: one that holds a table of
 * learned addresses is a switch, one that routes without one, with addresses in two networks or
 * more, is a router.
 */
function toldByDevice(d: GearDevice, a: Asset): Told {
  const verdict = readVerdict(d);
  const told: Told = { name: ownName(d.sysName, a.ip), os: verdict.os, osConfidence: verdict.osConfidence };
  if (verdict.type !== 'unknown') return { ...told, type: verdict.type, confidence: verdict.typeConfidence, why: verdict.why[0] };
  if (!weak(a.type)) return told;
  if (switchesFrames(d)) return { ...told, type: 'switch', confidence: 0.8, why: 'read over SNMP: it holds a table of the addresses on its ports, as a switch does' };
  if (routesBetweenNetworks(d)) return { ...told, type: 'router', confidence: 0.8, why: 'read over SNMP: it routes between networks' };
  return told;
}

const placeholder = (ip: string) => ip === '0.0.0.0' || ip.startsWith('127.');

/** A type the scan gives when it knows little: what a device says of itself may stand over it on less proof. */
const weak = (type: DeviceType) => type === 'unknown' || type === 'iot';

/** The name a device gave itself, unless it is only its MAC address or its address. */
const ownName = (name: string | undefined, ip: string): string | undefined => (name && name !== ip && !/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(name) ? name : undefined);

/**
 * What a neighbour announced of itself to the device that heard it. A telephone or an access
 * point that declares itself one stands over the type the scan gave. Any other type, declared
 * (a server with a bridge inside declares a bridge) or read from its name and description, only
 * over a type the scan gave on little.
 */
function toldByNeighbour(n: GearNeighbor, a: Asset): Told {
  const name = ownName(n.sysName, a.ip);
  const type = neighbourType(n.sysName, n.sysDescr, n.capabilities);
  const declared = n.capabilities?.some((c) => c === 'telephone' || c === 'wlanAccessPoint') && (type === 'phone' || type === 'ap');
  if (type === 'unknown' || (!declared && !weak(a.type))) return { name };
  const via = n.protocols?.includes('lldp') === false ? 'CDP' : 'LLDP';
  return { name, type, confidence: 0.9, why: `announced itself over ${via} as ${ANNOUNCED[type] ?? `a device of type ${type}`}` };
}

/** The device with what was told of it; the same object when that changes nothing. */
function withTold(a: Asset, told: Told): Asset {
  const type = told.type && told.type !== a.type ? { type: told.type, typeConfidence: told.confidence ?? a.typeConfidence } : {};
  const os = told.os && told.os !== a.os && (told.osConfidence ?? 0) > (a.osConfidence ?? 0) ? { os: told.os, osConfidence: told.osConfidence } : {};
  const name = told.name && !a.hostname ? { hostname: told.name } : {};
  const evidence = told.why && !a.evidence.includes(told.why) ? { evidence: [told.why, ...a.evidence] } : {};
  const changes = { ...type, ...os, ...name, ...evidence };
  if (!Object.keys(changes).length) return a;
  const scanned = a.scanned ?? { type: a.type, typeConfidence: a.typeConfidence, hostname: a.hostname, os: a.os, osConfidence: a.osConfidence, evidence: a.evidence };
  return { ...a, ...changes, scanned };
}

/** A device as the scan alone found it: without what a reading told of it. */
export function asScanned(a: Asset): Asset {
  if (!a.scanned) return a;
  const { scanned, ...rest } = a;
  return { ...rest, ...scanned };
}

/** The MAC addresses a read device has: that of its bridge and those of its interfaces, in lower case. */
const macsOf = (d: GearDevice) => new Set([d.mac, ...d.interfaces.map((i) => i.mac)].flatMap((m) => (m ? [m.toLowerCase()] : [])));

/**
 * True when the inventory device at an address can be the device read there: it has no MAC
 * address, the reading lists none, or the reading lists its own. Else the address has passed to
 * another device since the reading.
 */
function sameDevice(a: Asset, d: GearDevice): boolean {
  const macs = macsOf(d);
  return !a.mac || !macs.size || macs.has(a.mac.toLowerCase());
}

/**
 * What each device read tells of the inventory devices at its addresses, by the id of each. The
 * name goes to the one at the address it was read at. An address two devices list (one that
 * routers share) is left alone.
 */
function readOnes(devices: GearDevice[], byIp: ReadonlyMap<string, Asset>): Map<string, Told> {
  const holders = new Map<string, number>();
  for (const d of devices) for (const ip of ownIps(d)) holders.set(ip, (holders.get(ip) ?? 0) + 1);
  const told = new Map<string, Told>();
  for (const d of devices) {
    for (const ip of ownIps(d)) {
      const a = byIp.get(ip);
      if (!a || holders.get(ip) !== 1 || !sameDevice(a, d)) continue;
      const t = toldByDevice(d, a);
      told.set(a.id, ip === d.ip ? t : { ...t, name: undefined });
    }
  }
  return told;
}

/** The addresses a read device lists as its own, with the one it was read at, loopback apart. */
const ownIps = (d: GearDevice) => new Set([d.ip, ...(d.addresses ?? []).map((x) => x.ip)].filter((ip) => !placeholder(ip)));

/** The inventory device a neighbour is: the one at its management address, else the one with the MAC address it announced. */
const heardOne = (n: GearNeighbor, byIp: ReadonlyMap<string, Asset>, byMac: ReadonlyMap<string, Asset>): Asset | undefined =>
  (n.mgmtIp ? byIp.get(n.mgmtIp) : undefined) ?? byMac.get((n.chassisMac ?? n.portMac ?? '').toLowerCase());

/** The devices by one of their values, the one seen last standing for a value two of them have. */
function latestBy(assets: Asset[], key: (a: Asset) => string | undefined): Map<string, Asset> {
  const by = new Map<string, Asset>();
  for (const a of assets) {
    const k = key(a);
    const kept = k ? by.get(k) : undefined;
    if (k && (!kept || a.lastSeen > kept.lastSeen)) by.set(k, a);
  }
  return by;
}

/**
 * The devices of one network with what its reading tells of them. What a device said of itself
 * over SNMP stands over what it announced to a neighbour, and both over the type the scan gave.
 * A name the scan found is kept. Devices the reading tells nothing of are returned as given.
 */
export function withWhatWasRead(assets: Asset[], devices: GearDevice[]): Asset[] {
  if (!devices.length) return assets;
  const byIp = latestBy(assets, (a) => a.ip);
  const byMac = latestBy(assets, (a) => a.mac?.toLowerCase());
  const told = readOnes(devices, byIp);
  const read = new Set(told.keys());
  for (const n of devices.flatMap((d) => d.neighbors)) {
    const a = heardOne(n, byIp, byMac);
    if (a && !read.has(a.id) && !told.get(a.id)?.type) told.set(a.id, toldByNeighbour(n, a));
  }
  return assets.map((a) => {
    const t = told.get(a.id);
    return t ? withTold(a, t) : a;
  });
}

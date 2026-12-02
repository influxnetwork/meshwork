/** Map builder: who a neighbour that a managed device heard over LLDP or CDP is. */
import { sharedAddressProtocol } from '../../shared-address';
import type { Asset, GearDevice, GearFdbEntry, GearInterface } from '../../types';
import { looksLikeMac } from '../addresses';
import type { GearIndex } from './gear-index';

/** A neighbour as a managed device announced it. */
export type Neighbour = GearDevice['neighbors'][number];

/** What a neighbour heard by a managed device is. */
export interface Identified {
  /** The port it was heard on. */
  port?: GearInterface;
  /** The port it named as its own, unless what it gave there is an address. */
  remotePort?: string;
  /** What the device learned on the port the neighbour was heard on. */
  learnedHere: GearFdbEntry[];
  /** Its MAC address. */
  nMac?: string;
  /** Its device of the inventory. */
  a?: Asset;
  /** Its node, when it is a managed device or the gateway. */
  peer?: string;
}

/** Tells what a neighbour heard by `d` is. */
export type Identify = (d: GearDevice, n: Neighbour) => Identified;

/** The managed device a MAC address or a name belongs to; undefined when two share it. */
interface GearNames {
  gearByMac: ReadonlyMap<string, string | undefined>;
  gearByName: ReadonlyMap<string, string | undefined>;
}

/** A function that tells what each neighbour is, from the lookup tables and the nodes of the managed devices. */
export function neighbourIdentifier(known: GearIndex): Identify {
  const names = gearNames(known);
  return (d, n) => identify(known, names, d, n);
}

/**
 * A neighbour that gives no address the scan knows is still a managed device when it names a
 * MAC address of one (its own or that of a port), or, giving nothing else at all, the name of
 * one. An address or a name that two managed devices share tells neither, nor does an address
 * routers share.
 */
function gearNames(known: GearIndex): GearNames {
  const gearByMac = new Map<string, string | undefined>();
  const gearByName = new Map<string, string | undefined>();
  for (const d of known.devices) {
    const node = known.gearId.get(d.ip) as string;
    for (const mac of new Set([d.mac, ...d.interfaces.map((i) => i.mac)])) {
      if (!mac || /^(00[:-]?){5}00$/.test(mac) || sharedAddressProtocol(mac)) continue;
      gearByMac.set(mac, gearByMac.has(mac) && gearByMac.get(mac) !== node ? undefined : node);
    }
    const name = d.sysName?.toLowerCase();
    if (name) gearByName.set(name, gearByName.has(name) && gearByName.get(name) !== node ? undefined : node);
  }
  return { gearByMac, gearByName };
}

/** What a neighbour heard by `d` is: its port on `d`, the port it named, its address, its device of the inventory and, when it is network gear, its node. */
function identify(known: GearIndex, names: GearNames, d: GearDevice, n: Neighbour): Identified {
  const self = known.gearId.get(d.ip) as string;
  const port = known.iface(d, n.localIfIndex);
  const remotePort = looksLikeMac(n.remotePort) ? undefined : n.remotePort;
  // Neighbours that give no name or address are known by their chassis or port MAC address, or
  // else by the only address the switch learned on that port.
  const learnedHere = port ? d.fdb.filter((f) => f.ifIndex === port.ifIndex) : [];
  const nMac = n.chassisMac ?? n.portMac ?? (!n.sysName && !n.mgmtIp && learnedHere.length === 1 ? learnedHere[0]?.mac : undefined);
  const a = inventoryDevice(known, n, nMac);
  const peer = known.isGateway(n.mgmtIp, nMac, n.sysName) ? known.gatewayNode : gearNode(known, names, n, { nMac, a, self });
  return { port, remotePort, learnedHere, nMac, a, peer };
}

/** The inventory device a neighbour is: by its MAC address, else by its address, else by its name. */
function inventoryDevice(known: GearIndex, n: Neighbour, nMac: string | undefined): Asset | undefined {
  return (
    (nMac ? known.byMac.get(nMac) : undefined) ??
    (n.mgmtIp ? known.byIpAddr.get(n.mgmtIp) : undefined) ??
    (n.sysName ? known.rest.find((x) => x.hostname?.toLowerCase() === n.sysName?.toLowerCase()) : undefined)
  );
}

/** The node of the managed device a neighbour is, when it is one. */
function gearNode(known: GearIndex, names: GearNames, n: Neighbour, who: { nMac?: string; a?: Asset; self: string }): string | undefined {
  const { nMac, a, self } = who;
  // By name only when the neighbour gives nothing else at all, and never the device that heard it.
  const byName = !nMac && !n.mgmtIp && !n.chassisId && n.sysName ? names.gearByName.get(n.sysName.toLowerCase()) : undefined;
  const named = byName !== self ? byName : undefined;
  return (a ? known.gearId.get(a.ip) : undefined) ?? (n.mgmtIp ? known.gearId.get(n.mgmtIp) : undefined) ?? (nMac ? names.gearByMac.get(nMac) : undefined) ?? named;
}

/** Lookup tables of the map builder, built once from the readings of the managed devices and the inventory. */
import { sharedAddressProtocol, type SharedAddressProtocol } from '../../shared-address';
import type { Asset, GearDevice, GearInterface, Network } from '../../types';
import { lower } from '../addresses';

/** What the map of a network with managed devices is drawn from. */
export interface GearInput {
  devices: GearDevice[];
  network: Pick<Network, 'gatewayMac' | 'gatewayIp'>;
  /** The inventory device that is the gateway, when the scan found it. */
  gateway: Asset | undefined;
  /** The id of the node drawn for the gateway. */
  gatewayNode: string;
  /** Every inventory device but the gateway. */
  rest: Asset[];
}

/** Lookup tables built once from the readings and the inventory. No stage writes to them. */
export interface Sources extends Omit<GearInput, 'network'> {
  /** Address → MAC address, as the managed devices resolved it. */
  arpMac: ReadonlyMap<string, string>;
  /** The MAC address of an inventory device: the one the scan saw, else the one a managed device resolved. */
  macOfAsset: (a: Asset) => string | undefined;
  ipOfMac: ReadonlyMap<string, string>;
  /** Addresses several routers share. */
  sharedIps: ReadonlySet<string>;
  /** Shared address → its protocol. */
  sharedBy: ReadonlyMap<string, SharedAddressProtocol>;
  /** Inventory devices other than the gateway, by MAC address and by address. */
  byMac: ReadonlyMap<string, Asset>;
  byIpAddr: ReadonlyMap<string, Asset>;
  /** The interface of a device with that index. */
  iface: (d: GearDevice, ifIndex?: number) => GearInterface | undefined;
  gatewayIp: string | undefined;
  gatewayMac: string | undefined;
  /** True when an address, a MAC address or a name is the gateway's. */
  isGateway: (ip?: string, mac?: string, name?: string) => boolean;
  /** The addresses a managed device holds itself: its own, those of its ports and the one the scan saw. */
  ownMacs: (d: GearDevice) => Set<string>;
}

/** The lookup tables every stage reads, built once from the readings and the inventory. */
export function indexSources(input: GearInput): Sources {
  const { devices, network, gateway, gatewayNode, rest } = input;
  // Switches' own ARP tables fill in addresses the inventory lacks (when the OS hides them).
  const arpMac = new Map<string, string>();
  for (const d of devices) for (const e of d.arp ?? []) if (!arpMac.has(e.ip)) arpMac.set(e.ip, e.mac);
  const macOfAsset = (a: Asset) => lower(a.mac) ?? arpMac.get(a.ip);
  const ipOfMac = new Map([...arpMac].map(([ip, mac]) => [mac, ip]));
  // Addresses several routers share: the router that holds one has a second address in that network.
  const sharedIps = new Set<string>();
  const sharedBy = new Map<string, SharedAddressProtocol>(); // shared address → its protocol
  const shares = (ip: string, mac?: string) => {
    const protocol = sharedAddressProtocol(mac);
    if (!protocol) return;
    sharedIps.add(ip);
    if (!sharedBy.has(ip)) sharedBy.set(ip, protocol);
  };
  for (const [ip, mac] of arpMac) shares(ip, mac);
  for (const a of gateway ? [gateway, ...rest] : rest) shares(a.ip, macOfAsset(a));
  const byMac = new Map<string, Asset>();
  const byIpAddr = new Map<string, Asset>();
  for (const a of rest) {
    const mac = macOfAsset(a);
    if (mac) byMac.set(mac, a);
    byIpAddr.set(a.ip, a);
  }
  const iface = (d: GearDevice, ifIndex?: number): GearInterface | undefined => d.interfaces.find((i) => i.ifIndex === ifIndex);
  const { gatewayIp, gatewayMac, isGateway } = gatewayFacts(network, gateway, arpMac);
  /** The addresses a managed device holds itself: its own, those of its ports and the one the scan saw. */
  const ownMacs = (d: GearDevice): Set<string> => {
    const a = gateway?.ip === d.ip ? gateway : byIpAddr.get(d.ip);
    return new Set([d.mac, ...d.interfaces.map((i) => i.mac), a ? macOfAsset(a) : undefined].map(lower).filter((m): m is string => !!m));
  };
  return { devices, gateway, gatewayNode, rest, arpMac, macOfAsset, ipOfMac, sharedIps, sharedBy, byMac, byIpAddr, iface, gatewayIp, gatewayMac, isGateway, ownMacs };
}

/** The gateway's address and MAC address, and a test of whether an address, a MAC address or a name is the gateway's. */
function gatewayFacts(network: GearInput['network'], gateway: Asset | undefined, arpMac: ReadonlyMap<string, string>): Pick<Sources, 'gatewayIp' | 'gatewayMac' | 'isGateway'> {
  const gatewayIp = gateway?.ip ?? network.gatewayIp;
  const gatewayMac = lower(gateway?.mac) ?? lower(network.gatewayMac) ?? (gatewayIp ? arpMac.get(gatewayIp) : undefined);
  const isGateway = (ip?: string, mac?: string, name?: string) =>
    (!!ip && ip === gatewayIp) ||
    (!!mac && mac === gatewayMac) ||
    (!!name && !!gateway?.hostname && gateway.hostname.toLowerCase() === name.toLowerCase());
  return { gatewayIp, gatewayMac, isGateway };
}

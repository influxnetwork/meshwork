/** Where the DHCP servers that answered are plugged in, from a reading of the network's managed switches. */
import type { DhcpCheckResult, DhcpOfferResult, LocalLink } from '@shared/diagnose';
import { guessServerMac, locateByLldp, locateMac, networkVlans, unknownEdgeMacs, type PortLocation } from '@shared/rogue';
import type { Asset, GearDevice, GearSnapshot, Network } from '@shared/types';
import { inSubnet } from '../node/interfaces';
import type { Inventory } from './inventory';

/** Longest the DHCP test waits for the switches when looking for the servers' ports. */
const LOCATE_TIMEOUT_MS = 30_000;

/** What the search reads and asks. */
export interface LocateDeps {
  inventory: Pick<Inventory, 'networks' | 'gearSnapshot' | 'list'>;
  /** True when the network has an SNMP credential to read with. */
  snmpReady: (networkId: string) => boolean;
  /** Reads a network's managed devices; `only` limits the reading to those addresses. */
  readSnmp: (networkId: string, only?: string[]) => Promise<GearSnapshot>;
  /** The vendor list, for naming the maker of a MAC address. */
  vendors: () => { lookup: (mac: string) => string | undefined };
  /** The MAC address this computer knows for each address it talked to. */
  localArp: () => Promise<Map<string, string>>;
}

type Located = NonNullable<DhcpCheckResult['locate']>;
type DhcpLocation = NonNullable<DhcpOfferResult['location']>;

/** What is known when the servers are looked for. */
interface Search {
  networkId: string;
  link: LocalLink;
  /** The managed devices as read now, and as read before when that reading had any. */
  now: GearDevice[];
  before?: GearDevice[];
  /** Every inventory device, and the MAC addresses of those of this network. */
  all: Asset[];
  members: string[];
  /** MAC addresses accounted for: the devices of the network, this computer, the gateway and, as they are found, the servers. */
  knownMacs: Set<string>;
  /** The MAC address behind an address, as the switches and routers know it, else as this computer does. */
  macFor: (ip: string) => string | undefined;
  gatewayIp?: string;
  gatewayMac?: string;
}

/** What was found about the servers before placing them. */
interface Seen {
  /** Server → the MAC address an earlier scan has for it, trusted because the switches see it now. */
  recorded: Map<DhcpOfferResult, string>;
  /** Server → the switch port it announced itself on over LLDP. */
  announced: Map<DhcpOfferResult, { where: PortLocation; nodeId: string }>;
}

/** Reads the managed devices of a network, the ones known when there are any, and gives up after a while. */
function readWithin(readSnmp: LocateDeps['readSnmp'], networkId: string, known?: string[]): Promise<GearSnapshot> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('the switches took too long to answer')), LOCATE_TIMEOUT_MS);
  });
  return Promise.race([readSnmp(networkId, known?.length ? known : undefined), timeout]).finally(() => clearTimeout(timer));
}

/** Gathers what the search works from: the devices of the network, the MAC address behind each address, and the gateway. */
async function gather(deps: LocateDeps, network: Network, link: LocalLink, read: { now: GearSnapshot; before?: GearSnapshot; offers: DhcpOfferResult[] }): Promise<Search> {
  const { now, before, offers } = read;
  const all = deps.inventory.list();
  const assets = all.filter((a) => a.networkId === network.id);
  const knownMacs = new Set<string>(assets.flatMap((a) => (a.mac ? [a.mac] : [])));
  if (link.mac) knownMacs.add(link.mac);
  // Switches and routers know the MAC behind addresses they talk to; so does this computer.
  const arp = new Map<string, string>();
  for (const d of now.devices) for (const e of d.arp) if (!arp.has(e.ip)) arp.set(e.ip, e.mac);
  const localArp = await deps.localArp().catch(() => new Map<string, string>());
  const macFor = (ip: string) => arp.get(ip) ?? localArp.get(ip);
  // The gateway: the network's, else this computer's.
  const gatewayIp = network.gatewayIp ?? link.gateway;
  const gatewayMac = network.gatewayMac ?? (gatewayIp ? macFor(gatewayIp) ?? offers.find((o) => o.server === gatewayIp)?.mac : undefined);
  if (gatewayMac) knownMacs.add(gatewayMac);
  const members = assets.flatMap((a) => (a.mac ? [a.mac] : []));
  return { networkId: network.id, link, now: now.devices, before: before?.devices, all, members, knownMacs, macFor, gatewayIp, gatewayMac };
}

/** True for the offer of the gateway of the network, by its address or by its MAC address. */
const isGateway = (s: Search, o: DhcpOfferResult) => o.server === s.gatewayIp || (!!s.gatewayMac && o.mac?.toLowerCase() === s.gatewayMac.toLowerCase());

/** Gives each offer the MAC address and the vendor of its server, as far as they can be told, and counts those addresses as known. */
function identify(s: Search, offers: DhcpOfferResult[], vendors: ReturnType<LocateDeps['vendors']>): Seen {
  const learnedNow = new Set(s.now.flatMap((d) => d.fdb.map((f) => f.mac.toLowerCase())));
  const recorded = new Map<DhcpOfferResult, string>();
  const announced = new Map<DhcpOfferResult, { where: PortLocation; nodeId: string }>();
  for (const o of offers) {
    o.mac ??= s.macFor(o.server);
    // A server that announced itself over LLDP to a switch port needs no guessing.
    const lldp = isGateway(s, o) ? undefined : locateByLldp(s.now, o.server, o.mac);
    if (lldp) {
      o.mac ??= lldp.mac;
      announced.set(o, { where: lldp.where, nodeId: lldp.nodeId });
    }
    if (!o.mac) {
      // An earlier scan of the server's own network may have its MAC; trusted only if the switches see it now.
      const mac = s.all.find((a) => a.ip === o.server && a.mac && learnedNow.has(a.mac.toLowerCase()))?.mac;
      if (mac) recorded.set(o, mac);
    }
    const mac = o.mac ?? recorded.get(o);
    if (mac && !o.vendor) o.vendor = vendors.lookup(mac);
    if (mac) s.knownMacs.add(mac);
  }
  return { recorded, announced };
}

/** What placing a server with no known MAC address works from. */
interface Guess {
  /** Addresses at the edge of the network that belong to no known device. */
  unknown: ReturnType<typeof unknownEdgeMacs>;
  hints: Parameters<typeof locateMac>[3];
  /** Servers with no MAC address of their own, recorded or announced. */
  unseen: number;
  vendors: ReturnType<LocateDeps['vendors']>;
}

/** Where one server is: on the port it announced itself on, on the port its MAC address was learned, or on a likely one. */
function locationOf(o: DhcpOfferResult, s: Search, seen: Seen, guess: Guess): DhcpLocation {
  const { unknown, hints } = guess;
  const lldp = seen.announced.get(o);
  if (lldp) return { networkId: s.networkId, mac: o.mac, confidence: 'announced', where: lldp.where, nodeId: lldp.nodeId };
  const found = o.mac ?? seen.recorded.get(o);
  if (found) {
    return {
      networkId: s.networkId,
      mac: found,
      confidence: o.mac ? 'exact' : 'recorded',
      where: locateMac(s.now, found, s.gatewayMac, hints),
    };
  }
  // The guess fits only one server: with several unknown servers there is no telling them apart.
  const mac = guess.unseen === 1 ? guessServerMac(unknown) : undefined;
  if (mac && !o.vendor) o.vendor = guess.vendors.lookup(mac);
  return mac
    ? { networkId: s.networkId, mac, confidence: 'likely', where: locateMac(s.now, mac, s.gatewayMac, hints) }
    : { networkId: s.networkId, unknownCount: unknown.fresh.length + unknown.rest.length };
}

/** Writes on each offer, but the gateway's, where its server is. */
function place(s: Search, offers: DhcpOfferResult[], seen: Seen, vendors: ReturnType<LocateDeps['vendors']>): void {
  const unknown = unknownEdgeMacs(s.now, s.knownMacs, s.before, s.gatewayMac);
  const hints = { vlans: networkVlans(s.now, s.link.mac, s.gatewayMac, s.members), before: s.before };
  const unseen = offers.filter((o) => !o.mac && !seen.recorded.has(o) && !seen.announced.has(o) && !isGateway(s, o)).length;
  for (const o of offers) {
    if (!isGateway(s, o)) o.location = locationOf(o, s, seen, { unknown, hints, unseen, vendors });
  }
}

/** Finds which switch port each offering server is on, from a fresh reading of the network's managed switches. */
export async function locateServers(deps: LocateDeps, offers: DhcpOfferResult[], link: LocalLink): Promise<Located> {
  const { inventory, readSnmp, snmpReady } = deps;
  // The inventory network this computer is on; one with SNMP set up wins when several match.
  const here = inventory
    .networks()
    .filter((n) => (link.gateway && n.gatewayIp === link.gateway) || (link.address && inSubnet(link.address, n.cidr)));
  if (!here.length) return { status: 'no-scan' };
  const network = here.find((n) => snmpReady(n.id));
  if (!network) return { status: 'no-snmp', networkId: here[0]?.id };
  const stored = inventory.gearSnapshot(network.id);
  // An empty earlier reading says nothing about which addresses are new.
  const before = stored?.devices.length ? stored : undefined;
  const now = await readWithin(readSnmp, network.id, before?.devices.map((d) => d.ip));
  if (!now.devices.length) return { status: 'no-answer', networkId: network.id };
  // Routers and firewalls with built-in ports often answer without saying which device is on which port.
  if (!now.devices.some((d) => d.fdb.length || d.neighbors.length)) return { status: 'no-table', networkId: network.id, gear: now.devices.map((d) => d.sysName ?? d.ip) };

  const search = await gather(deps, network, link, { now, before, offers });
  const vendors = deps.vendors();
  place(search, offers, identify(search, offers, vendors), vendors);
  return { status: 'done', networkId: network.id, switches: now.devices.length, macsFilled: now.macsFilled };
}

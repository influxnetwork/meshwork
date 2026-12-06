/** The neighbours a managed device heard over LLDP and CDP, and the duplex of its ports. */
import type { GearFdbEntry, GearInterface, GearNeighbor, LldpCapability } from '@shared/types';
import { OID } from './oids';
import type { Ports } from './ports';
import { column, duplexOf, macOf, num, suffix, text } from './values';
import type { GearWalks } from './walks';

/** lldpRemSysCapEnabled bits, most significant first (BITS encoding). */
const LLDP_CAPABILITIES: readonly LldpCapability[] = ['other', 'repeater', 'bridge', 'wlanAccessPoint', 'router', 'telephone', 'docsis', 'station'];

/** The word each capability is written with by switches that give capabilities as text, in the order of the bits. */
const LLDP_CAPABILITY_WORDS: readonly RegExp[] = [/\bother\b/, /\brepeater\b/, /\bbridge\b/, /\bwlan\b|\baccess ?point\b/, /\brouter\b/, /\btelephone\b/, /\bdocsis\b/, /\bstation\b/];

/**
 * The words of a capability value written out as text ("Bridge Router "), lower case; undefined
 * for a bitmap. A bitmap is one or two bytes, so only a longer value made of printable characters
 * alone is taken as text.
 */
function capabilityWords(v: Buffer): string | undefined {
  if (v.length <= 2 || !v.every((byte) => byte >= 0x20 && byte <= 0x7e)) return undefined;
  return v.toString('latin1').toLowerCase();
}

/** Whether any neighbour's capabilities, supported or enabled, are written out as words. */
const writesCapabilitiesAsWords = (rows: Map<string, Row>) =>
  [...rows.values()].some((cols) => [11, 12].some((col) => Buffer.isBuffer(cols.get(col)) && capabilityWords(cols.get(col) as Buffer) !== undefined));

/**
 * Capabilities a neighbour announces over LLDP, from the bitmap or from the words some switches
 * give in its place; undefined when the value holds none. `asWords` says the switch writes words
 * for other neighbours: a value too short to tell apart from a bitmap is then read as words too,
 * so a lone space means no capabilities.
 */
function lldpCapabilities(v: unknown, asWords: boolean): LldpCapability[] | undefined {
  if (!Buffer.isBuffer(v) || !v.length) return undefined;
  const words = capabilityWords(v) ?? (asWords ? v.toString('latin1').toLowerCase() : undefined);
  const first = v[0] as number;
  const set = LLDP_CAPABILITIES.filter((_, i) => (words === undefined ? first & (0x80 >> i) : LLDP_CAPABILITY_WORDS[i]?.test(words)));
  return set.length ? set : undefined;
}

/**
 * CDP capability bits (cdpCacheCapabilities) and the LLDP capability each one means. Source-route
 * bridging (0x04) is left out: routers announce it, so it does not mean the device is a switch.
 */
const CDP_CAPABILITIES: readonly [number, LldpCapability][] = [
  [0x80, 'telephone'],
  [0x01, 'router'],
  [0x02, 'bridge'], // transparent bridge
  [0x08, 'bridge'], // switch
  [0x40, 'repeater'],
  [0x10, 'station'], // host
];

/** LLDP capabilities for a CDP capability value (four bytes, big-endian); undefined when none apply. */
function cdpCapabilities(v: unknown): LldpCapability[] | undefined {
  const bits = Buffer.isBuffer(v) && v.length === 4 ? v.readUInt32BE(0) : num(v);
  if (bits === undefined) return undefined;
  const set = [...new Set(CDP_CAPABILITIES.filter(([bit]) => bits & bit).map(([, cap]) => cap))];
  return set.length ? set : undefined;
}

/** Port name for matching long and short forms alike: "GigabitEthernet0/1" and "Gi0/1" both become "gi0/1". */
const portKey = (name?: string) => name?.toLowerCase().replace(/^([a-z]{2})[a-z-]*\s*(?=\d)/, '$1') || undefined;

/** Host name for matching: lower case, without the domain or a trailing "(serial)" CDP adds. */
const hostKey = (name?: string) => name?.replace(/\(.*\)$/, '').split('.')[0]?.toLowerCase() || undefined;

/** The columns of one row of a table, by column number. */
type Row = Map<number, unknown>;

/**
 * The rows of the LLDP remote table. It is indexed by time mark, local port number and entry; some
 * switches (TP-Link) leave the time mark out, so indexes are read from the end.
 */
function lldpRows(w: GearWalks): Map<string, Row> {
  const remote = new Map<string, Row>();
  for (const vb of w.lldpRem) {
    const idx = suffix(vb.oid, OID.lldpRem);
    if (!idx || idx.length < 3) continue;
    const col = idx[0] as number;
    const key = idx.slice(-2).join('.');
    if (!remote.has(key)) remote.set(key, new Map());
    remote.get(key)?.set(col, vb.value);
  }
  return remote;
}

/** The management address each LLDP neighbour announces, by local port and entry. */
function lldpAddresses(w: GearWalks): Map<string, string> {
  const mgmt = new Map<string, string>();
  for (const vb of w.lldpRemManAddr) {
    const idx = suffix(vb.oid, OID.lldpRemManAddr);
    // [timeMark.]localPort.remIndex.addrSubtype.addrLen.addr…; an IPv4 address (subtype 1, length 4)
    // ends the index, so it is read from the end.
    if (!idx || idx.length < 8) continue;
    const tail = idx.slice(-6);
    if (tail[0] !== 1 || tail[1] !== 4) continue;
    const key = `${idx.at(-8)}.${idx.at(-7)}`;
    if (!mgmt.has(key)) mgmt.set(key, tail.slice(2).join('.'));
  }
  return mgmt;
}

/** What the port a neighbour was heard on is found with. */
interface LocalPorts {
  ports: Ports;
  fdb: GearFdbEntry[];
  /** The interface of an LLDP local port number. */
  localPortToIf: (portNum: number) => GearInterface | undefined;
}

/** How the neighbour names its own port. Port ids given as a MAC or network address say nothing useful; the port description does. */
const remotePortOf = (cols: Row) => ([3, 4].includes(num(cols.get(6)) ?? 0) ? undefined : text(cols.get(7))) ?? text(cols.get(8));

/** What one LLDP neighbour is read with besides its row. */
interface LldpContext {
  local: LocalPorts;
  mgmtIp?: string;
  /** The switch writes capabilities as words. */
  capabilitiesAsWords: boolean;
}

/** One LLDP neighbour, from its row. */
function lldpNeighbour(key: string, cols: Row, { local, mgmtIp, capabilitiesAsWords }: LldpContext): GearNeighbor {
  const localPortNum = Number(key.split('.')[0]);
  const chassisMac = num(cols.get(4)) === 4 ? macOf(cols.get(5)) : undefined;
  const portMac = num(cols.get(6)) === 3 ? macOf(cols.get(7)) : undefined;
  // A table that names no local port (port number 0): the port where the neighbour's address was learned.
  const learnedOn = localPortNum ? undefined : local.fdb.find((f) => f.ifIndex !== undefined && (f.mac === chassisMac || f.mac === portMac))?.ifIndex;
  const port = local.localPortToIf(localPortNum) ?? (learnedOn !== undefined ? local.ports.byIndex.get(learnedOn) : undefined);
  return {
    localIfIndex: port?.ifIndex,
    localPort: port?.name ?? `port ${localPortNum}`,
    chassisMac,
    chassisId: chassisMac ?? text(cols.get(5)),
    portMac,
    remotePort: remotePortOf(cols),
    sysName: text(cols.get(9)),
    sysDescr: text(cols.get(10)),
    mgmtIp,
    capabilities: lldpCapabilities(cols.get(12), capabilitiesAsWords),
    protocols: ['lldp'],
  };
}

/** LLDP neighbours. */
export function readLldp(w: GearWalks, ports: Ports, fdb: GearFdbEntry[]): GearNeighbor[] {
  const { byName, byIndex, bridge } = ports;
  const localIds = column(w.lldpLocPortId, OID.lldpLocPortId);
  const localPortToIf = (portNum: number): GearInterface | undefined => {
    const id = text(localIds.get(String(portNum)))?.toLowerCase();
    return (id ? byName.get(id) : undefined) ?? byIndex.get(portNum) ?? byIndex.get(bridge.get(portNum) ?? -1);
  };
  const mgmt = lldpAddresses(w);
  const neighbors: GearNeighbor[] = [];
  const rows = lldpRows(w);
  const capabilitiesAsWords = writesCapabilitiesAsWords(rows);
  for (const [key, cols] of rows) neighbors.push(lldpNeighbour(key, cols, { local: { ports, fdb, localPortToIf }, mgmtIp: mgmt.get(key), capabilitiesAsWords }));
  return neighbors;
}

/** The rows of the CDP cache, by interface and entry. */
function cdpRows(w: GearWalks): Map<string, Row> {
  const rows = new Map<string, Row>();
  for (const vb of w.cdpCache ?? []) {
    const idx = suffix(vb.oid, OID.cdpCache);
    if (!idx || idx.length !== 3) continue;
    const key = `${idx[1]}.${idx[2]}`;
    if (!rows.has(key)) rows.set(key, new Map());
    rows.get(key)?.set(idx[0] as number, vb.value);
  }
  return rows;
}

/** One CDP neighbour, from its row. */
function cdpNeighbour(key: string, cols: Row, ports: Ports): GearNeighbor {
  const ifIndex = Number(key.split('.')[0]);
  const local = ports.byIndex.get(ifIndex);
  const addr = cols.get(4);
  const mgmtIp = num(cols.get(3)) === 1 && Buffer.isBuffer(addr) && addr.length === 4 ? [...addr].join('.') : undefined;
  const sysName = text(cols.get(6))?.replace(/\(.*\)$/, '') || undefined;
  return {
    localIfIndex: local?.ifIndex ?? ifIndex,
    localPort: local?.name ?? `if${ifIndex}`,
    chassisId: sysName,
    remotePort: text(cols.get(7)),
    sysName,
    sysDescr: text(cols.get(5)),
    mgmtIp,
    capabilities: cdpCapabilities(cols.get(9)),
    platform: text(cols.get(8)),
    nativeVlan: num(cols.get(11)) || undefined,
    duplex: duplexOf(cols.get(12)),
    protocols: ['cdp'],
  };
}

/** The neighbour heard over LLDP alone on the same port that is the device CDP heard: same address or host name. */
function sameOverLldp(neighbors: GearNeighbor[], heard: GearNeighbor): GearNeighbor | undefined {
  const { mgmtIp, sysName } = heard;
  const candidates = neighbors.filter(
    (n) =>
      n.localIfIndex === heard.localIfIndex &&
      n.protocols?.length === 1 &&
      n.protocols[0] === 'lldp' &&
      ((!!mgmtIp && n.mgmtIp === mgmtIp) || (!!hostKey(sysName) && hostKey(n.sysName) === hostKey(sysName))),
  );
  // A device that announces itself over LLDP once per subinterface is joined on its physical port.
  return candidates.find((n) => portKey(n.remotePort) === portKey(heard.remotePort)) ?? candidates[0];
}

/** Adds to a neighbour heard over LLDP what CDP says of the same device. */
function addCdp(same: GearNeighbor, heard: GearNeighbor): void {
  same.protocols = ['lldp', 'cdp'];
  same.platform ??= heard.platform;
  same.nativeVlan ??= heard.nativeVlan;
  same.duplex ??= heard.duplex;
  same.mgmtIp ??= heard.mgmtIp;
  same.sysName ??= heard.sysName;
  // Both protocols describe the same device; some announce only part of their roles over LLDP.
  const capabilities = LLDP_CAPABILITIES.filter((c) => same.capabilities?.includes(c) || heard.capabilities?.includes(c));
  same.capabilities = capabilities.length ? capabilities : undefined;
}

/**
 * CDP neighbours, added to those heard over LLDP. A device heard on both protocols on the same port
 * stays one neighbour: LLDP's reading is kept and CDP adds platform, native VLAN and duplex.
 */
export function joinCdp(w: GearWalks, ports: Ports, neighbors: GearNeighbor[]): void {
  for (const [key, cols] of cdpRows(w)) {
    const heard = cdpNeighbour(key, cols, ports);
    const same = sameOverLldp(neighbors, heard);
    if (same) addCdp(same, heard);
    else neighbors.push(heard);
  }
}

/** The duplex each port runs at. */
export function readDuplex(w: GearWalks, { byIndex }: Ports): void {
  for (const [k, v] of column(w.dot3Duplex ?? [], OID.dot3Duplex)) {
    const iface = byIndex.get(Number(k));
    const duplex = duplexOf(v);
    if (iface && duplex) iface.duplex = duplex;
  }
}

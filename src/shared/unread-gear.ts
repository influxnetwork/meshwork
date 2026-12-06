/**
 * Network equipment that was asked over SNMP and gave no answer, although a device that was read
 * heard it as a neighbour. Such a device may answer another credential, or none: the Map says how
 * many there are and offers the other credentials.
 */
import type { GearDevice, GearNeighbor } from './types';

/** A piece of network equipment heard by a read device, asked and not read. */
export interface UnreadGear {
  name?: string;
  ip: string;
}

/** A name without its domain, in lower case: devices announce "sw1.example.net" and report "sw1". */
const bare = (name: string) => (name.split('.')[0] ?? name).toLowerCase();

/** True when the neighbour says it is network equipment: a switch, a router or an access point, and not a telephone. */
function isEquipment(n: GearNeighbor): boolean {
  const said = n.capabilities ?? [];
  if (said.includes('telephone')) return false;
  return said.includes('bridge') || said.includes('router') || said.includes('wlanAccessPoint');
}

/**
 * The network equipment announced to the read devices, over LLDP or CDP, that is not among them
 * although its management address is one of those `asked`, each counted once. A neighbour is among
 * the read devices when one of them holds its management address, its chassis address or its name.
 * Left out: neighbours that announce no capabilities, as nothing says they are equipment, and
 * neighbours at an address that was not asked, such as one in a network that was not scanned.
 */
export function unreadGear(devices: GearDevice[], asked: ReadonlySet<string>): UnreadGear[] {
  const ips = new Set(devices.flatMap((d) => [d.ip, ...(d.addresses ?? []).map((a) => a.ip)]));
  const macs = new Set(devices.flatMap((d) => (d.mac ? [d.mac] : [])));
  const names = new Set(devices.flatMap((d) => (d.sysName ? [bare(d.sysName)] : [])));
  const wasRead = (n: GearNeighbor) =>
    (!!n.mgmtIp && ips.has(n.mgmtIp)) || (!!n.chassisMac && macs.has(n.chassisMac)) || (!!n.sysName && names.has(bare(n.sysName)));
  const found = new Map<string, UnreadGear>();
  for (const n of devices.flatMap((d) => d.neighbors)) {
    const ip = n.mgmtIp;
    if (!ip || !asked.has(ip) || !isEquipment(n) || wasRead(n) || found.has(ip)) continue;
    found.set(ip, { name: n.sysName, ip });
  }
  return [...found.values()];
}

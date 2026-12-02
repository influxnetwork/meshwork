/**
 * Pure decoding of SNMP table walks into a managed device's ports, LLDP neighbours, learned MAC
 * addresses and PoE state. Inputs are the raw varbinds of each walk (OID and value); values may be
 * numbers, bigints, strings or byte buffers, as SNMP libraries return them. Each table has its
 * module under `snmp-tables`; this one puts a device together from them.
 */
import type { GearDevice } from '@shared/types';
import { readFdb } from './snmp-tables/fdb';
import { readAddresses, readArp, readDefaultRoute } from './snmp-tables/ip';
import { joinCdp, readDuplex, readLldp } from './snmp-tables/neighbours';
import { OID } from './snmp-tables/oids';
import { readPoe } from './snmp-tables/poe';
import { readPorts, readStp } from './snmp-tables/ports';
import { macOf, num, scalar, text } from './snmp-tables/values';
import { readVlans } from './snmp-tables/vlans';
import type { GearWalks } from './snmp-tables/walks';

export { OID } from './snmp-tables/oids';
export { suffix, num, text, macOf, portList, prefixOf, type Varbind } from './snmp-tables/values';
export type { GearWalks } from './snmp-tables/walks';
export { rate, missedTraffic, advanceTraffic, type CounterReading, type DeviceTraffic } from './snmp-tables/traffic';

/** The device a set of walks describes. The tables are read in this order: each writes on the ports what it knows of them. */
export function parseGear(ip: string, w: GearWalks): GearDevice {
  const ports = readPorts(w);
  readStp(w, ports);
  const fdb = readFdb(w, ports);
  const neighbors = readLldp(w, ports, fdb);
  joinCdp(w, ports, neighbors);
  readDuplex(w, ports);
  const { budget, used } = readPoe(w, ports);
  const arp = readArp(w);
  const addresses = readAddresses(w);
  const vlans = readVlans(w, ports);
  const defaultRoute = readDefaultRoute(w);
  const forwarding = num(scalar(w.system, OID.ipForwarding));
  const uptime = num(scalar(w.system, OID.sysUpTime));
  const objectId = scalar(w.system, OID.sysObjectId);
  return {
    ip,
    sysName: text(scalar(w.system, OID.sysName)),
    sysDescr: text(scalar(w.system, OID.sysDescr)),
    sysObjectId: typeof objectId === 'string' ? objectId : undefined,
    uptimeSec: uptime !== undefined ? Math.round(uptime / 100) : undefined,
    mac: macOf(scalar(w.system, OID.baseBridgeAddress)),
    interfaces: ports.interfaces,
    neighbors,
    fdb,
    arp,
    vlans: vlans.length ? vlans : undefined,
    addresses,
    forwarding: forwarding === undefined ? undefined : forwarding === 1,
    bridgePorts: ports.bridge.size || undefined,
    defaultRoute,
    poe: budget !== undefined || used !== undefined ? { budgetW: budget, usedW: used } : undefined,
    stpPriority: num(scalar(w.system, OID.stpPriority)),
  };
}

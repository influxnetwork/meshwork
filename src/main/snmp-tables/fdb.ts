/** The MAC addresses a managed device learned on its ports. */
import type { GearFdbEntry } from '@shared/types';
import { OID } from './oids';
import type { Ports } from './ports';
import { column, macFromIndex, num } from './values';
import type { GearWalks } from './walks';

/** True for an entry the switch learned: its own and static addresses are skipped. An entry with no status counts. */
const learned = (status: number | undefined) => status === undefined || status === 3;

/** The 802.1Q table: each address once per VLAN. */
function fromQTable(w: GearWalks, ports: Ports): GearFdbEntry[] {
  const fdb: GearFdbEntry[] = [];
  const seenMac = new Set<string>();
  const qStatus = column(w.qFdbStatus, OID.qFdbStatus);
  for (const [k, v] of column(w.qFdbPort, OID.qFdbPort)) {
    const parts = k.split('.').map(Number);
    const mac = macFromIndex(parts.slice(1));
    const port = num(v);
    if (!mac || !port || !learned(num(qStatus.get(k)))) continue;
    const key = `${mac}|${parts[0]}`;
    if (seenMac.has(key)) continue;
    seenMac.add(key);
    fdb.push({ mac, ifIndex: ports.portToIf(port), vlan: parts[0] });
  }
  return fdb;
}

/** The older bridge table, which knows no VLANs. */
function fromBridgeTable(w: GearWalks, ports: Ports): GearFdbEntry[] {
  const fdb: GearFdbEntry[] = [];
  const dStatus = column(w.dot1dFdbStatus, OID.dot1dFdbStatus);
  for (const [k, v] of column(w.dot1dFdbPort, OID.dot1dFdbPort)) {
    const mac = macFromIndex(k.split('.').map(Number));
    const port = num(v);
    if (!mac || !port || !learned(num(dStatus.get(k)))) continue;
    fdb.push({ mac, ifIndex: ports.portToIf(port) });
  }
  return fdb;
}

/** Learned MAC addresses: the 802.1Q table first, the older bridge table otherwise. */
export function readFdb(w: GearWalks, ports: Ports): GearFdbEntry[] {
  const fdb = fromQTable(w, ports);
  return fdb.length ? fdb : fromBridgeTable(w, ports);
}

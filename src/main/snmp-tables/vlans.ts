/** The VLANs of a managed device and the membership of its ports. */
import type { GearInterface } from '@shared/types';
import { OID } from './oids';
import type { Ports } from './ports';
import { column, num, portList, suffix, text, type Varbind } from './values';
import type { GearWalks } from './walks';

/** What is read of the VLANs as the tables go by. */
interface Vlans {
  ids: Set<number>;
  /** VLAN → name, by the VLAN number as text. */
  names: Map<string, unknown>;
}

/**
 * Values of a table by the last part of their index. Classic tables are keyed by VLAN or port; the
 * IEEE ones by component then VLAN or port, so the last index part is the VLAN or port in both.
 */
function lastIndex(walk: Varbind[], base: string): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const vb of walk) {
    const last = suffix(vb.oid, base)?.at(-1);
    if (last !== undefined && !out.has(String(last))) out.set(String(last), vb.value);
  }
  return out;
}

/**
 * The ports of each VLAN, per kind of membership. Port lists are bitmaps of bridge ports (first
 * octet's high bit is port 1). The configured table is preferred; some switches publish only the
 * current one (indexed by time mark and VLAN).
 */
function portLists(w: GearWalks, ports: Ports, ids: Set<number>): { egress: Map<number, number[]>; untagged: Map<number, number[]> } {
  const egress = new Map<number, number[]>();
  const untagged = new Map<number, number[]>();
  const readLists = (walk: Varbind[], base: string, into: Map<number, number[]>) => {
    for (const vb of walk) {
      const idx = suffix(vb.oid, base);
      const vlan = idx?.at(-1);
      if (vlan === undefined || into.has(vlan)) continue;
      into.set(vlan, portList(vb.value).map((p) => ports.portToIf(p)).filter((x): x is number => x !== undefined));
      ids.add(vlan);
    }
  };
  readLists(w.vlanStaticEgress, OID.vlanStaticEgress, egress);
  readLists(w.vlanStaticUntagged, OID.vlanStaticUntagged, untagged);
  readLists(w.vlanCurrentEgress, OID.vlanCurrentEgress, egress);
  readLists(w.vlanCurrentUntagged, OID.vlanCurrentUntagged, untagged);
  readLists(w.ieeeVlanStaticEgress ?? [], OID.ieeeVlanStaticEgress, egress);
  readLists(w.ieeeVlanStaticUntagged ?? [], OID.ieeeVlanStaticUntagged, untagged);
  return { egress, untagged };
}

/** The untagged VLAN of each port. */
function readPvids(w: GearWalks, ports: Ports, ids: Set<number>): void {
  const classicPvids = column(w.pvid, OID.pvid);
  const pvids = classicPvids.size ? classicPvids : lastIndex(w.ieeePvid ?? [], OID.ieeePvid);
  for (const [k, v] of pvids) {
    const iface = ports.byIndex.get(ports.portToIf(Number(k)) ?? -1);
    const vlan = num(v);
    if (iface && vlan) {
      iface.pvid = vlan;
      ids.add(vlan);
    }
  }
}

/** The VLANs each port carries tagged: those it is a member of, but for the untagged ones and its own. */
function readTagged(byIndex: Map<number, GearInterface>, egress: Map<number, number[]>, untagged: Map<number, number[]>): void {
  for (const [vlan, members] of egress) {
    const plain = new Set(untagged.get(vlan) ?? []);
    for (const ifIndex of members) {
      const iface = byIndex.get(ifIndex);
      if (!iface || plain.has(ifIndex) || iface.pvid === vlan) continue;
      iface.tagged = [...(iface.tagged ?? []), vlan].sort((a, b) => a - b);
    }
  }
}

/** The VLANs each Cisco trunk port allows, among those that exist on the switch, which leaves out the unused rest of "allow all". */
function ciscoAllowed(w: GearWalks, ids: Set<number>): Map<number, Set<number>> {
  const allowed = new Map<number, Set<number>>();
  const bitmaps: [string, number][] = [
    [OID.ciscoTrunkVlans1k, 0],
    [OID.ciscoTrunkVlans2k, 1024],
    [OID.ciscoTrunkVlans3k, 2048],
    [OID.ciscoTrunkVlans4k, 3072],
  ];
  for (const vb of w.ciscoTrunkVlans ?? []) {
    const [base, offset] = bitmaps.find(([b]) => suffix(vb.oid, b)) ?? [];
    const ifIndex = base ? suffix(vb.oid, base)?.at(-1) : undefined;
    if (ifIndex === undefined || offset === undefined || !Buffer.isBuffer(vb.value)) continue;
    const set = allowed.get(ifIndex) ?? new Set<number>();
    vb.value.forEach((byte, i) => {
      for (let b = 0; b < 8; b++) if (byte & (0x80 >> b) && ids.has(offset + i * 8 + b)) set.add(offset + i * 8 + b);
    });
    allowed.set(ifIndex, set);
  }
  return allowed;
}

/** The native VLAN and the tagged VLANs of each Cisco port that is trunking. */
function ciscoTrunks(w: GearWalks, interfaces: GearInterface[], allowed: Map<number, Set<number>>): void {
  const trunking = column(w.ciscoTrunkStatus ?? [], OID.ciscoTrunkStatus);
  const natives = column(w.ciscoTrunkNative ?? [], OID.ciscoTrunkNative);
  for (const iface of interfaces) {
    if (num(trunking.get(String(iface.ifIndex))) !== 1) continue;
    const native = num(natives.get(String(iface.ifIndex)));
    if (native) iface.pvid = native;
    const tagged = [...(allowed.get(iface.ifIndex) ?? [])].filter((v) => v !== native).sort((a, b) => a - b);
    if (tagged.length) iface.tagged = tagged;
  }
}

/**
 * Cisco switches without 802.1Q tables: VLANs from VTP, trunks from the trunk port table, access
 * ports from VLAN membership. The legacy VLANs 1002-1005 every Cisco switch lists are left out.
 */
function readCisco(w: GearWalks, ports: Ports, vlans: Vlans): void {
  for (const [k, v] of lastIndex(w.ciscoVlanName ?? [], OID.ciscoVlanName)) {
    const id = Number(k);
    if (id >= 1002 && id <= 1005) continue;
    vlans.ids.add(id);
    vlans.names.set(k, v);
  }
  ciscoTrunks(w, ports.interfaces, ciscoAllowed(w, vlans.ids));
  for (const [k, v] of column(w.ciscoAccessVlan ?? [], OID.ciscoAccessVlan)) {
    const iface = ports.byIndex.get(Number(k));
    const vlan = num(v);
    if (iface && vlan && iface.pvid === undefined) iface.pvid = vlan;
  }
}

/** The VLANs of the device, in order, each with its name; and on each port, its untagged VLAN and the ones it carries tagged. */
export function readVlans(w: GearWalks, ports: Ports): { id: number; name?: string }[] {
  const ids = new Set<number>();
  const { egress, untagged } = portLists(w, ports, ids);
  const classicNames = column(w.vlanStaticName, OID.vlanStaticName);
  const names = classicNames.size ? classicNames : lastIndex(w.ieeeVlanStaticName ?? [], OID.ieeeVlanStaticName);
  for (const k of names.keys()) ids.add(Number(k));
  readPvids(w, ports, ids);
  readTagged(ports.byIndex, egress, untagged);
  if (!ids.size && w.ciscoVlanName?.length) readCisco(w, ports, { ids, names });
  return [...ids].sort((a, b) => a - b).map((id) => ({ id, name: text(names.get(String(id))) }));
}

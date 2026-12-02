/** Reading one LLDP frame: a row of type-length-value fields, some of them defined by an organisation. */
import { compact, ipv4Text, macText, text, u16, u32, u8 } from './bytes';
import type { AnnouncedKind, Announcement } from './types';

function lldpKind(caps: number | undefined): AnnouncedKind {
  if (caps === undefined) return 'unknown';
  if (caps & 0x20) return 'phone';
  // Repeater, bridge, access point, router or cable modem.
  if (caps & 0x5e) return 'network';
  return caps & 0x80 ? 'endpoint' : 'unknown';
}

/**
 * A chassis or port identifier: one subtype byte, then a hardware address, a network address
 * (family byte, then the address) or text.
 */
function lldpId(v: Uint8Array, macSubtype: number, networkSubtype: number): string | undefined {
  const subtype = u8(v, 0);
  const rest = v.subarray(1);
  if (subtype === macSubtype && rest.length === 6) return macText(rest);
  if (subtype === networkSubtype) return u8(rest, 0) === 1 && rest.length === 5 ? ipv4Text(rest.subarray(1)) : undefined;
  return text(rest);
}

/** What the fields of one frame have said so far. */
interface LldpRead {
  a: Partial<Announcement>;
  portId?: string;
  /** True when the port identifier is an address or a bare number, which says less than the port's description. */
  portIsAddress: boolean;
  portDescription?: string;
  caps?: number;
}

/** The fields an organisation defines, by its code and the subtype of the field. */
const ORGANISATION_FIELDS = new Map<number, (a: Partial<Announcement>, v: Uint8Array) => void>([
  // IEEE 802.1: the VLAN of the port.
  [
    0x0080c201,
    (a, v) => {
      if (v.length >= 6 && u16(v, 4) > 0) a.vlan = u16(v, 4);
    },
  ],
  // Voice policy: one "unknown" bit, two flag bits, then the 12-bit VLAN.
  [
    0x0012bb02,
    (a, v) => {
      if (v.length < 8 || u8(v, 4) !== 1) return;
      const policy = (u8(v, 5) << 16) | u16(v, 6);
      const vlan = (policy >> 9) & 0xfff;
      if (!(policy & 0x800000) && vlan > 0 && vlan < 4095) a.voiceVlan = vlan;
    },
  ],
  // Sent by power sourcing equipment (type 0), in tenths of a watt.
  [
    0x0012bb04,
    (a, v) => {
      if (v.length >= 7 && u8(v, 4) >> 6 === 0 && u16(v, 5) > 0) a.poeMilliwatts = u16(v, 5) * 100;
    },
  ],
  // Power allocated by the sourcing side, in tenths of a watt.
  [
    0x00120f02,
    (a, v) => {
      if (v.length >= 12 && u8(v, 4) & 0x01 && u16(v, 10) > 0) a.poeMilliwatts ??= u16(v, 10) * 100;
    },
  ],
]);

/** What each type of field adds to what was read. */
const FIELDS = new Map<number, (r: LldpRead, v: Uint8Array) => void>([
  [
    1,
    (r, v) => {
      if (v.length > 1) r.a.chassis = lldpId(v, 4, 5);
    },
  ],
  [
    2,
    (r, v) => {
      if (v.length <= 1) return;
      r.portId = lldpId(v, 3, 4);
      r.portIsAddress = u8(v, 0) === 3 || u8(v, 0) === 4 || /^\d+$/.test(r.portId ?? '');
    },
  ],
  [4, (r, v) => void (r.portDescription = text(v))],
  [5, (r, v) => void (r.a.name = text(v))],
  [6, (r, v) => void (r.a.model = text(v))],
  [
    7,
    (r, v) => {
      if (v.length >= 4) r.caps = u16(v, 2) || u16(v, 0);
    },
  ],
  [
    8,
    (r, v) => {
      if (v.length >= 6 && u8(v, 0) === 5 && u8(v, 1) === 1) r.a.address ??= ipv4Text(v.subarray(2, 6));
    },
  ],
  [
    127,
    (r, v) => {
      // The organisation's code, three bytes, then the subtype of the field.
      if (v.length >= 4) ORGANISATION_FIELDS.get(u32(v, 0))?.(r.a, v);
    },
  ],
]);

export function parseLldp(data: Uint8Array, source: string): Announcement | undefined {
  const r: LldpRead = { a: {}, portIsAddress: false };
  for (let at = 0; at + 2 <= data.length; ) {
    const head = u16(data, at);
    const type = head >> 9;
    const length = head & 0x1ff;
    at += 2;
    if (type === 0 || at + length > data.length) break;
    FIELDS.get(type)?.(r, data.subarray(at, at + length));
    at += length;
  }
  const { a } = r;
  const port = r.portIsAddress && r.portDescription ? r.portDescription : (r.portId ?? r.portDescription);
  if (!a.chassis && !a.name && !port) return undefined;
  return compact<Announcement>({ protocol: 'lldp', source, chassis: a.chassis, name: a.name, port, model: a.model, address: a.address, vlan: a.vlan, voiceVlan: a.voiceVlan, poeMilliwatts: a.poeMilliwatts, kind: lldpKind(r.caps) });
}

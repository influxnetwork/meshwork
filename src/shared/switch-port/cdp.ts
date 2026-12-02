/** Reading one CDP frame: a short header, then a row of type-length-value fields. */
import { compact, ipv4Text, text, u16, u32, u8 } from './bytes';
import type { AnnouncedKind, Announcement } from './types';

/** First IPv4 address of a CDP address list. */
function cdpAddress(v: Uint8Array): string | undefined {
  const count = Math.min(u32(v, 0), 16);
  let at = 4;
  for (let i = 0; i < count && at + 2 <= v.length; i++) {
    const protocolLength = u8(v, at + 1);
    const isIp = u8(v, at) === 1 && protocolLength === 1 && u8(v, at + 2) === 0xcc;
    at += 2 + protocolLength;
    const length = u16(v, at);
    at += 2;
    if (at + length > v.length) return undefined;
    if (isIp && length === 4) return ipv4Text(v.subarray(at, at + 4));
    at += length;
  }
  return undefined;
}

function cdpKind(caps: number | undefined): AnnouncedKind {
  if (caps === undefined) return 'unknown';
  if (caps & 0x80) return 'phone';
  // Router, bridge, switch or repeater.
  if (caps & 0x4f) return 'network';
  return caps & 0x10 ? 'endpoint' : 'unknown';
}

/** What the fields of one frame have said so far. */
interface CdpRead {
  a: Partial<Announcement>;
  deviceId?: string;
  systemName?: string;
  caps?: number;
  /** The address of the announcing interface, used when no management address is given. */
  interfaceAddress?: string;
}

/** What each type of field adds to what was read. */
const FIELDS = new Map<number, (r: CdpRead, v: Uint8Array) => void>([
  [0x0001, (r, v) => void (r.deviceId = text(v))],
  [0x0002, (r, v) => void (r.interfaceAddress = cdpAddress(v))],
  [0x0016, (r, v) => void (r.a.address = cdpAddress(v))],
  [0x0003, (r, v) => void (r.a.port = text(v))],
  [
    0x0004,
    (r, v) => {
      if (v.length >= 4) r.caps = u32(v, 0);
    },
  ],
  [0x0006, (r, v) => void (r.a.model = text(v))],
  [
    0x000a,
    (r, v) => {
      if (v.length >= 2 && u16(v, 0) > 0) r.a.vlan = u16(v, 0);
    },
  ],
  [
    0x000b,
    (r, v) => {
      if (v.length >= 1) r.a.duplex = u8(v, 0) ? 'full' : 'half';
    },
  ],
  [
    0x000e,
    (r, v) => {
      if (v.length >= 3 && u16(v, 1) > 0) r.a.voiceVlan = u16(v, 1);
    },
  ],
  [0x0014, (r, v) => void (r.systemName = text(v))],
  [
    0x001a,
    (r, v) => {
      if (v.length < 8) return;
      // Request and management identifiers, then the power on offer in milliwatts.
      const milliwatts = u32(v, 4);
      if (milliwatts > 0 && milliwatts < 0xffffffff) r.a.poeMilliwatts = milliwatts;
    },
  ],
]);

export function parseCdp(data: Uint8Array, source: string): Announcement | undefined {
  const r: CdpRead = { a: {} };
  // Version, time to live and checksum come first.
  for (let at = 4; at + 4 <= data.length; ) {
    const type = u16(data, at);
    const length = u16(data, at + 2);
    if (length < 4 || at + length > data.length) break;
    FIELDS.get(type)?.(r, data.subarray(at + 4, at + length));
    at += length;
  }
  const { a } = r;
  const name = r.systemName ?? r.deviceId;
  if (!name && !a.port) return undefined;
  return compact<Announcement>({ protocol: 'cdp', source, chassis: r.deviceId, name, port: a.port, model: a.model, address: a.address ?? r.interfaceAddress, vlan: a.vlan, voiceVlan: a.voiceVlan, duplex: a.duplex, poeMilliwatts: a.poeMilliwatts, kind: cdpKind(r.caps) });
}

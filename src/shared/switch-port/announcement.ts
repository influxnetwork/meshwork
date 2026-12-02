/** Telling an LLDP or a CDP announcement from any other Ethernet frame, and reading it. */
import { macText, u16 } from './bytes';
import { parseCdp } from './cdp';
import { parseLldp } from './lldp';
import type { Announcement } from './types';

const LLDP_ETHERTYPE = 0x88cc;
const VLAN_TAGS = [0x8100, 0x88a8];
/** LLC/SNAP header of a CDP frame: SNAP, the protocol's organisation code and its type. */
const CDP_SNAP = [0xaa, 0xaa, 0x03, 0x00, 0x00, 0x0c, 0x20, 0x00];

/**
 * Reads one Ethernet frame. Returns undefined for anything that is not an LLDP or CDP
 * announcement, or that is cut before it names a device or a port. Never throws.
 */
export function parseAnnouncement(frame: Uint8Array): Announcement | undefined {
  if (frame.length < 14) return undefined;
  let at = 12;
  let type = u16(frame, at);
  if (VLAN_TAGS.includes(type)) {
    at += 4;
    if (frame.length < at + 2) return undefined;
    type = u16(frame, at);
  }
  at += 2;
  const source = macText(frame.subarray(6, 12));
  if (type === LLDP_ETHERTYPE) return parseLldp(frame.subarray(at), source);
  // A value up to 1500 is a length: the frame carries LLC, which is how CDP travels.
  if (type > 1500 || frame.length < at + CDP_SNAP.length) return undefined;
  if (!CDP_SNAP.every((byte, i) => frame[at + i] === byte)) return undefined;
  return parseCdp(frame.subarray(at + CDP_SNAP.length, Math.min(frame.length, at + type)), source);
}

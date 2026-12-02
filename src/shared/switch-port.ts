/**
 * Switch port finder: tells which switch and port the computer's cable reaches from the
 * announcements a switch sends on each of its ports (LLDP and CDP). This file reads those frames
 * out of a capture stream and decides what the frames heard so far say. It holds no I/O, so the
 * main process and the window share it.
 */
export type {
  AnnounceProtocol,
  AnnouncedKind,
  Announcement,
  Heard,
  Neighbour,
  Reach,
  SwitchPortAnswer,
  SwitchPortEvent,
  SwitchPortSession,
  SwitchPortStatus,
  SwitchPortStop,
} from './switch-port/types';
export { IDLE_SESSION, LLDP_WAIT_MS } from './switch-port/types';
export { nextSession } from './switch-port/session';
export { parseAnnouncement } from './switch-port/announcement';
export { PcapReader, type CapturedFrame } from './switch-port/pcap';
export { readSwitchPort } from './switch-port/answer';

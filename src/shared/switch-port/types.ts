/** What the switch port finder works with: an announcement, what was heard from a port, the answer and the listening session. */

export type AnnounceProtocol = 'lldp' | 'cdp';

/** What the sender says it is: network equipment, a phone with a pass-through port, or an end device. */
export type AnnouncedKind = 'network' | 'phone' | 'endpoint' | 'unknown';

/** One LLDP or CDP frame, reduced to what the finder shows. */
export interface Announcement {
  protocol: AnnounceProtocol;
  /** Address the frame came from: the announcing port's own, lower case with colons. */
  source: string;
  /** Identifier of the whole device: its base address or the text it gives. */
  chassis?: string;
  name?: string;
  port?: string;
  /** Model or system description. */
  model?: string;
  /** Management IPv4 address. */
  address?: string;
  /** Untagged VLAN of the port. */
  vlan?: number;
  voiceVlan?: number;
  duplex?: 'full' | 'half';
  /** Power the port offers, in milliwatts. */
  poeMilliwatts?: number;
  kind: AnnouncedKind;
}

/** An announcement with the time it arrived (ms since the epoch) and the interface that heard it. */
export interface Heard extends Announcement {
  at: number;
  device: string;
}

/** Everything heard from one announcing port, both protocols merged. */
export interface Neighbour {
  source: string;
  name?: string;
  port?: string;
  model?: string;
  address?: string;
  vlan?: number;
  voiceVlan?: number;
  duplex?: 'full' | 'half';
  poeMilliwatts?: number;
  kind: AnnouncedKind;
  /** Protocols it was heard in, in the order they arrived. */
  protocols: AnnounceProtocol[];
  /** When its first frame arrived. */
  firstAt: number;
}

/**
 * How sure the answer is that the cable ends on the named port:
 * - `direct`: one device heard, over LLDP, which stays on its own link;
 * - `confirming`: heard over CDP only, and LLDP may still arrive;
 * - `unconfirmed`: heard over CDP only after the wait, which also passes through equipment that
 *   does not speak it;
 * - `shared`: more than one device heard, so other equipment sits in between.
 */
export type Reach = 'direct' | 'confirming' | 'unconfirmed' | 'shared';

export interface SwitchPortAnswer {
  /** The switch (or phone) the cable reaches; undefined when only end devices were heard. */
  neighbour?: Neighbour;
  /** Every other device heard on the same cable, so in between. */
  others: Neighbour[];
  /**
   * Network equipment heard over CDP only while the nearest device was heard over LLDP: CDP passes
   * through equipment that does not speak it, so these are further along, most likely where the
   * nearest device itself connects.
   */
  beyond: Neighbour[];
  /** What the other network adapters of this computer reach, each on a cable of its own. */
  elsewhere: Neighbour[];
  reach: Reach;
}

/** Longest wait for LLDP after the link is up: its 30 second cycle plus a margin. */
export const LLDP_WAIT_MS = 35_000;

/** Progress of a listening session, sent from the main process to the window. */
export type SwitchPortEvent =
  | { kind: 'asking' }
  | { kind: 'listening'; at: number; linked: boolean; endsAt: number }
  /**
   * The cable went in or came out. With `device` it is the cable of that one adapter, and `others`
   * tells whether another adapter still has a link; without it, the cable of the computer as a whole.
   */
  | { kind: 'link'; linked: boolean; at: number; device?: string; others?: boolean }
  | { kind: 'heard'; heard: Heard }
  | { kind: 'stopped'; reason: 'user' | 'declined' | 'time' | 'no-port' | 'error'; message?: string };

/** Whether this build can listen, and whether a wired port has a link right now. */
export interface SwitchPortStatus {
  supported: boolean;
  linked: boolean;
  /** True while a listening session is open, including while it waits for the password. */
  listening: boolean;
}

/** Why a session ended. */
export type SwitchPortStop = Extract<SwitchPortEvent, { kind: 'stopped' }>;

/** What the window knows about the listening session; advanced by `nextSession`. */
export interface SwitchPortSession {
  phase: 'idle' | 'asking' | 'listening';
  /** Whether a wired port has a link right now. */
  linked: boolean;
  /** When listening began or the link last came up, whichever is later. */
  since?: number;
  /** True once the link came up while listening, which is when a switch announces at once. */
  cycled: boolean;
  /** Latest announcement of each sender and protocol, with the time it was first heard. */
  heard: Heard[];
  endsAt?: number;
  /** When the session ended; the last answer is shown as it stood then. */
  stoppedAt?: number;
  stop?: SwitchPortStop;
}

export const IDLE_SESSION: SwitchPortSession = { phase: 'idle', linked: false, cycled: false, heard: [] };

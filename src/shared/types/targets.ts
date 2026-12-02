/** Scan targets as typed by the user, and replies to a ping. */

export interface LocalTarget {
  iface: string;
  address: string;
  cidr: string;
  hosts: number;
}

export interface TargetParseResult {
  count: number;
  errors: string[];
  tooLarge: boolean;
  /** The target that alone has more addresses than one scan takes: the largest such, as it was typed. */
  largest?: { target: string; count: number };
}

export interface PingReply {
  /** 1-based position in the series. */
  seq: number;
  /** Round-trip time; undefined when the echo request timed out. */
  timeMs?: number;
}

export interface PingResult {
  ip: string;
  sent: number;
  received: number;
  replies: PingReply[];
  /** Packet loss, 0–100. */
  lossPct: number;
  minMs?: number;
  avgMs?: number;
  maxMs?: number;
}

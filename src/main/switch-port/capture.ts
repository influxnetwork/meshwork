/**
 * What the listening session asks of the system it runs on. Capturing frames needs administrator
 * rights everywhere, so each system has a privileged side that captures and an ordinary side, in
 * this process, that reads what was captured; how each is done differs, and is behind these calls.
 */
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';

/** The wired ports of this computer and the ones with a cable in, by the name the system gives each. */
export interface WiredPorts {
  all: string[];
  active: string[];
}

/** What starting a capture needs. */
export interface CaptureRequest {
  /** The app's own folder; it holds a `run` file while the session should go on. */
  dir: string;
  devices: string[];
  /** The app's process: the capture ends when it is gone. */
  appPid: number;
  /** Longest the capture runs. */
  seconds: number;
}

/** One frame out of a capture: when it was captured (ms since the epoch), on which port, and its bytes. */
export interface PortFrame {
  at: number;
  device: string;
  frame: Uint8Array;
}

/** What a capture tells in the order it happened: the cable of one port went in or came out, or a frame was captured. */
export type CaptureEvent = { kind: 'link'; device: string; linked: boolean; at: number } | { kind: 'frame'; frame: PortFrame };

/** A capture of one session, from the moment it is prepared. `T` is what the system's side keeps about it. */
export interface CapturePlatform<T> {
  /** The wired ports now. `wait` says the answer is needed even where the system takes seconds to give its first one; without it, what is known so far is told at once. */
  wired(wait: boolean): Promise<WiredPorts>;
  /** Checks every value that will reach the privileged side and prepares the capture; starts nothing. */
  prepare(request: CaptureRequest): T;
  /** Starts the privileged side behind the system's prompt for administrator rights. */
  launch(capture: T, prompt: string): ChildProcess;
  /** True once the privileged side is capturing. */
  started(capture: T): boolean;
  /** What happened since the last call, in order: the cable of a port went in or came out, or a frame was captured. */
  events(capture: T): CaptureEvent[] | Promise<CaptureEvent[]>;
  /** True when the session ended because the prompt for administrator rights was refused. */
  declined(stderr: string, exitCode: number | null): boolean;
  /** Why the privileged side failed, in one line, from what it left behind and how it ended. */
  failure(capture: T, text: string, exitCode: number | null): string | undefined;
}

/** Most wired ports listened on at once. */
export const MAX_DEVICES = 6;

/** Most bytes read from one capture file per poll. */
const READ_CHUNK = 1024 * 1024;

/** Bytes of `path` from `offset` to its end, at most one chunk. */
export function readFrom(path: string, offset: number): Buffer {
  const size = statSync(path).size;
  if (size <= offset) return Buffer.alloc(0);
  const chunk = Buffer.alloc(Math.min(size - offset, READ_CHUNK));
  const fd = openSync(path, 'r');
  try {
    return chunk.subarray(0, readSync(fd, chunk, 0, chunk.length, offset));
  } finally {
    closeSync(fd);
  }
}

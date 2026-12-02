/**
 * The listening session of the switch port finder: one at a time, behind the system's prompt for
 * administrator rights. It asks the capture of the system it runs on for the frames heard and for
 * the state of the cable, reads the announcements out of the frames and reports to the window.
 * A session ends when the window asks, when its time is up or when the privileged side ends.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseAnnouncement, type Heard, type SwitchPortEvent, type SwitchPortStatus } from '@shared/switch-port';
import { isAppStoreBuild } from '../../node/sandbox-net';
import { MAX_DEVICES, type CaptureEvent, type CapturePlatform } from './capture';
import { macCapture } from './mac';
import { windowsCapture } from './windows';

/** A session listens this long, so several jacks can be checked with one prompt. */
const LISTEN_SECONDS = 600;
const POLL_MS = 250;
/** Most distinct announcements kept and reported in one link session. */
const MAX_HEARD = 200;
/** After the prompt for administrator rights was refused, another is not shown for this long. */
const AFTER_REFUSAL_MS = 3000;
/** A session folder older than this was left by a run of the app that ended without removing it. */
const LEFT_BEHIND_MS = 24 * 3600 * 1000;

/** Removes the session folders an earlier run of the app left in its temporary folder. */
export function clearLeftovers(tempDir: string, now = Date.now()): void {
  let names: string[];
  try {
    names = readdirSync(tempDir);
  } catch {
    return;
  }
  for (const name of names.filter((n) => /^switch-port-[A-Za-z0-9]{6}$/.test(n))) {
    try {
      const path = join(tempDir, name);
      const info = statSync(path);
      if (info.isDirectory() && now - info.mtimeMs > LEFT_BEHIND_MS) rmSync(path, { recursive: true, force: true });
    } catch {
      // Gone already, or not ours to remove.
    }
  }
}

/** The capture of this system, when this build can capture: macOS outside the App Sandbox, and Windows. */
function capturePlatform(): CapturePlatform<unknown> | undefined {
  if (process.platform === 'darwin' && !isAppStoreBuild()) return macCapture as CapturePlatform<unknown>;
  if (process.platform === 'win32') return windowsCapture as CapturePlatform<unknown>;
  return undefined;
}

/** True when this build can capture. */
export function switchPortSupported(): boolean {
  return capturePlatform() !== undefined;
}

export async function switchPortStatus(): Promise<SwitchPortStatus> {
  const platform = capturePlatform();
  if (!platform) return { supported: false, linked: false, listening: false };
  return { supported: true, linked: (await platform.wired(false)).active.length > 0, listening: false };
}

interface Session {
  platform: CapturePlatform<unknown>;
  /** The app's folder with the `run` file. */
  dir: string;
  /** What the system's capture keeps about this session. */
  capture: unknown;
  proc: ChildProcess;
  devices: string[];
  /** Which ports have a link. */
  up: Map<string, boolean>;
  /** Latest announcement of each sender and protocol on the current link. */
  heard: Map<string, Heard>;
  listening?: { at: number; endsAt: number };
  linked: boolean;
  stopRequested: boolean;
  ended: boolean;
  stderr: string;
  timer?: NodeJS.Timeout;
}

/** One listening session at a time; its progress goes out through `emit`. */
export class SwitchPortListener {
  private session?: Session;
  private starting = false;
  private stopWanted = false;
  /** When the prompt for administrator rights was last refused. */
  private refusedAt = 0;

  /** `platform` gives the capture to use; left out, it is the one of this system. */
  constructor(
    private readonly tempDir: () => string,
    private readonly appName: string,
    private readonly emit: (event: SwitchPortEvent) => void,
    private readonly platform: () => CapturePlatform<unknown> | undefined = capturePlatform,
  ) {}

  /** True from the moment a session is asked for until it has ended. */
  get active(): boolean {
    return this.starting || !!this.session;
  }

  /**
   * Asks for administrator rights and starts listening. While a session is open it starts nothing
   * and reports where that session stands instead, for a window that was opened after it began.
   */
  async start(): Promise<void> {
    if (this.session) return this.replay(this.session);
    if (this.starting) return;
    // A prompt just refused is not shown again at once, whoever asks.
    if (Date.now() - this.refusedAt < AFTER_REFUSAL_MS) return this.emit({ kind: 'stopped', reason: 'declined' });
    const platform = this.platform();
    if (!platform) throw new Error('Listening on the wired port is not available in this build.');
    this.starting = true;
    this.stopWanted = false;
    try {
      const ports = await platform.wired(true);
      if (this.stopWanted) {
        this.emit({ kind: 'stopped', reason: 'user' });
        return;
      }
      // With a cable in, only that port matters; without one, any wired port may be the one used next.
      const devices = (ports.active.length ? ports.active : ports.all).slice(0, MAX_DEVICES);
      if (!devices.length) {
        this.emit({ kind: 'stopped', reason: 'no-port' });
        return;
      }
      const dir = mkdtempSync(join(this.tempDir(), 'switch-port-'));
      let capture: unknown;
      try {
        capture = platform.prepare({ dir, devices, appPid: process.pid, seconds: LISTEN_SECONDS });
        writeFileSync(join(dir, 'run'), '');
      } catch (err) {
        rmSync(dir, { recursive: true, force: true });
        throw err;
      }
      const prompt = `${this.appName} needs an administrator to listen for the announcements the switch sends on the wired port.`;
      const proc = platform.launch(capture, prompt);
      const session: Session = { platform, dir, capture, proc, devices, up: new Map(), heard: new Map(), linked: false, stopRequested: false, ended: false, stderr: '' };
      this.session = session;
      proc.stderr?.on('data', (chunk: Buffer) => {
        session.stderr = (session.stderr + chunk.toString('utf8')).slice(-2000);
      });
      proc.on('error', (err) => this.finish(session, err.message));
      // "close" comes after the error text has been read in full; "exit" can come before it.
      proc.on('close', (code) => this.finish(session, undefined, code));
      this.emit({ kind: 'asking' });
      void this.tick(session);
    } finally {
      this.starting = false;
    }
  }

  /** Ends the session: the privileged command sees the `run` file gone and stops capturing. */
  stop(): void {
    // Asked while the session is still being set up: it must not go on to the password prompt.
    if (this.starting) this.stopWanted = true;
    const s = this.session;
    if (!s || s.ended) return;
    s.stopRequested = true;
    rmSync(join(s.dir, 'run'), { force: true });
    // Still at the password prompt: nothing is running to see the file go.
    if (!s.listening) s.proc.kill();
  }

  /** Sends again where the session stands and what it has heard on the current link. */
  private replay(s: Session): void {
    if (!s.listening) return this.emit({ kind: 'asking' });
    this.emit({ kind: 'listening', at: s.listening.at, linked: s.linked, endsAt: s.listening.endsAt });
    for (const heard of s.heard.values()) this.emit({ kind: 'heard', heard });
  }

  private finish(s: Session, failure?: string, exitCode: number | null = null): void {
    if (s.ended) return;
    s.ended = true;
    clearTimeout(s.timer);
    let event: SwitchPortEvent;
    if (s.stopRequested) event = { kind: 'stopped', reason: 'user' };
    else if (s.listening && Date.now() >= s.listening.endsAt - 5000) event = { kind: 'stopped', reason: 'time' };
    else if (!s.listening && s.platform.declined(s.stderr, exitCode)) {
      this.refusedAt = Date.now();
      event = { kind: 'stopped', reason: 'declined' };
    }
    else event = { kind: 'stopped', reason: 'error', message: s.platform.failure(s.capture, failure ?? s.stderr, exitCode) };
    rmSync(s.dir, { recursive: true, force: true });
    if (this.session === s) this.session = undefined;
    this.emit(event);
  }

  private async tick(s: Session): Promise<void> {
    if (s.ended) return;
    if (s.listening || s.platform.started(s.capture)) {
      const events = await s.platform.events(s.capture);
      if (s.ended) return;
      this.follow(s, events);
    }
    if (!s.ended) s.timer = setTimeout(() => void this.tick(s), POLL_MS);
  }

  /** Takes what the capture tells, in order: the cable of a port in or out, or a frame heard. */
  private follow(s: Session, events: CaptureEvent[]): void {
    const anyUp = () => [...s.up.values()].some(Boolean);
    const starting = !s.listening;
    if (starting) {
      // How each cable stands when listening begins is part of the start, not a change.
      for (const e of events) if (e.kind === 'link') s.up.set(e.device, e.linked);
      s.listening = { at: Date.now(), endsAt: Date.now() + LISTEN_SECONDS * 1000 };
      s.linked = anyUp();
      this.emit({ kind: 'listening', at: s.listening.at, linked: s.linked, endsAt: s.listening.endsAt });
    }
    for (const e of events) {
      if (e.kind === 'frame') {
        const announcement = parseAnnouncement(e.frame.frame);
        if (announcement) this.report(s, { ...announcement, at: e.frame.at, device: e.frame.device });
      } else if (!starting) this.cable(s, e);
    }
  }

  /** The cable of one port went in or came out. */
  private cable(s: Session, e: Extract<CaptureEvent, { kind: 'link' }>): void {
    s.up.set(e.device, e.linked);
    // What was heard on that port belongs to another link.
    if (!e.linked) for (const [key, heard] of s.heard) if (heard.device === e.device) s.heard.delete(key);
    const others = [...s.up].some(([device, linked]) => device !== e.device && linked);
    s.linked = e.linked || others;
    this.emit({ kind: 'link', linked: e.linked, at: e.at, device: e.device, others });
  }

  /** Sends an announcement on, unless the same sender already said the same in this protocol. */
  private report(s: Session, heard: Heard): void {
    const key = `${heard.device}|${heard.source}|${heard.protocol}`;
    const before = s.heard.get(key);
    // At the limit the one heard longest ago makes room, so a crowd of made-up senders cannot keep the real switch from being told.
    if (!before && s.heard.size >= MAX_HEARD) s.heard.delete(s.heard.keys().next().value as string);
    const { at: _at, ...content } = heard;
    if (before) {
      const { at: _before, ...was } = before;
      if (JSON.stringify(was) === JSON.stringify(content)) return;
    }
    s.heard.set(key, heard);
    this.emit({ kind: 'heard', heard });
  }
}

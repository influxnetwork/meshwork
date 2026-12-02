/**
 * Capture side of the switch port finder on macOS (direct download build).
 *
 * Capturing frames needs administrator rights, so one command runs behind the system's password
 * prompt: it keeps the system capture tool attached to each wired interface and writes what
 * arrives into a private temporary folder. This process reads those files as they grow, watches
 * the link state and reports both to the window.
 *
 * The privileged command writes only inside a folder it creates itself under the system's run
 * directory, which no ordinary user can alter; in the app's own folder it only looks whether the
 * `run` file is still there. It ends on its own when the app removes that file, when the app is
 * no longer running, or after a fixed time, so no capture outlives the session. An interface can
 * leave the system for a few seconds when its cable is pulled; the command attaches again when it
 * returns, each time into a new file. Each file and the number of files are limited, so traffic
 * sent on purpose cannot fill the disk.
 */
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PcapReader } from '@shared/switch-port';
import { MAX_DEVICES, readFrom, type CaptureEvent, type CapturePlatform, type CaptureRequest, type PortFrame } from './capture';

/** LLDP by its type, CDP by the address it is sent to. */
const FILTER = 'ether proto 0x88cc or ether dst 01:00:0c:cc:cc:cc';
/** Most capture files one session starts; each new attachment to an interface is one. */
const MAX_CAPTURES = 120;
/** Largest capture file, in 512-byte blocks (1 MB), and most frames in one. */
const CAPTURE_BLOCKS = 2048;
const CAPTURE_FRAMES = 500;
/** Shortest time between two attachments to the same interface, in seconds. */
const ATTACH_EVERY = 2;
/** Where the privileged command keeps its captures: a root-owned place, named by a random token. */
const CAPTURE_ROOT = '/private/var/run';
const CAPTURE_PREFIX = 'switch-port-capture-';

/** Folder for one session's captures. */
export function captureFolder(): string {
  return `${CAPTURE_ROOT}/${CAPTURE_PREFIX}${randomBytes(16).toString('hex')}`;
}

export interface WiredPort {
  /** System interface name, such as en6. */
  device: string;
  /** Name the system shows for the port. */
  name: string;
}

/**
 * Wired Ethernet ports from `networksetup -listallhardwareports` text. Wi-Fi, phone tethering and
 * the computer-to-computer Thunderbolt links are left out.
 */
export function wiredPorts(text: string): WiredPort[] {
  const out: WiredPort[] = [];
  for (const m of text.matchAll(/^Hardware Port: (.+)\nDevice: (\S+)$/gm)) {
    const name = (m[1] as string).trim();
    const device = m[2] as string;
    if (!/^en\d{1,3}$/.test(device)) continue;
    if (/^(wi-fi|airport)$/i.test(name) || /^thunderbolt (bridge|\d+)$/i.test(name) || /bluetooth|iphone|ipad/i.test(name)) continue;
    out.push({ device, name });
  }
  return out;
}

/** Link state of every interface that reports one, from `ifconfig -a` text. */
export function linkStates(text: string): Record<string, 'active' | 'inactive'> {
  const out: Record<string, 'active' | 'inactive'> = {};
  let device: string | undefined;
  for (const line of text.split('\n')) {
    const head = /^(\w+): flags=/.exec(line);
    if (head) device = head[1];
    const status = /^\s+status: (\w+)/.exec(line);
    if (device && status) out[device] = status[1] === 'active' ? 'active' : 'inactive';
  }
  return out;
}

export interface ListenerOptions extends CaptureRequest {
  /** Folder from `captureFolder`, which the command creates, fills and removes. */
  captureDir: string;
  /** Interfaces never listened on: the ones that are not wired ports, such as Wi-Fi. */
  skip: string[];
}

/** Most interfaces named as not to be listened on. */
const MAX_SKIPPED = 64;

/**
 * Shell command run with administrator rights. Every value placed into it is checked first,
 * because the command runs as root: the folders must have the expected shape and the interfaces
 * must be system Ethernet names. It listens on the Ethernet interfaces there are at each pass, but
 * for the ones it was told to skip, so a wired adapter plugged in while it runs is listened on too.
 */
export function listenerCommand(o: ListenerOptions): string {
  if (!o.dir.startsWith('/') || /['\p{Cc}]/u.test(o.dir)) throw new Error('Unsafe listener folder');
  if (!new RegExp(`^${CAPTURE_ROOT}/${CAPTURE_PREFIX}[0-9a-f]{32}$`).test(o.captureDir)) throw new Error('Unsafe capture folder');
  if (o.skip.length > MAX_SKIPPED || !o.skip.every((d) => /^en\d{1,3}$/.test(d))) throw new Error('Unsafe interface name');
  if (!Number.isInteger(o.appPid) || o.appPid <= 0) throw new Error('Invalid process');
  if (!Number.isInteger(o.seconds) || o.seconds < 1 || o.seconds > 3600) throw new Error('Invalid duration');
  return [
    // Programs come from the system's own folders, names of interfaces are compared as plain characters, and no name is ever taken as a pattern of file names.
    'PATH=/usr/bin:/bin:/usr/sbin:/sbin',
    'LC_ALL=C',
    'set -f',
    'umask 022',
    // Never write through a file that already exists.
    'set -C',
    `D='${o.dir}'`,
    `R='${o.captureDir}'`,
    // Fails when the folder is already there, so nothing prepared in advance is ever used.
    'mkdir "$R" || exit 1',
    'cd "$R" || exit 1',
    `ulimit -f ${CAPTURE_BLOCKS}`,
    // A process number can pass to another program once a capture ends: only a capture counts.
    'alive() { case "$(ps -p "$1" -o comm= 2>/dev/null)" in *tcpdump) return 0;; esac; return 1; }',
    'N=0',
    // How many interfaces are listened on, and which, so each can be ended.
    'C=0',
    'SEEN=""',
    `SKIP=' ${o.skip.join(' ')} '`,
    `END=$(( $(date +%s) + ${o.seconds} ))`,
    `while [ -e "$D/run" ] && kill -0 ${o.appPid} 2>/dev/null && [ "$(date +%s)" -lt "$END" ] && [ "$N" -lt ${MAX_CAPTURES} ]; do`,
    'NOW=$(date +%s)',
    'for I in $(/sbin/ifconfig -l); do',
    // Only a name of the shape the system gives its Ethernet interfaces goes any further: it becomes part of a variable's name.
    'case "$I" in en[0-9]|en[0-9][0-9]|en[0-9][0-9][0-9]) ;; *) continue;; esac',
    'case "$SKIP" in *" $I "*) continue;; esac',
    'eval "P=\\${P_$I:-}; T=\\${T_$I:-0}; K=\\${K_$I:-}; A=\\${A_$I:-0}"',
    `if [ -z "$K" ]; then [ "$C" -lt ${MAX_DEVICES} ] || continue; C=$((C+1)); SEEN="$SEEN $I"; eval "K_$I=1"; fi`,
    // One interface gets its share of the attachments and no more, so one that cannot be captured on does not use up those of the others.
    `if { [ -z "$P" ] || ! alive "$P"; } && [ $((NOW - T)) -ge ${ATTACH_EVERY} ] && [ "$A" -lt ${MAX_CAPTURES / MAX_DEVICES} ]; then`,
    'N=$((N+1))',
    `/usr/sbin/tcpdump -i "$I" -U -s 1600 -c ${CAPTURE_FRAMES} -w - '${FILTER}' > "$N.$I.pcap" 2>/dev/null &`,
    'eval "P_$I=$!; T_$I=$NOW; A_$I=$((A+1))"',
    'fi',
    'done',
    'sleep 0.3',
    'done',
    'for I in $SEEN; do',
    'eval "P=\\${P_$I:-}"',
    '[ -n "$P" ] && alive "$P" && kill -9 "$P" 2>/dev/null',
    'done',
    'cd /',
    'rm -rf "$R"',
    `[ "$N" -lt ${MAX_CAPTURES} ] || { echo "The capture could not stay attached to the wired port." >&2; exit 3; }`,
    'exit 0',
  ].join('\n');
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 3000, encoding: 'utf8' }, (err, stdout) => resolve(err ? '' : stdout));
  });
}

interface CaptureFile {
  device: string;
  offset: number;
  reader: PcapReader;
}

/** A capture on macOS: the folder the privileged command writes into, the command itself, how far each capture file was read, and the wired ports with the cable of each. */
interface MacCapture {
  captureDir: string;
  command: string;
  files: Map<string, CaptureFile>;
  /** The wired ports there are, and when they were last asked for. */
  ports: string[];
  portsAt: number;
  /** Which of them have a link. */
  up: Map<string, boolean>;
}

/** How long the list of wired ports is used before it is asked for again. */
const PORTS_FOR_MS = 2000;

/** The Ethernet interfaces of the system that are not wired ports, as of the last time the ports were asked for. */
let notWired: string[] = [];

/** Every Ethernet interface named in `ifconfig -a` text. */
export function ethernetInterfaces(text: string): string[] {
  return [...text.matchAll(/^(en\d{1,3}): flags=/gm)].map((m) => m[1] as string);
}

/**
 * What happened since the last look: the cable of each wired port that went in or came out, a port
 * taken out of the computer counting as its cable out, then the frames captured on those ports.
 */
async function macEvents(capture: MacCapture): Promise<CaptureEvent[]> {
  const now = Date.now();
  if (now - capture.portsAt > PORTS_FOR_MS) {
    capture.ports = wiredPorts(await run('/usr/sbin/networksetup', ['-listallhardwareports'])).map((p) => p.device);
    capture.portsAt = now;
  }
  const states = linkStates(await run('/sbin/ifconfig', ['-a']));
  const out: CaptureEvent[] = [];
  for (const device of capture.ports) {
    const linked = states[device] === 'active';
    if (capture.up.get(device) === linked) continue;
    capture.up.set(device, linked);
    out.push({ kind: 'link', device, linked, at: now });
  }
  for (const device of [...capture.up.keys()].filter((d) => !capture.ports.includes(d))) {
    if (capture.up.get(device)) out.push({ kind: 'link', device, linked: false, at: now });
    capture.up.delete(device);
  }
  for (const frame of readCaptures(capture)) if (capture.ports.includes(frame.device)) out.push({ kind: 'frame', frame });
  return out;
}

/** Reads what each capture file gained since the last poll. */
function readCaptures(capture: MacCapture): PortFrame[] {
  const out: PortFrame[] = [];
  let names: string[];
  try {
    names = readdirSync(capture.captureDir);
  } catch {
    // The folder is removed when the privileged command ends.
    return out;
  }
  const captures = names
    .map((name) => ({ name, m: /^(\d+)\.(en\d+)\.pcap$/.exec(name) }))
    .filter((x): x is { name: string; m: RegExpExecArray } => !!x.m)
    .sort((a, b) => Number(a.m[1]) - Number(b.m[1]));
  for (const { name, m } of captures) {
    let file = capture.files.get(name);
    if (!file) {
      file = { device: m[2] as string, offset: 0, reader: new PcapReader() };
      capture.files.set(name, file);
    }
    if (file.reader.broken) continue;
    let chunk: Buffer;
    try {
      chunk = readFrom(join(capture.captureDir, name), file.offset);
    } catch {
      // One unreadable file must not keep the others from being read.
      continue;
    }
    file.offset += chunk.length;
    for (const captured of file.reader.push(chunk)) out.push({ at: captured.at, device: file.device, frame: captured.frame });
  }
  return out;
}

/** Last line of an error text, without the script position the system puts in front of it. */
function errorLine(text: string): string | undefined {
  const line = text.trim().split('\n').pop() ?? '';
  return line.replace(/^\d+:\d+: execution error: /, '').replace(/ \(-?\d+\)$/, '').slice(0, 300) || undefined;
}

export const macCapture: CapturePlatform<MacCapture> = {
  async wired() {
    const [hardware, interfaces] = await Promise.all([run('/usr/sbin/networksetup', ['-listallhardwareports']), run('/sbin/ifconfig', ['-a'])]);
    const ports = wiredPorts(hardware);
    const states = linkStates(interfaces);
    notWired = ethernetInterfaces(interfaces).filter((d) => !ports.some((p) => p.device === d)).slice(0, MAX_SKIPPED);
    return { all: ports.map((p) => p.device), active: ports.filter((p) => states[p.device] === 'active').map((p) => p.device) };
  },
  prepare(request) {
    const captureDir = captureFolder();
    return { captureDir, command: listenerCommand({ ...request, captureDir, skip: notWired }), files: new Map(), ports: [], portsAt: 0, up: new Map() };
  },
  launch(capture, prompt) {
    // The command and the prompt travel as arguments, so nothing in them is read as script.
    return spawn(
      '/usr/bin/osascript',
      ['-e', 'on run argv', '-e', 'do shell script (item 1 of argv) with prompt (item 2 of argv) with administrator privileges', '-e', 'end run', capture.command, prompt],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  },
  started: (capture) => existsSync(capture.captureDir),
  events: macEvents,
  // The system reports a cancelled prompt as error -128.
  declined: (stderr) => /-128\b/.test(stderr),
  failure: (_capture, text) => errorLine(text),
};

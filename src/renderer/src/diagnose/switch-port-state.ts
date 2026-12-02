/**
 * The listening session of the switch port finder, kept outside the page so it goes on while
 * another module is shown, and the words for where it stands: the step to take, why it ended and
 * how far an answer can be trusted. Nothing of it is saved.
 */
import { create } from 'zustand';
import { IDLE_SESSION, LLDP_WAIT_MS, nextSession, type Neighbour, type SwitchPortAnswer, type SwitchPortSession, type SwitchPortStop } from '@shared/switch-port';
import { cleanError } from '../store';

/** Longest both protocols take to repeat: after this with nothing heard, nothing is coming. */
const SILENT_AFTER_MS = 65_000;

/** The session, plus what a failed start said when no session came of it. */
type SwitchPortState = SwitchPortSession & { startError?: string };

/** Kept outside the component so a session keeps running while another module is shown. */
export const useSwitchPort = create<SwitchPortState>(() => ({ ...IDLE_SESSION }));

/** Why the last session ended, when that needs saying. */
export function stopNote(e: SwitchPortStop | undefined, windows: boolean): string | undefined {
  if (!e) return undefined;
  if (e.reason === 'declined') return windows ? 'Listening needs an administrator to allow it. Nothing was captured.' : 'Listening needs an administrator password. Nothing was captured.';
  if (e.reason === 'time') return 'Listening stopped by itself after 10 minutes.';
  if (e.reason === 'no-port') return 'No wired network port was found on this computer. Connect an Ethernet adapter and try again.';
  if (e.reason === 'error') return e.message ? `Could not listen: ${e.message}` : 'Could not listen on the wired port.';
  return undefined;
}

// Subscribed once for the life of the window, so a session keeps updating while another module is shown.
window.api.diagnose.onSwitchPort((e) => useSwitchPort.setState((s) => ({ ...nextSession(s, e, Date.now()), startError: undefined }), true));

/** Starts a session, or joins the one already open: the main process then reports where it stands. */
export function start() {
  window.api.diagnose.switchPortStart().catch((err: unknown) => useSwitchPort.setState({ startError: cleanError(err) }));
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
export const watts = (milliwatts: number) => `${(milliwatts / 1000).toFixed(milliwatts % 1000 ? 1 : 0)} W`;
export const label = (n: Neighbour) => n.name ?? n.source;

/** The line under the answer that says how far it can be trusted. */
export function reachLine(answer: SwitchPortAnswer, listenedMs: number): { status: 'ok' | 'wait' | 'warn'; text: string } {
  const n = answer.neighbour;
  const others = answer.others.map(label).join(', ');
  if (!n) return { status: 'warn', text: `Only end devices are heard on this cable (${others}). No switch announces itself here.` };
  const port = n.port ? `port ${n.port}` : 'a port it does not name';
  if (answer.reach === 'direct') return { status: 'ok', text: `This cable ends on ${label(n)}, ${port}.` };
  if (answer.reach === 'confirming') {
    const left = Math.max(1, Math.ceil((LLDP_WAIT_MS - listenedMs) / 1000));
    return { status: 'wait', text: `Announced over CDP. Waiting up to ${left} s for LLDP, which confirms that the cable ends on this port.` };
  }
  if (answer.reach === 'unconfirmed')
    return {
      status: 'warn',
      text: `Announced over CDP only. CDP also passes through equipment that does not speak it, such as an unmanaged switch or an access point, so ${label(n)} is the nearest switch that announces itself and the cable may end on a device connected to ${port}.`,
    };
  return {
    status: 'warn',
    text: `Other devices are heard on this cable (${others}), so something sits between this computer and ${label(n)}: an unmanaged switch, an access point or an extender. That equipment connects to ${port}.`,
  };
}

/** A device and its port in a few words, for a sentence. */
const place = (n: Neighbour) => `${label(n)}${n.port ? `, port ${n.port}` : ''}`;

/**
 * What to say of network equipment heard over CDP only while the nearest device answered over
 * LLDP: it is further along, most likely where the nearest device itself connects.
 */
export function beyondNote(answer: SwitchPortAnswer): string | undefined {
  if (!answer.neighbour || !answer.beyond.length) return undefined;
  return `Also heard, over CDP only: ${answer.beyond.map(place).join('; ')}. CDP passes through equipment that does not speak it, so that is further along: most likely where ${label(answer.neighbour)} itself connects.`;
}

/** What to say of the other network adapters of this computer that have a cable in. */
export function elsewhereNote(answer: SwitchPortAnswer): string | undefined {
  if (!answer.elsewhere.length) return undefined;
  return `This is the cable plugged in last. Another network adapter of this computer reaches ${answer.elsewhere.map(place).join('; ')}.`;
}

/** A port told by its hardware address, as some switches do over LLDP. */
const HARDWARE_ADDRESS = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i;

/**
 * What to say under a port that is shown by its address. Some switches give the address of the
 * port over LLDP and its name over CDP only, which can come up to a minute later; others never
 * give the name. Undefined when the port has a name, or the name could not come any more.
 */
export function portNote(n: Neighbour, listenedMs: number, listening: boolean): string | undefined {
  if (!n.port || !HARDWARE_ADDRESS.test(n.port) || n.protocols.includes('cdp')) return undefined;
  if (listening && listenedMs <= SILENT_AFTER_MS) return 'This is the address of the port. If the switch also announces over CDP, the name of the port follows, within a minute at most.';
  return 'The switch announced the address of this port, not its name. The switch’s own list of ports shows which one has this address.';
}

/** What the tool depends on, told before listening so that finding nothing is not taken for a fault of the app. */
export function needs(windows: boolean): string[] {
  return [
    'A managed switch with LLDP or CDP turned on for this port. An unmanaged switch announces nothing.',
    'A wired network adapter that passes those announcements on. Most do; some USB adapters and docks do not.',
    windows ? 'An administrator to allow the capture when Windows asks.' : 'An administrator password, to capture on the port.',
  ];
}

/** The instruction for the step the session is on, while there is no answer yet. */
export function step(s: SwitchPortSession, listenedMs: number, windows: boolean): { title: string; help: string } {
  if (s.phase === 'asking' && windows) return { title: 'Waiting for an administrator to allow it…', help: 'Capturing what the switch announces needs administrator rights. Once allowed, listening begins in a few seconds. The app only listens; it sends nothing to the network.' };
  if (s.phase === 'asking') return { title: 'Waiting for the administrator password…', help: 'Capturing what the switch announces needs administrator rights. The app only listens; it sends nothing to the network.' };
  if (s.phase === 'idle')
    return {
      title: s.linked ? 'A cable is plugged in.' : 'No cable plugged in.',
      help: 'Start listening, then plug the cable into the jack you want to identify. A managed switch announces its name and port within seconds of the link coming up.',
    };
  if (!s.linked) return { title: 'Plug the cable into the jack.', help: 'Listening. The answer arrives a moment after the link comes up.' };
  if (listenedMs > SILENT_AFTER_MS)
    return {
      title: `Nothing announced in ${seconds(listenedMs)}.`,
      help: 'Either the switch on this cable has LLDP and CDP turned off or is unmanaged, or this network adapter does not pass its announcements on. Turn LLDP on in the switch, which also improves the map. If it is on, try the computer’s own network port or another adapter.',
    };
  if (!s.cycled)
    return {
      title: 'Unplug the cable for 3 seconds, then plug it back in.',
      help: 'A switch announces itself as soon as a link comes up. With the cable left in, the answer still arrives, on the switch’s own cycle: up to a minute.',
    };
  return { title: 'Link is up. Listening for the switch…', help: `${seconds(listenedMs)} so far. CDP usually answers in a second or two; LLDP can take up to 30 seconds.` };
}

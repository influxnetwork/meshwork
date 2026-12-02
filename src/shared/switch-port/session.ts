/** The listening session as the window knows it, advanced by each event of the main process. */
import { IDLE_SESSION, type Heard, type SwitchPortEvent, type SwitchPortSession } from './types';

/** Most senders kept; frames from further ones are ignored, so a flood cannot push out what was heard first. */
const MAX_SENDERS = 40;
/** A frame captured this long before the link was seen to come up still belongs to that link. */
const LINK_SLACK_MS = 2_000;

function withHeard(list: Heard[], h: Heard): Heard[] {
  const i = list.findIndex((x) => x.source === h.source && x.protocol === h.protocol && x.device === h.device);
  if (i >= 0) return list.map((x, n) => (n === i ? { ...h, at: x.at } : x));
  if (new Set(list.map((x) => x.source)).size >= MAX_SENDERS && !list.some((x) => x.source === h.source)) return list;
  return [...list, h];
}

/** The session after one event from the main process. `now` is the current time in ms. */
export function nextSession(s: SwitchPortSession, e: SwitchPortEvent, now: number): SwitchPortSession {
  if (e.kind === 'asking') return { ...IDLE_SESSION, phase: 'asking', linked: s.linked };
  if (e.kind === 'listening') return { ...s, phase: 'listening', linked: e.linked, since: s.phase === 'listening' ? s.since : e.at, endsAt: e.endsAt, stoppedAt: undefined, stop: undefined };
  if (e.kind === 'link') {
    // A new link is a new question: what was heard on the previous one belongs to another jack.
    // When the event names an adapter, only what was heard on that adapter is in question.
    const onIt = (h: Heard) => e.device === undefined || h.device === e.device;
    if (!e.linked) return { ...s, linked: e.others ?? false, heard: s.heard.filter((h) => !onIt(h)) };
    return { ...s, linked: true, since: e.at, cycled: true, heard: s.heard.filter((h) => !onIt(h) || h.at >= e.at - LINK_SLACK_MS) };
  }
  if (e.kind === 'heard') return { ...s, heard: withHeard(s.heard, e.heard) };
  return { ...s, phase: 'idle', stoppedAt: now, stop: e };
}

/** What the announcements heard on a cable say about where it ends. */
import { LLDP_WAIT_MS, type Heard, type Neighbour, type Reach, type SwitchPortAnswer } from './types';

/** True when a port identifier is a name, as opposed to a hardware address, a network address or a bare number. */
const namesPort = (port: string): boolean => !/^([0-9a-f]{2}(:[0-9a-f]{2}){5}|\d{1,3}(\.\d{1,3}){3}|\d+)$/i.test(port);

/** Adds what one announcement says to what is known of its port; what was said first is kept, but for a port name, which replaces an address. */
function addHeard(n: Neighbour, h: Heard): void {
  if (!n.protocols.includes(h.protocol)) n.protocols.push(h.protocol);
  if (n.kind === 'unknown') n.kind = h.kind;
  n.name ??= h.name ?? h.chassis;
  // One protocol may give the port by its address or a bare number and the other by its name: the name says more.
  if (h.port && (!n.port || (!namesPort(n.port) && namesPort(h.port)))) n.port = h.port;
  n.model ??= h.model;
  n.address ??= h.address;
  n.vlan ??= h.vlan;
  n.voiceVlan ??= h.voiceVlan;
  n.duplex ??= h.duplex;
  n.poeMilliwatts ??= h.poeMilliwatts;
}

/** Devices heard, one per announcing port, in the order they were first heard. */
function neighbours(heard: Heard[]): Neighbour[] {
  const out: Neighbour[] = [];
  for (const h of [...heard].sort((a, b) => a.at - b.at)) {
    // Some switches send each protocol from a different address: the same name in the other protocol is the same device.
    let n =
      out.find((x) => x.source === h.source) ??
      out.find((x) => !!h.name && x.name?.toLowerCase() === h.name.toLowerCase() && x.kind !== 'endpoint' && h.kind !== 'endpoint' && !x.protocols.includes(h.protocol));
    if (!n) {
      n = { source: h.source, kind: h.kind, protocols: [], firstAt: h.at };
      out.push(n);
    }
    addHeard(n, h);
  }
  return out;
}

/** What was heard on one cable says about where it ends. */
function readCable(heard: Heard[], listenedMs: number): Omit<SwitchPortAnswer, 'elsewhere'> {
  const all = neighbours(heard);
  const candidates = all.filter((n) => n.kind !== 'endpoint');
  // LLDP stays on its own link, so a device heard over it is the nearest one.
  const neighbour = candidates.find((n) => n.protocols.includes('lldp')) ?? candidates[0];
  const rest = all.filter((n) => n !== neighbour);
  // CDP passes through equipment that does not speak it: with the nearest device known by LLDP, equipment heard over CDP alone is further along.
  const beyond = neighbour?.protocols.includes('lldp') ? rest.filter((n) => n.kind !== 'endpoint' && !n.protocols.includes('lldp')) : [];
  const others = rest.filter((n) => !beyond.includes(n));
  let reach: Reach;
  if (!neighbour || others.length) reach = 'shared';
  else if (neighbour.protocols.includes('lldp')) reach = 'direct';
  else reach = listenedMs < LLDP_WAIT_MS ? 'confirming' : 'unconfirmed';
  return { neighbour, others, beyond, reach };
}

/**
 * What the announcements heard since the link came up say about where the cable ends.
 * `listenedMs` is the time since the link came up or listening began, whichever is later.
 * Each network adapter is a cable of its own: the answer is for the one heard on last, the jack
 * just plugged into, and what the others reach is told apart. Undefined while nothing has been heard.
 */
export function readSwitchPort(heard: Heard[], listenedMs: number): SwitchPortAnswer | undefined {
  const cables = new Map<string, Heard[]>();
  for (const h of heard) cables.set(h.device, [...(cables.get(h.device) ?? []), h]);
  const firstHeard = (list: Heard[]) => Math.min(...list.map((h) => h.at));
  const [latest, ...rest] = [...cables.values()].sort((a, b) => firstHeard(b) - firstHeard(a));
  if (!latest) return undefined;
  return { ...readCable(latest, listenedMs), elsewhere: rest.flatMap((list) => readCable(list, listenedMs).neighbour ?? []) };
}

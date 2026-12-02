/** Map builder stage: the port at the end of a cable that only its other end announced. */
import type { GearDevice, GearInterface } from '../../types';
import { portKey } from './cables';
import type { Draft } from './draft';
import type { GearIndex } from './gear-index';

/**
 * Finds the port at the end of a cable that heard nobody, when the readings tell which it is.
 * That end still belongs to a managed device: it is the port its neighbour named, else a port
 * where that device learned an address of the neighbour. Once known, it leads to other gear like
 * any port that heard a neighbour.
 */
export function completeCableEnds(known: GearIndex, draft: Draft): void {
  const { gearOf } = known;
  const { gearPorts } = draft;
  const { cables, setEnd } = draft.cabling;
  for (const c of cables.values()) {
    for (const [node, other] of [[c.a, c.b], [c.b, c.a]] as const) {
      const d = gearOf.get(node);
      const end = c.ends.get(node);
      if (!d || end?.iface) continue;
      const port = namedPort(d, end?.port, gearPorts) ?? learnedPort(known, d, gearOf.get(other), gearPorts);
      if (!port) continue;
      setEnd(c, node, { iface: port, ip: d.ip });
      gearPorts.add(`${d.ip}|${port.ifIndex}`);
    }
  }
}

/** The port its neighbour named on `d`, when one port alone answers to that name and has no cable yet. */
function namedPort(d: GearDevice, name: string | undefined, gearPorts: ReadonlySet<string>): GearInterface | undefined {
  const answering = name ? d.interfaces.filter((i) => portKey(i.name) === portKey(name)) : [];
  return answering.length === 1 && !gearPorts.has(`${d.ip}|${answering[0]?.ifIndex}`) ? answering[0] : undefined;
}

/** A port with no cable yet where `d` learned an address of `peer`. */
function learnedPort(known: Pick<GearIndex, 'iface' | 'ownMacs'>, d: GearDevice, peer: GearDevice | undefined, gearPorts: ReadonlySet<string>): GearInterface | undefined {
  const peerMacs = peer && peer !== d ? known.ownMacs(peer) : undefined;
  const learned = peerMacs ? d.fdb.find((f) => f.ifIndex !== undefined && peerMacs.has(f.mac) && !gearPorts.has(`${d.ip}|${f.ifIndex}`)) : undefined;
  return known.iface(d, learned?.ifIndex);
}

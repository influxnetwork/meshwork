/** Map builder: managed devices that hear each other through a third device, and not over a cable of their own. */
import type { GearDevice, GearInterface } from '../../types';
import { portKey } from './cables';
import type { GearIndex } from './gear-index';
import type { Identify } from './neighbour-identity';
import type { Ways } from './ways-out';

/** "ip|ifIndex" → the gear heard on that port, with the port it gave, as a name or an address (`named`). */
export type HeardOn = ReadonlyMap<string, { peer: string; remotePort?: string; named?: string }[]>;

/** The managed devices, and the gateway, heard on each port. */
export function gearHeardOn(known: Pick<GearIndex, 'devices' | 'gearId'>, identify: Identify): HeardOn {
  const heardOn = new Map<string, { peer: string; remotePort?: string; named?: string }[]>();
  for (const d of known.devices) {
    for (const n of d.neighbors) {
      const h = identify(d, n);
      if (!h.peer || !h.port || h.peer === known.gearId.get(d.ip)) continue;
      const key = `${d.ip}|${h.port.ifIndex}`;
      heardOn.set(key, [...(heardOn.get(key) ?? []), { peer: h.peer, remotePort: h.remotePort, named: n.remotePort }]);
    }
  }
  return heardOn;
}

/**
 * "ip|ifIndex|node" for the gear heard on a port through another device. A device that does not
 * keep the announcements of its neighbours to itself passes them on, so two switches plugged
 * into it hear each other as if a cable joined them. A port is one cable: the two are apart when
 * the ports they hear each other on are, for both, the way to the gateway, or when both ports
 * also hear a third device that names a different one of its ports to each.
 */
export function heardApart(known: GearIndex & Pick<Ways, 'uplink'>, heardOn: HeardOn): Set<string> {
  const { devices, gatewayNode, gearId, gearOf, uplink } = known;
  const apart = new Set<string>();
  for (const x of devices) {
    const self = gearId.get(x.ip) as string;
    for (const p of x.interfaces) {
      const here = heardOn.get(`${x.ip}|${p.ifIndex}`) ?? [];
      for (const h of here) {
        const y = gearOf.get(h.peer);
        if (!y || y === x) continue;
        const q = facingPort(y, self, h.remotePort, heardOn);
        if (!q) continue;
        const there = heardOn.get(`${y.ip}|${q.ifIndex}`) ?? [];
        const bothWayOut = self !== gatewayNode && h.peer !== gatewayNode && uplink.get(x.ip) === p.ifIndex && uplink.get(y.ip) === q.ifIndex;
        const third = here.some((e) => e.peer !== h.peer && e.peer !== self && !!e.named && there.some((o) => o.peer === e.peer && !!o.named && portKey(o.named) !== portKey(e.named)));
        if (bothWayOut || third) apart.add(`${x.ip}|${p.ifIndex}|${h.peer}`);
      }
    }
  }
  return apart;
}

/** The port on which switch `y` faces the node `self`: where it heard it, else the only one answering to the name given. */
function facingPort(y: GearDevice, self: string, remotePort: string | undefined, heardOn: HeardOn): GearInterface | undefined {
  const facing = y.interfaces.filter((i) => heardOn.get(`${y.ip}|${i.ifIndex}`)?.some((e) => e.peer === self));
  const named = remotePort ? y.interfaces.filter((i) => portKey(i.name) === portKey(remotePort)) : [];
  return facing.find((i) => named.includes(i)) ?? (facing.length === 1 ? facing[0] : !facing.length && named.length === 1 ? named[0] : undefined);
}

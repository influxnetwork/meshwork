/** What the map builder knows before any cable is drawn: the lookup tables, the nodes of the managed devices and the router that holds each network. */
import { inCidr } from '../../net/ipv4';
import { ipKey } from '../addresses';
import type { Managed } from './managed-nodes';
import type { Sources } from './sources';

/** Everything known before any cable is drawn: the lookup tables and the nodes of the managed devices. */
export interface GearIndex extends Sources, Managed {
  /** The managed router that holds the network an address is in, other than `self`: the most specific one. */
  routerOf: (ip: string, self?: string) => string | undefined;
}

/** The managed router that holds the network `ip` is in, other than `self`: the most specific one. */
function routerHolding(known: Pick<GearIndex, 'devices' | 'gearId' | 'gatewayNode' | 'sharedIps'>, ip: string, self?: string): string | undefined {
  const { devices, gearId, gatewayNode, sharedIps } = known;
  let best: Holder | undefined;
  for (const d of devices) {
    const node = gearId.get(d.ip) as string;
    if (node === self || (!d.forwarding && node !== gatewayNode)) continue;
    for (const x of d.addresses ?? []) {
      const net = `${x.ip}/${x.prefix}`;
      if (x.prefix <= 0 || x.prefix >= 32 || x.ip === '0.0.0.0' || !inCidr(ip, net)) continue;
      const found = { node, prefix: x.prefix, shared: !!d.addresses?.some((y) => sharedIps.has(y.ip) && inCidr(y.ip, net)), key: ipKey(d.ip) };
      if (holdsCloser(found, best)) best = found;
    }
  }
  return best?.node;
}

/** A router with an address in a network: how specific that network is, whether the router holds its shared address, and the router's own address as a number. */
interface Holder {
  node: string;
  prefix: number;
  shared: boolean;
  key: number;
}

/**
 * True when `found` holds a network more closely than `best`: the more specific network, then,
 * of several routers on the same network, the one that holds its shared address, then the lowest
 * address, whatever order the devices were read in.
 */
function holdsCloser(found: Holder, best: Holder | undefined): boolean {
  if (!best || found.prefix > best.prefix) return true;
  return found.prefix === best.prefix && (Number(found.shared) - Number(best.shared) || best.key - found.key) > 0;
}

/** The lookup tables with the nodes of the managed devices added. */
export function gearIndex(sources: Sources, managed: Managed): GearIndex {
  const known = { ...sources, ...managed };
  return { ...known, routerOf: (ip, self) => routerHolding(known, ip, self) };
}

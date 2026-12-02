/** Map builder stage: the devices no switch saw, each under the node that holds its network. */
import { inCidr } from '../../net/ipv4';
import type { GearDevice } from '../../types';
import { switchesFrames } from '../classify';
import { isVlanInterface } from '../vlan';
import { type Builder, type Member, assetMember, type Draft } from './draft';
import type { GearIndex } from './gear-index';
import type { Ways } from './ways-out';

/**
 * The node an address is beside its router at, when it is on the network that router's default
 * route leaves through: what the route leads to, when that is equipment that was not read and
 * the map shows it. That is the node drawn for the way out of a router that heads a tree, else
 * the node the route of the router leads to. Undefined for any other address.
 */
export function besideRouter(known: GearIndex & Pick<Ways, 'wayOut' | 'exits' | 'routeParent' | 'exitNode'>, b: Builder, ip: string): string | undefined {
  const { iface, gearOf, routerOf, wayOut, exits, routeParent, exitNode } = known;
  const router = routerOf(ip);
  const d = router ? gearOf.get(router) : undefined;
  const nextHop = d ? wayOut.get(d.ip)?.nextHop : undefined;
  if (!router || !d || !nextHop) return undefined;
  const out = d.addresses?.find((x) => x.prefix > 0 && x.prefix < 32 && inCidr(ip, `${x.ip}/${x.prefix}`) && inCidr(nextHop, `${x.ip}/${x.prefix}`));
  if (!out || routesBetweenVlans(d, out.ifIndex, iface)) return undefined;
  const beyond = exits.get(router)?.kind === 'upstream' ? exitNode.get(router) : routeParent.get(router);
  return beyond && !gearOf.has(beyond) && b.has(beyond) ? beyond : undefined;
}

/**
 * True when `ifIndex` is one of the VLANs a switch routes between: a network it serves, also
 * when its route leaves through it.
 */
function routesBetweenVlans(d: GearDevice, ifIndex: number, iface: GearIndex['iface']): boolean {
  const isSvi = (index: number) => isVlanInterface(iface(d, index)?.name);
  return switchesFrames(d) && isSvi(ifIndex) && (d.addresses ?? []).filter((x) => isSvi(x.ifIndex)).length > 1;
}

/** Groups the inventory devices no stage placed under the node that holds each. */
export function placeUnseen(known: Pick<GearIndex, 'rest' | 'gatewayNode' | 'routerOf'> & { besideOf: (ip: string) => string | undefined }, draft: Draft): void {
  const { rest, gatewayNode, routerOf, besideOf } = known;
  const { b, placed } = draft;
  // Devices no switch has seen (on the gateway's own ports or Wi-Fi, or without a MAC address).
  // Each stays with the managed router of its network, when one holds it; else with the gateway.
  // On the network a router leaves through, they are beside that router, under what its route
  // leads to.
  const unseen = new Map<string, Member[]>();
  for (const a of rest) {
    if (placed.has(a.id)) continue;
    const holder = besideOf(a.ip) ?? routerOf(a.ip) ?? gatewayNode;
    unseen.set(holder, [...(unseen.get(holder) ?? []), assetMember(a)]);
  }
  for (const [holder, list] of unseen) b.groups(holder, list, true, holder === gatewayNode ? false : `${holder}:unseen`);
}

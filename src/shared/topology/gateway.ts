/** The gateway of a network: which inventory device it is, what the managed devices say it is, and the line a shared gateway shows. */
import type { Asset, GearDevice, Network } from '../types';
import { inCidr, ipv4Number } from '../net/ipv4';
import { byIp, lower } from './addresses';
import type { SharedGateway } from './types';

/**
 * The line a card shows for the shared gateway addresses a router holds: the protocols, "active"
 * when the router answers for all of them, and the address (the first, and how many more). The
 * address comes last: it is the part a narrow card can cut short.
 */
export function gatewayLine(gateways: SharedGateway[]): string {
  const [first, ...more] = gateways;
  if (!first) return '';
  const protocols = [...new Set(gateways.map((g) => g.protocol))].join('/');
  return `${protocols}${gateways.every((g) => g.active) ? ' active' : ''} · ${first.ip}${more.length ? ` +${more.length}` : ''}`;
}

/**
 * The network's gateway in the inventory: matched by the router's MAC address, then by its IP,
 * then the lowest-addressed router or firewall.
 */
export function findGateway(network: Pick<Network, 'gatewayMac' | 'gatewayIp'>, assets: Asset[]): Asset | undefined {
  const mac = lower(network.gatewayMac);
  return (
    (mac ? assets.find((a) => lower(a.mac) === mac) : undefined) ??
    (network.gatewayIp ? assets.find((a) => a.ip === network.gatewayIp) : undefined) ??
    assets.filter((a) => a.type === 'router' || a.type === 'firewall').sort(byIp)[0]
  );
}

/**
 * The network's gateway according to its managed devices: the next hop of their default routes.
 * Layer 3 switches vote too, since they commonly point at the firewall or router. A next hop that
 * is one of the managed devices wins over one that is not (the gateway's own upstream, outside the
 * network), then the most votes, then the lowest address, so the answer does not depend on the
 * order the devices answered in. A next hop outside the scanned networks (`cidrs`, comma-separated)
 * is a router's own upstream (its internet provider), not this network's gateway, and is ignored.
 * Without default routes: the lowest-addressed routing device.
 */
export function gatewayFromGear(devices: GearDevice[], cidrs?: string): string | undefined {
  const ranges = (cidrs ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  const addressesOf = (d: GearDevice) => [d.ip, ...(d.addresses ?? []).map((a) => a.ip)];
  const known = new Set(devices.flatMap(addressesOf));
  const votes = new Map<string, number>();
  for (const d of devices) {
    const hop = d.defaultRoute?.nextHop;
    if (!hop || hop === '0.0.0.0' || addressesOf(d).includes(hop)) continue;
    if (ranges.length && !ranges.some((r) => inCidr(hop, r))) continue;
    votes.set(hop, (votes.get(hop) ?? 0) + 1);
  }
  const best = [...votes].sort((a, b) => Number(known.has(b[0])) - Number(known.has(a[0])) || b[1] - a[1] || ipv4Number(a[0]) - ipv4Number(b[0]))[0]?.[0];
  return best ?? devices.filter((d) => d.forwarding).sort((a, b) => ipv4Number(a.ip) - ipv4Number(b.ip))[0]?.ip;
}

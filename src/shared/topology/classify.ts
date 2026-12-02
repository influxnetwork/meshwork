/** What kind of thing a device or a managed device is, and the group it is drawn in. */
import { announcedType } from '../fingerprint';
import type { DeviceType, GearDevice, LldpCapability } from '../types';
import type { Category } from './types';

/** Network gear drawn on its own under the gateway; everything else is grouped by category. */
export const INFRASTRUCTURE: DeviceType[] = ['router', 'firewall', 'switch', 'ap'];

export const INFRA_ORDER: Record<string, number> = { firewall: 0, router: 1, switch: 2, ap: 3 };

export const CATEGORIES: { id: Category; label: string; types: DeviceType[] }[] = [
  { id: 'computers', label: 'Computers & servers', types: ['computer', 'laptop', 'server', 'vm', 'storage'] },
  { id: 'phones', label: 'Phones & tablets', types: ['phone', 'tablet'] },
  { id: 'printers', label: 'Printers', types: ['printer'] },
  { id: 'cameras', label: 'Cameras', types: ['camera'] },
  { id: 'media', label: 'TV & media', types: ['tv'] },
  { id: 'iot', label: 'Smart devices', types: ['iot'] },
  { id: 'other', label: 'Unidentified', types: ['unknown'] },
];

export function categoryOf(type: DeviceType): Category {
  return CATEGORIES.find((c) => c.types.includes(type))?.id ?? 'other';
}

/** Id of a device group; groups under a node other than the gateway carry that node's id. */
export function groupId(category: Category, parent?: string): string {
  return parent ? `group:${parent}:${category}` : `group:${category}`;
}

/** True when a managed device switches frames: it has bridge ports or has learned addresses. */
export const switchesFrames = (d: Pick<GearDevice, 'fdb' | 'bridgePorts'>) => !!d.bridgePorts || d.fdb.length > 0;

/**
 * What a managed device is, as listed beside the map. A device that switches frames (bridge ports
 * or learned addresses) is a switch, a layer 3 one when it also routes; a device that only routes
 * is a router. Per-VLAN MAC tables some switches publish only under VLAN-specific credentials can
 * read empty, so bridge ports count on their own.
 */
export function gearRole(d: Pick<GearDevice, 'forwarding' | 'fdb' | 'bridgePorts'>, isGateway: boolean): 'Gateway' | 'Router' | 'Switch (L3)' | 'Switch' {
  if (isGateway) return 'Gateway';
  if (d.forwarding) return switchesFrames(d) ? 'Switch (L3)' : 'Router';
  return 'Switch';
}

/** Device type of an LLDP or CDP neighbour that is not in the inventory, from its name and description. */
export function neighbourType(sysName?: string, sysDescr?: string, capabilities?: LldpCapability[]): DeviceType {
  const named = announcedType(sysName, sysDescr);
  if (!capabilities?.length) return named;
  // What a device declares over LLDP or CDP is reliable for phones and access points (both often also
  // announce "bridge" for their built-in switch); a recognised network role is kept, so a firewall
  // or router never becomes a switch.
  if (capabilities.includes('telephone')) return 'phone';
  if (capabilities.includes('wlanAccessPoint')) return 'ap';
  if (['router', 'firewall', 'ap', 'phone', 'switch'].includes(named)) return named;
  if (capabilities.includes('bridge')) return 'switch';
  if (capabilities.includes('router')) return 'router';
  return named;
}

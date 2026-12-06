/** What kind of thing a device or a managed device is, and the group it is drawn in. */
import { announcedType, readType } from '../fingerprint';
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
  { id: 'power', label: 'Power', types: ['ups'] },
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

/** The roles a managed device is listed with beside the map. */
export type GearRole = 'Gateway' | 'Firewall' | 'Access point' | 'Router' | 'Switch (L3)' | 'Switch' | 'Printer' | 'Camera' | 'Phone' | 'Storage' | 'Server' | 'Media device' | 'UPS';

/** The role of each kind of device a reading can name that is listed as that kind, whatever its tables show. */
const ROLE_SAID: Partial<Record<DeviceType, GearRole>> = {
  ap: 'Access point',
  firewall: 'Firewall',
  printer: 'Printer',
  camera: 'Camera',
  phone: 'Phone',
  storage: 'Storage',
  server: 'Server',
  tv: 'Media device',
  ups: 'UPS',
};

/** The tile each role is listed with. */
const ROLE_TILE: Record<GearRole, DeviceType> = {
  Gateway: 'router',
  Router: 'router',
  Firewall: 'firewall',
  'Access point': 'ap',
  'Switch (L3)': 'switch',
  Switch: 'switch',
  Printer: 'printer',
  Camera: 'camera',
  Phone: 'phone',
  Storage: 'storage',
  Server: 'server',
  'Media device': 'tv',
  UPS: 'ups',
};

/** The tile a managed device is listed with, from its role. */
export const gearTile = (role: GearRole): DeviceType => ROLE_TILE[role];

/**
 * What a managed device is, as listed beside the map. A device that switches frames (bridge ports
 * or learned addresses) is a switch, a layer 3 one when it also routes; a device that only routes
 * is a router. Per-VLAN MAC tables some switches publish only under VLAN-specific credentials can
 * read empty, so bridge ports count on their own. A device that says it is a switch, or a kind
 * that is not a router (an access point, a firewall, a printer), is listed as that, whatever its
 * tables show. `said` is what the device says it is; left out, it is taken from the reading.
 */
export function gearRole(d: Pick<GearDevice, 'forwarding' | 'fdb' | 'bridgePorts' | 'sysObjectId' | 'sysDescr'>, isGateway: boolean, said: DeviceType = readType(d)): GearRole {
  if (isGateway) return 'Gateway';
  const role = ROLE_SAID[said];
  if (role) return role;
  if (said === 'switch') return d.forwarding ? 'Switch (L3)' : 'Switch';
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

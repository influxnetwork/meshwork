import type { GearSnapshot } from './types/gear';
import type { ZabbixSnapshot } from './zabbix';
import { isPhysicalPort } from './topology/ports';

export interface NetworkStatusSummary {
  switchCount: number;
  portsUp: number;
  portsDown: number;
  radioBridgeCount: number;
  radioBridgesDown: number;
  unavailableNodes: number;
  activeProblems: number;
}

/** A compact, testable summary of switch ports, announced wireless bridges and monitored hosts. */
export function summarizeNetworkStatus(gear?: GearSnapshot | null, zabbix?: ZabbixSnapshot): NetworkStatusSummary {
  const switches = gear?.devices ?? [];
  const physicalPorts = switches.flatMap((device) => device.interfaces.filter((iface) => isPhysicalPort(iface.name)));
  const radioPorts = switches.flatMap((device) => {
    const interfaces = new Map(device.interfaces.map((iface) => [iface.ifIndex, iface]));
    return device.neighbors
      .filter((neighbor) => neighbor.capabilities?.some((capability) => capability === 'wlanAccessPoint' || capability === 'repeater'))
      .map((neighbor) => neighbor.localIfIndex === undefined ? undefined : interfaces.get(neighbor.localIfIndex))
      .filter((iface): iface is NonNullable<typeof iface> => !!iface);
  });
  return {
    switchCount: switches.length,
    portsUp: physicalPorts.filter((port) => port.up).length,
    portsDown: physicalPorts.filter((port) => !port.up).length,
    radioBridgeCount: radioPorts.length,
    radioBridgesDown: radioPorts.filter((port) => !port.up).length,
    unavailableNodes: zabbix?.hosts.filter((host) => host.enabled && host.availability === 'unavailable').length ?? 0,
    activeProblems: zabbix?.problems.length ?? 0,
  };
}

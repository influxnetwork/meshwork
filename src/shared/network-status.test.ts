import { describe, expect, it } from 'vitest';
import type { GearSnapshot } from './types/gear';
import { summarizeNetworkStatus } from './network-status';
import { normalizeZabbixSnapshot } from './zabbix';

describe('summarizeNetworkStatus', () => {
  it('counts physical port states, down radio bridges, unavailable hosts, and current problems', () => {
    const gear: GearSnapshot = {
      networkId: 'network-1',
      collectedAt: '2026-01-01T00:00:00.000Z',
      probed: 1,
      devices: [{
        ip: '10.0.0.1',
        sysName: 'switch-a',
        interfaces: [
          { ifIndex: 1, name: 'Gi1/0/1', up: true },
          { ifIndex: 2, name: 'Gi1/0/2', up: false },
          { ifIndex: 3, name: 'Loopback0', up: false },
        ],
        neighbors: [
          { sysName: 'radio-a', localPort: 'Gi1/0/2', localIfIndex: 2, capabilities: ['wlanAccessPoint'] },
          { sysName: 'switch-b', localPort: 'Gi1/0/1', localIfIndex: 1, capabilities: ['bridge'] },
          { sysName: 'radio-unknown', localPort: 'Gi1/0/3', capabilities: ['repeater'] },
        ],
        fdb: [],
        arp: [],
      }],
    };
    const zabbix = normalizeZabbixSnapshot(
      [{ hostid: '12', status: '0', available: '2' }, { hostid: '13', status: '1', available: '2' }],
      [],
      [{ eventid: '90', hosts: [{ hostid: '12' }] }],
    );

    expect(summarizeNetworkStatus(gear, zabbix)).toEqual({
      switchCount: 1,
      portsUp: 1,
      portsDown: 1,
      radioBridgeCount: 1,
      radioBridgesDown: 1,
      unavailableNodes: 1,
      activeProblems: 1,
    });
  });
});

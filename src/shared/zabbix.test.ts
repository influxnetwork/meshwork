import { expect, it } from 'vitest';
import {
  normalizeZabbixHosts,
  normalizeZabbixProblems,
  normalizeZabbixTriggers,
  normalizeZabbixSnapshot,
  zabbixStatusByAddress,
} from './zabbix';

it('normalizes enabled and disabled hosts, de-duplicates addresses, and skips malformed records', () => {
    expect(normalizeZabbixHosts([
      {
        hostid: '12',
        host: 'switch-a',
        name: 'Switch A',
        status: '0',
        available: '2',
        interfaces: [{ ip: '10.0.0.2', dns: '' }, { ip: '10.0.0.2', dns: 'switch-a.local' }],
      },
      { hostid: '13', host: 'retired', status: '1', available: '1' },
      { hostid: '', name: 'invalid' },
      null,
    ])).toEqual([
      {
        id: '12',
        host: 'switch-a',
        name: 'Switch A',
        enabled: true,
        availability: 'unavailable',
        addresses: ['10.0.0.2', 'switch-a.local'],
      },
      {
        id: '13',
        host: 'retired',
        name: 'retired',
        enabled: false,
        availability: 'unknown',
        addresses: [],
      },
    ]);
});

it('clamps trigger/problem severities and preserves event time and acknowledgement', () => {
    expect(normalizeZabbixTriggers([
      { triggerid: '4', description: 'Link down', priority: '9', value: '1', status: '0', hosts: [{ hostid: '12' }] },
      { triggerid: '5', priority: '-1', value: '0', status: '1', hosts: [] },
    ])).toEqual([
      { id: '4', description: 'Link down', severity: 5, active: true, enabled: true, hosts: ['12'] },
      { id: '5', description: 'Unnamed trigger', severity: 0, active: false, enabled: false, hosts: [] },
    ]);
    expect(normalizeZabbixProblems([
      { eventid: '90', objectid: '4', name: 'Link down', severity: '4', acknowledged: '1', clock: '1700000000', hosts: [{ hostid: '12' }] },
      { eventid: '', clock: '0' },
    ])).toEqual([
      {
        id: '90',
        triggerId: '4',
        name: 'Link down',
        severity: 4,
        acknowledged: true,
        startedAt: '2023-11-14T22:13:20.000Z',
        hosts: ['12'],
      },
    ]);
});

it('indexes unavailable hosts and current problems by normalized address', () => {
    const snapshot = normalizeZabbixSnapshot(
      [{ hostid: '12', status: '0', available: '2', interfaces: [{ ip: '10.0.0.2' }] }],
      [],
      [{ eventid: '90', hosts: [{ hostid: '12' }] }],
      '2026-01-01T00:00:00.000Z',
    );
    expect(zabbixStatusByAddress(snapshot).get('10.0.0.2')).toEqual({ unavailable: true, problems: 1 });
    expect(zabbixStatusByAddress().size).toBe(0);
});

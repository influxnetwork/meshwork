/** Normalized, secret-free data returned by the Zabbix integration. */
export interface ZabbixHost {
  id: string;
  host: string;
  name: string;
  enabled: boolean;
  availability: 'available' | 'unavailable' | 'unknown';
  addresses: string[];
}

export interface ZabbixTrigger {
  id: string;
  description: string;
  severity: number;
  active: boolean;
  enabled: boolean;
  hosts: string[];
}

export interface ZabbixProblem {
  id: string;
  triggerId: string;
  name: string;
  severity: number;
  acknowledged: boolean;
  startedAt: string;
  hosts: string[];
}

export interface ZabbixSnapshot {
  collectedAt: string;
  hosts: ZabbixHost[];
  triggers: ZabbixTrigger[];
  problems: ZabbixProblem[];
}

export interface ZabbixConfigStatus {
  endpoint?: string;
  configured: boolean;
  locked?: true;
  updatedAt?: string;
}

type JsonRecord = Record<string, unknown>;

const record = (value: unknown): JsonRecord | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : undefined;

const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const numeric = (value: unknown, fallback = 0) => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : fallback;
  return Number.isFinite(parsed) ? parsed : fallback;
};
const records = (value: unknown) => (Array.isArray(value) ? value.map(record).filter((item): item is JsonRecord => !!item) : []);
const idList = (value: unknown) => records(value).map((item) => text(item.hostid)).filter(Boolean);

/** Converts Zabbix's host/interface fields into stable app-level availability states. */
export function normalizeZabbixHosts(value: unknown): ZabbixHost[] {
  return records(value).flatMap((host) => {
    const id = text(host.hostid);
    if (!id) return [];
    const interfaceAddresses = records(host.interfaces)
      .flatMap((iface) => [text(iface.ip), text(iface.dns)])
      .filter(Boolean);
    const agentAvailability = numeric(host.available, 0);
    const enabled = numeric(host.status, 0) === 0;
    return [{
      id,
      host: text(host.host, id),
      name: text(host.name, text(host.host, id)),
      enabled,
      availability: !enabled ? 'unknown' : agentAvailability === 1 ? 'available' : agentAvailability === 2 ? 'unavailable' : 'unknown',
      addresses: [...new Set(interfaceAddresses)],
    }];
  });
}

/** Converts Zabbix trigger data without relying on localized severity names. */
export function normalizeZabbixTriggers(value: unknown): ZabbixTrigger[] {
  return records(value).flatMap((trigger) => {
    const id = text(trigger.triggerid);
    if (!id) return [];
    return [{
      id,
      description: text(trigger.description, 'Unnamed trigger'),
      severity: Math.max(0, Math.min(5, numeric(trigger.priority))),
      active: numeric(trigger.value) === 1,
      enabled: numeric(trigger.status) === 0,
      hosts: idList(trigger.hosts),
    }];
  });
}

/** Converts current Zabbix problems, preserving acknowledgement and event time. */
export function normalizeZabbixProblems(value: unknown): ZabbixProblem[] {
  return records(value).flatMap((problem) => {
    const id = text(problem.eventid);
    if (!id) return [];
    const seconds = numeric(problem.clock);
    return [{
      id,
      triggerId: text(problem.objectid),
      name: text(problem.name, 'Unnamed problem'),
      severity: Math.max(0, Math.min(5, numeric(problem.severity))),
      acknowledged: numeric(problem.acknowledged) === 1,
      startedAt: seconds > 0 ? new Date(seconds * 1000).toISOString() : '',
      hosts: idList(problem.hosts),
    }];
  });
}

export function normalizeZabbixSnapshot(hosts: unknown, triggers: unknown, problems: unknown, collectedAt = new Date().toISOString()): ZabbixSnapshot {
  return {
    collectedAt,
    hosts: normalizeZabbixHosts(hosts),
    triggers: normalizeZabbixTriggers(triggers),
    problems: normalizeZabbixProblems(problems),
  };
}

/** Host status indexed by each configured IP address for map overlays. */
export function zabbixStatusByAddress(snapshot?: ZabbixSnapshot): Map<string, { unavailable: boolean; problems: number }> {
  const result = new Map<string, { unavailable: boolean; problems: number }>();
  if (!snapshot) return result;
  const problemsByHost = new Map<string, number>();
  for (const problem of snapshot.problems) for (const hostId of problem.hosts) problemsByHost.set(hostId, (problemsByHost.get(hostId) ?? 0) + 1);
  for (const host of snapshot.hosts) {
    for (const address of host.addresses) {
      const key = address.trim().toLowerCase();
      if (!key) continue;
      const current = result.get(key);
      result.set(key, {
        unavailable: !!current?.unavailable || (host.enabled && host.availability === 'unavailable'),
        problems: (current?.problems ?? 0) + (problemsByHost.get(host.id) ?? 0),
      });
    }
  }
  return result;
}

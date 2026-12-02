/** The order of devices in a list, by one of its columns. */
import type { Asset } from '@shared/types';
import { displayName, topSeverity, typeLabel } from '../ui';

export type SortKey = 'name' | 'ip' | 'mac' | 'vendor' | 'type' | 'risk' | 'seen';

const ipValue = (ip: string) => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
const riskValue = (a: Asset) => (a.risks.length ? { high: 3, medium: 2, low: 1 }[topSeverity(a) ?? 'low'] : 0);

/** Orders two assets by one column; callers multiply by 1 or -1 for direction. */
export function compareAssets(a: Asset, b: Asset, key: SortKey): number {
  switch (key) {
    case 'name':
      return displayName(a).localeCompare(displayName(b));
    case 'ip':
      return ipValue(a.ip) - ipValue(b.ip);
    case 'mac':
      return (a.mac ?? '~').localeCompare(b.mac ?? '~');
    case 'vendor':
      return (a.vendor ?? '~').localeCompare(b.vendor ?? '~');
    case 'type':
      return typeLabel(a.type).localeCompare(typeLabel(b.type));
    case 'risk':
      return riskValue(a) - riskValue(b) || a.risks.length - b.risks.length;
    case 'seen':
      return Date.parse(a.lastSeen) - Date.parse(b.lastSeen);
  }
}

/** The access points the WiFi page lists. */
import { useMemo, useState } from 'react';
import type { WifiBand } from '@shared/types';
import { matchesSecurity, type SecurityFilter, type SeenNetwork } from '../wifi-model';

export type BandFilter = 'all' | WifiBand;
export type SortKey = 'ssid' | 'channel' | 'signal' | 'security' | 'generation' | 'seen';

/** The column the list is sorted by, upwards (1) or downwards (-1). */
export interface Sort {
  key: SortKey;
  dir: 1 | -1;
}

/** What an access point is compared by, for each column. */
function sortValue(n: SeenNetwork, key: SortKey): number | string {
  switch (key) {
    case 'ssid':
      return (n.ssid ?? '~').toLowerCase();
    case 'channel':
      return n.channel?.number ?? 0;
    case 'signal':
      return n.rssi;
    case 'security':
      return n.security[0] ?? '';
    case 'generation':
      return n.generation ?? 0;
    case 'seen':
      return n.lastSeen;
  }
}

/** True when the name, the address, the vendor, the note or the channel of an access point contains the text, in lower case. */
function matches(n: SeenNetwork, q: string, notes: Record<string, string>): boolean {
  if (!q) return true;
  return [n.ssid, n.bssid, n.vendor, n.bssid ? notes[n.bssid] : undefined, String(n.channel?.number ?? '')].some((v) => v?.toLowerCase().includes(q));
}

/** The access points the band, the security and the text leave, in the order asked; and how many there are on each band. */
export function useNetworkList(seen: SeenNetwork[], notes: Record<string, string>) {
  const [band, setBand] = useState<BandFilter>('all');
  const [security, setSecurity] = useState<SecurityFilter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>({ key: 'signal', dir: -1 });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = seen
      .filter((n) => band === 'all' || n.channel?.band === band)
      .filter((n) => matchesSecurity(n, security))
      .filter((n) => matches(n, q, notes));
    return [...list].sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [seen, band, security, query, sort, notes]);

  const counts = useMemo(() => {
    const c: Record<BandFilter, number> = { all: 0, '2.4': 0, '5': 0, '6': 0 };
    for (const n of seen) {
      c.all++;
      if (n.channel?.band) c[n.channel.band]++;
    }
    return c;
  }, [seen]);

  return { band, setBand, security, setSecurity, query, setQuery, sort, setSort, rows, counts };
}

/** What `useNetworkList` gives. */
export type NetworkList = ReturnType<typeof useNetworkList>;

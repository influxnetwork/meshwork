/** The devices the Network Inventory page lists. */
import { useMemo, useState } from 'react';
import type { Asset, DeviceType } from '@shared/types';
import { useStore } from '../store';
import { typeLabel } from '../ui';
import type { Sort } from './SortHeader';
import { compareAssets } from './sort';

export type Filter = 'all' | 'risks' | 'new';

/** True when a device passes the filter chosen: every device, those with risks, or the new ones. */
const passes = (a: Asset, filter: Filter) => filter === 'all' || (filter === 'risks' ? a.risks.length > 0 : a.isNew);

/** True when any of what the list shows of a device (names, addresses, vendor, system, type, ports) contains the text searched, in lower case. */
function matches(a: Asset, q: string): boolean {
  if (!q) return true;
  const shown = [a.hostname, a.ip, a.mac, a.vendor, a.os, typeLabel(a.type), ...a.ports.map((p) => `${p.port} ${p.service}`), ...(a.ipv6 ?? []).map((x) => x.address)];
  return shown.some((v) => v?.toLowerCase().includes(q));
}

/**
 * The devices of the network chosen (or of every network), and those of them the search, the
 * filter and the type leave, in the order asked. With them, what the page tells about the list.
 */
export function useInventoryList() {
  const assets = useStore((s) => s.assets);
  const runs = useStore((s) => s.runs);
  const networks = useStore((s) => s.networks);
  const networkFilter = useStore((s) => s.networkFilter);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [type, setType] = useState<DeviceType | 'any'>('any');
  const [sort, setSort] = useState<Sort>({ key: 'ip', dir: 1 });

  const everything = useMemo(() => Object.values(assets), [assets]);
  const network = networkFilter === 'all' ? undefined : networks.find((n) => n.id === networkFilter);
  const all = useMemo(() => (network ? everything.filter((a) => a.networkId === network.id) : everything), [everything, network]);
  const networkName = useMemo(() => Object.fromEntries(networks.map((n) => [n.id, n.name])), [networks]);
  const lastScan = network ? network.lastScanAt : runs[0]?.startedAt;
  const types = useMemo(() => [...new Set(all.map((a) => a.type))].sort(), [all]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all
      .filter((a) => passes(a, filter))
      .filter((a) => type === 'any' || a.type === type)
      .filter((a) => matches(a, q))
      .sort((a, b) => compareAssets(a, b, sort.key) * sort.dir);
  }, [all, query, filter, type, sort]);

  return { everything, networks, network, all, networkName, lastScan, types, rows, query, setQuery, filter, setFilter, type, setType, sort, setSort };
}

/** What `useInventoryList` gives. */
export type InventoryList = ReturnType<typeof useInventoryList>;

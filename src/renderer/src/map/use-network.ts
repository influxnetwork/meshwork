/** The network the map shows, and the addresses of this computer on it. */
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { NETWORK_KEY } from './prefs';

/**
 * The networks, latest scan first, and the one the map shows: the one chosen last, else the one
 * scanned last. A request from another module to show one device opens its network.
 */
export function useNetworkChoice() {
  const networks = useStore((s) => s.networks);
  const toast = useStore((s) => s.toast);
  const sorted = useMemo(() => [...networks].sort((a, b) => b.lastScanAt.localeCompare(a.lastScanAt)), [networks]);
  const [networkId, setNetworkId] = useState<string | undefined>(() => {
    const asked = useStore.getState().mapFocus?.networkId;
    if (asked) localStorage.setItem(NETWORK_KEY, asked);
    return asked ?? localStorage.getItem(NETWORK_KEY) ?? undefined;
  });
  const network = sorted.find((n) => n.id === networkId) ?? sorted[0];
  const chooseNetwork = (id: string) => {
    setNetworkId(id);
    localStorage.setItem(NETWORK_KEY, id);
  };
  /** Opens the map of the network with this range when it has been scanned; says so when it has not. */
  const openScanned = (cidr: string) => {
    const other = sorted.find((x) => x.cidr === cidr);
    if (other) chooseNetwork(other.id);
    else toast('error', `${cidr} has not been scanned yet. Scan it in Discover to draw its map.`);
  };
  return { sorted, network, chooseNetwork, openScanned };
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((ip, i) => ip === b[i]);

/** This computer's addresses, to mark where the map is drawn from. They are read again for each network. */
export function useSelfIps(networkId: string | undefined): string[] {
  const [selfIps, setSelfIps] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void window.api.scan
      .localTargets()
      .then((list) => {
        const next = list.map((t) => t.address);
        // The same addresses keep the same list, so the map is not rebuilt for nothing.
        if (alive) setSelfIps((prev) => (sameList(prev, next) ? prev : next));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [networkId]);
  return selfIps;
}

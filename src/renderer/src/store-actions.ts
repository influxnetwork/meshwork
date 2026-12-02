/** The actions of the store that ask the main process for something: the networks, the inventory and the scans. */
import { cleanError } from './clean-error';
import type { GetState, SetState, State } from './store-types';

/** Renaming a network, and removing one with its devices and its runs. */
export function networkActions(set: SetState, get: GetState): Pick<State, 'renameNetwork' | 'removeNetwork'> {
  return {
    renameNetwork: async (id, name) => {
      try {
        const network = await window.api.inventory.renameNetwork(id, name);
        set((s) => ({ networks: s.networks.map((n) => (n.id === id ? network : n)) }));
      } catch (err) {
        get().toast('error', cleanError(err));
      }
    },

    removeNetwork: async (id) => {
      const network = get().networks.find((n) => n.id === id);
      await window.api.inventory.removeNetwork(id);
      set((s) => {
        const assets = Object.fromEntries(Object.entries(s.assets).filter(([, a]) => a.networkId !== id));
        return {
          assets,
          networks: s.networks.filter((n) => n.id !== id),
          runs: s.runs.filter((r) => r.networkId !== id),
          networkFilter: s.networkFilter === id ? 'all' : s.networkFilter,
          selectedId: s.selectedId && assets[s.selectedId] ? s.selectedId : undefined,
          scan: s.scan.networkId === id ? { running: s.scan.running, seen: [] } : s.scan,
        };
      });
      if (network) get().toast('info', `Deleted ${network.name} and its devices.`);
    },
  };
}

/** Loading the inventory at the start, and removing a run or a device from it. */
export function inventoryActions(set: SetState, get: GetState): Pick<State, 'removeRun' | 'load' | 'removeAsset'> {
  return {
    removeRun: async (id) => {
      try {
        await window.api.inventory.removeRun(id);
        set((s) => ({ runs: s.runs.filter((r) => r.runId !== id) }));
      } catch (err) {
        get().toast('error', cleanError(err));
      }
    },

    load: async () => {
      const [info, list, runs, networks, vendors, local] = await Promise.all([
        window.api.app.info(),
        window.api.inventory.list(),
        window.api.inventory.runs(),
        window.api.inventory.networks(),
        window.api.vendors.status(),
        window.api.scan.localTargets(),
      ]);
      const assets = Object.fromEntries(list.map((a) => [a.id, a]));
      set({ info, assets, runs, networks, vendors, selectedId: list[0]?.id });
      // Costly effects (glows, soft shadows) are dropped when drawing without a graphics card.
      document.documentElement.dataset.gfx = info.lowGraphics ? 'low' : 'full';
      if (!get().settings.targets && local[0]) get().setSettings({ targets: local[0].cidr });
    },

    removeAsset: async (id) => {
      await window.api.inventory.remove(id);
      set((s) => {
        const assets = { ...s.assets };
        delete assets[id];
        return {
          assets,
          selectedId: s.selectedId === id ? undefined : s.selectedId,
          scan: { ...s.scan, seen: s.scan.seen.filter((x) => x !== id) },
        };
      });
    },
  };
}

/** Starting a scan, on its own or into a network, and stopping it. */
export function scanActions(set: SetState, get: GetState): Pick<State, 'startScan' | 'scanInto' | 'cancelScan'> {
  return {
    startScan: async () => {
      const { settings } = get();
      try {
        set({ scan: { running: true, seen: [], progress: undefined } });
        const { runId } = await window.api.scan.start(settings);
        set((s) => ({ scan: { ...s.scan, runId } }));
      } catch (err) {
        const message = cleanError(err);
        set({ scan: { running: false, seen: [], error: message } });
        get().toast('error', message);
      }
    },

    scanInto: async (networkId, targets) => {
      const { settings, scan } = get();
      if (scan.running) {
        get().toast('info', 'A scan is already running. Try again when it finishes.');
        return;
      }
      try {
        set({ scan: { running: true, seen: [], progress: undefined } });
        const { runId } = await window.api.scan.start({ ...settings, targets, intoNetwork: networkId });
        set((s) => ({ scan: { ...s.scan, runId } }));
      } catch (err) {
        const message = cleanError(err);
        set({ scan: { running: false, seen: [], error: message } });
        get().toast('error', message);
      }
    },

    cancelScan: async () => {
      const { runId } = get().scan;
      if (runId) await window.api.scan.cancel(runId);
    },
  };
}

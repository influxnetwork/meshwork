/** What each event of a scan, sent by the main process, changes in the store. */
import type { ScanEvent, ScanSummary } from '@shared/types';
import type { GetState, SetState } from './store-types';

/** The end of a scan: its summary heads the history and a note says what it found. */
function onDone(s: ScanSummary, set: SetState, get: GetState): void {
  if (s.discarded) {
    // The network was deleted while the scan ran: the scan ends with nothing saved or listed.
    set((st) => ({ scan: { ...st.scan, running: false, networkId: undefined, seen: [] } }));
    get().toast('info', 'Scan stopped: its network was deleted.');
    return;
  }
  set((st) => ({ scan: { ...st.scan, running: false, summary: s }, runs: [s, ...st.runs.filter((r) => r.runId !== s.runId)] }));
  const where = get().networks.find((n) => n.id === s.networkId)?.name;
  get().toast(
    s.status === 'done' ? 'success' : 'info',
    (s.status === 'done'
      ? `Scan finished: ${s.live} devices, ${s.newAssets} new, ${s.risks} risks.`
      : `Scan stopped after finding ${s.live} devices.`) + (where ? ` Saved to ${where}.` : ''),
  );
}

export function applyEvent(event: ScanEvent, set: SetState, get: GetState): void {
  switch (event.type) {
    case 'progress':
      set((s) => (event.progress.runId === s.scan.runId || s.scan.running ? { scan: { ...s.scan, runId: event.progress.runId, progress: event.progress } } : {}));
      return;
    case 'network': {
      const n = event.network;
      set((s) => ({
        networks: [n, ...s.networks.filter((x) => x.id !== n.id)],
        scan: event.runId === s.scan.runId || s.scan.running ? { ...s.scan, networkId: n.id } : s.scan,
      }));
      return;
    }
    case 'network-removed':
      set((s) => ({
        networks: s.networks.filter((n) => n.id !== event.networkId),
        networkFilter: s.networkFilter === event.networkId ? 'all' : s.networkFilter,
        scan: s.scan.networkId === event.networkId ? { ...s.scan, networkId: undefined } : s.scan,
      }));
      return;
    case 'asset': {
      const a = event.asset;
      set((s) => ({
        assets: { ...s.assets, [a.id]: a },
        scan: a.lastRunId === s.scan.runId && !s.scan.seen.includes(a.id) ? { ...s.scan, seen: [a.id, ...s.scan.seen] } : s.scan,
      }));
      return;
    }
    case 'done':
      onDone(event.summary, set, get);
      return;
    case 'error':
      set((st) => ({ scan: { ...st.scan, running: false, error: event.message } }));
      get().toast('error', event.message);
      return;
    // Sent by the scanner to the main process only: they never reach the window.
    case 'host':
    case 'network-identity':
      return;
  }
}

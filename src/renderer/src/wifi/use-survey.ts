/** The survey of the WiFi page: scans repeated every few seconds while the page is open. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WifiReport } from '@shared/types';
import { cleanError } from '../store';
import { mergeScan, type SeenNetwork, type SignalSample } from '../wifi-model';
import { HISTORY_MS } from './SignalHistory';

export const SCAN_EVERY_MS = 5000;

/**
 * One scan at a time, and what the scans have given so far: the last report, every access point
 * seen (kept for `keepMinutes` after it stops being reported), when the last scan with networks
 * was, and the signal of the connection over time.
 */
function useScan(keepMinutes: number) {
  const [report, setReport] = useState<WifiReport>();
  const [seen, setSeen] = useState<SeenNetwork[]>([]);
  const [lastScanAt, setLastScanAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string>();
  const [history, setHistory] = useState<SignalSample[]>([]);
  const busy = useRef(false);
  const keepMs = useRef(keepMinutes * 60_000);
  keepMs.current = keepMinutes * 60_000;

  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await window.api.wifi.scan();
      const t = Date.now();
      setError(undefined);
      setReport(next);
      setNow(t);
      // macOS throttles back-to-back scans and may return an empty list; that is not "all gone".
      if (next.networks.length > 0 || !next.poweredOn) {
        setLastScanAt(t);
        setSeen((prev) => mergeScan(prev, next.networks, t, { keepMs: keepMs.current, historyMs: HISTORY_MS }));
      }
      const rssi = next.connection?.rssi;
      if (rssi !== undefined && rssi < 0) {
        setHistory((h) => [...h.filter((p) => t - p.t < HISTORY_MS), { t, rssi }]);
      }
    } catch (err) {
      setError(cleanError(err));
    } finally {
      busy.current = false;
    }
  }, []);

  return { report, seen, setSeen, lastScanAt, now, setNow, error, history, scan };
}

/** The survey: a scan when the page opens and every few seconds after, unless paused. */
export function useSurvey(keepMinutes: number) {
  const { report, seen, setSeen, lastScanAt, now, setNow, error, history, scan } = useScan(keepMinutes);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    void scan();
    if (paused) return;
    const timer = setInterval(() => void scan(), SCAN_EVERY_MS);
    return () => clearInterval(timer);
  }, [scan, paused]);

  // Keeps "last seen" ages current while scanning is paused.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [setNow]);

  // A shorter retention applies right away instead of at the next scan.
  useEffect(() => {
    setSeen((prev) => prev.filter((n) => n.lastSeen >= lastScanAt || Date.now() - n.lastSeen <= keepMinutes * 60_000));
  }, [keepMinutes, lastScanAt, setSeen]);

  return { report, seen, lastScanAt, now, error, history, scan, paused, setPaused };
}

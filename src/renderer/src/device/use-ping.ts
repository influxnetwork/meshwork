/** A series of four pings to a device, started from its drawer. */
import { useState } from 'react';
import type { PingResult } from '@shared/types';
import { cleanError, useStore } from '../store';

/**
 * The state of the ping panel: whether a series is running, its result and whether the panel is
 * open. `ping` opens the panel and runs a series; a series that fails closes it and tells why.
 */
export function usePing() {
  const toast = useStore((s) => s.toast);
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult>();
  const [pingOpen, setPingOpen] = useState(false);
  const ping = async (ip: string) => {
    setPinging(true);
    setPingOpen(true);
    setPingResult(undefined);
    try {
      setPingResult(await window.api.actions.ping(ip));
    } catch (err) {
      setPingOpen(false);
      toast('error', cleanError(err));
    } finally {
      setPinging(false);
    }
  };
  return { pinging, pingResult, pingOpen, ping, closePing: () => setPingOpen(false) };
}

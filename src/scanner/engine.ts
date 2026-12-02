/** The scan engine: finds the devices on the targets, names them, checks their ports, asks them what they are and classifies them. Each phase has its module under `phases`. */
import { analyse, readNeighbours6 } from './phases/analysis-phase';
import { identifyHosts } from './phases/identify-phase';
import { findHosts } from './phases/liveness';
import { resolveNames } from './phases/names';
import { identifyNetwork } from './phases/network';
import { scanPorts } from './phases/port-scan';
import { finish, startScan, type EngineOptions } from './phases/scan';

export { TIMING, portsFor, type EngineOptions } from './phases/scan';
export { parseDefaultGateways, defaultGateways, subnetOf, inSubnet, localInterfaces, type LocalInterface } from '../node/interfaces';
export { networkIdentity } from './phases/network';
export { macGaps, silentAddresses, subnetsInTable } from './phases/liveness';
export { ADAPTIVE_MIN_PORTS, MIN_PORT_WAIT_MS, PortWait, portChecks, countPortChecks } from './phases/port-scan';
export { identifyInterfaces } from './phases/identify-phase';

/** Runs a scan. Stopping it (the signal) ends it after the phase in progress, with what was found so far. */
export async function runScan(opts: EngineOptions): Promise<void> {
  const scan = startScan(opts);
  const { signal } = scan;
  const local = await identifyNetwork(scan);
  await findHosts(scan, local);
  if (signal.aborted) return finish(scan, 'cancelled');
  const neighbors6 = await readNeighbours6(scan, local);
  const live = [...scan.hosts.values()];
  if (scan.settings.resolveNames) {
    await resolveNames(scan, live);
    if (signal.aborted) return finish(scan, 'cancelled');
  }
  // A scan with no ports to check goes on to its end even when stopped: nothing is left that takes time.
  if ((await scanPorts(scan, live)) && signal.aborted) return finish(scan, 'cancelled');
  if (await identifyHosts(scan, local, live)) return finish(scan, 'cancelled');
  analyse(scan, local, live, neighbors6);
  finish(scan, 'done');
}

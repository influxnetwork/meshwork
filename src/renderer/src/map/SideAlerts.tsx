/** What the reading of a network found, told beside the map: loops, links whose ends disagree and networks that were not scanned. */
import { AlertTriangle, Search } from 'lucide-react';
import type { GearSnapshot } from '@shared/types';
import { describeLoop, type NetworkLoop } from '@shared/loops';
import { describeMismatch, findLinkMismatches, mismatchAdvice } from '@shared/link-mismatch';
import type { UnscannedNetwork } from '@shared/unscanned';

/** How an alert shows where it is on the map. */
interface ShowOnMap {
  /** Node that draws a device read over SNMP. */
  gearNodeId: (ip: string) => string | undefined;
  focusNode: (id: string) => void;
}

/** The loops found on the switches. */
export function LoopAlerts({ loops, gearNodeId, focusNode }: ShowOnMap & { loops: NetworkLoop[] }) {
  return (
    <>
      {loops.map((loop) => {
        const nodeId = gearNodeId(loop.switchIp);
        return (
          <div key={loop.switchIp} className="map-loop" role="alert">
            <p>
              <AlertTriangle className="icon" aria-hidden /> <b>Loop on {loop.switchName ?? loop.switchIp}:</b> {describeLoop(loop)}.
            </p>
            <p className="muted">
              The switch may block one of these ports to protect the network, and devices behind it can lose their connection or never get an address. Unplug
              one of the cables, then read the devices again.
            </p>
            {nodeId && (
              <button className="btn sm" onClick={() => focusNode(nodeId)}>
                Show the switch
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

/** The links whose two ends are set differently. */
export function MismatchAlerts({ gear, gearNodeId, focusNode }: ShowOnMap & { gear: GearSnapshot | null }) {
  const mismatches = findLinkMismatches(gear?.devices ?? []);
  return (
    <>
      {mismatches.map((m) => {
        const nodeId = m.local.ip ? gearNodeId(m.local.ip) : undefined;
        return (
          <div key={`${m.kind}|${m.local.ip}|${m.local.port}`} className="map-loop" role="alert">
            <p>
              <AlertTriangle className="icon" aria-hidden /> <b>{m.kind === 'nativeVlan' ? 'Native VLAN mismatch' : 'Duplex mismatch'}:</b> {describeMismatch(m)}.
            </p>
            <p className="muted">{mismatchAdvice(m.kind)}</p>
            {nodeId && (
              <button className="btn sm" onClick={() => focusNode(nodeId)}>
                Show on the map
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

/** The networks the managed routers hold that were not scanned, each offered to be scanned. */
export function UnscannedNotice({ unscanned, scanning, scanNetwork }: { unscanned: UnscannedNetwork[]; scanning: boolean; scanNetwork: (cidr: string) => void }) {
  return (
    <>
      {unscanned.length > 0 && (
        <div className="map-unscanned">
          <p>
            <Search className="icon" aria-hidden /> <b>{unscanned.length === 1 ? 'A network was not scanned' : `${unscanned.length} networks were not scanned`}.</b> The devices read over SNMP are on{' '}
            {unscanned.length === 1 ? 'it' : 'them'}; scanning adds what is there to this map.
          </p>
          <ul>
            {unscanned.slice(0, 6).map((u) => (
              <li key={u.cidr}>
                <span>
                  <b>{u.cidr}</b>
                  <small>
                    {u.seen ? `${u.seen} ${u.seen === 1 ? 'device' : 'devices'} seen · ` : ''}
                    {u.device}
                    {u.port ? ` ${u.port}` : ''}
                    {u.nextHop ? ` · way out via ${u.nextHop}` : ''}
                  </small>
                </span>
                <button className="btn sm" disabled={scanning} onClick={() => scanNetwork(u.cidr)}>
                  Scan
                </button>
              </li>
            ))}
          </ul>
          {scanning && <p className="muted">Scanning…</p>}
        </div>
      )}
    </>
  );
}

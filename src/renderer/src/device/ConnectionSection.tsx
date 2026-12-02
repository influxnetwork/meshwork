import type { DeviceDetailsInput } from '@shared/device-details';
import type { ConnectionRow } from '../map-model';

/** Where a device is plugged in: the device above it, the switch port, VLAN, PoE and the path up. */
export function ConnectionSection({ row }: { row: ConnectionRow }) {
  return (
    <>
      <div className="section-title">Connection</div>
      <dl className="kv">
        {row.connectedTo && (
          <>
            <dt>Connected to</dt>
            <dd>
              {row.connectedTo.name}
              {row.connectedTo.ip && <span className="muted mono"> · {row.connectedTo.ip}</span>}
            </dd>
          </>
        )}
        {row.switch && (
          <>
            <dt>Switch port</dt>
            <dd>
              {row.switchPort ? <span className="mono">{row.switchPort}</span> : <span className="muted">Unknown port</span>}
              <span className="muted"> on {row.switch.name}</span>
            </dd>
          </>
        )}
        {row.vlan !== undefined && (
          <>
            <dt>VLAN</dt>
            <dd>{row.vlan}</dd>
          </>
        )}
        {row.poeWatts !== undefined && (
          <>
            <dt>PoE</dt>
            <dd>{row.poeWatts} W</dd>
          </>
        )}
        {row.path && (
          <>
            <dt>Path</dt>
            <dd className="conn-path">{row.path}</dd>
          </>
        )}
        <dt>Source</dt>
        <dd>{row.confirmed ? 'Seen by a switch' : <span className="muted">Assumed from device roles</span>}</dd>
      </dl>
    </>
  );
}

/** A connection as the copied text of a device tells it. */
export function connectionDetails(row: ConnectionRow): NonNullable<DeviceDetailsInput['connection']> {
  return { path: row.path, switchName: row.switch?.name, switchPort: row.switchPort, vlan: row.vlan, poeWatts: row.poeWatts, confirmed: row.confirmed };
}

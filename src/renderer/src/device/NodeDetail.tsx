import { Globe, RadioTower, X } from 'lucide-react';
import type { DeviceType } from '@shared/types';
import type { ConnectionRow, NodeFacts } from '../map-model';
import { cleanError, useStore } from '../store';
import { Copyable, DeviceTile, typeLabel } from '../ui';
import { ConnectionSection, connectionDetails } from './ConnectionSection';
import { DeviceSectionTitle } from './DeviceSectionTitle';
import { GearRows, type GearFacts } from './GearRows';
import { PingPanel } from './PingPanel';
import { usePing } from './use-ping';

/** How many devices are drawn behind a segment or an access point. */
function BehindRow({ behind }: { behind?: number }) {
  if (behind === undefined) return null;
  return (
    <>
      <dt>Behind it</dt>
      <dd>
        {behind} {behind === 1 ? 'device' : 'devices'}
      </dd>
    </>
  );
}

/** The top of the drawer: the picture of the device, its name and addresses, its type, and the close button. */
function NodeHead({ facts, type, onClose }: { facts: NodeFacts; type: DeviceType; onClose: () => void }) {
  return (
    <div className="insp-head">
      <DeviceTile type={type} size="lg" />
      <div style={{ minWidth: 0 }}>
        <h3>{facts.name}</h3>
        <p className="mono muted">{[facts.ip, facts.mac].filter(Boolean).join(' · ') || 'No address known'}</p>
        <p style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="chip static" style={{ height: 20 }}>
            {typeLabel(type)}
          </span>
          <span className="chip static" style={{ height: 20 }}>
            Not in inventory
          </span>
        </p>
      </div>
      <button className="icon-btn insp-close" aria-label="Close device details" onClick={onClose}>
        <X className="icon" />
      </button>
    </div>
  );
}

/**
 * Drawer for a device on the map that is not in the inventory: one a switch learned on a port, a
 * neighbour that announced itself over LLDP, or an unmanaged segment. Shows what the map knows.
 */
export function NodeDetail({
  facts,
  gear,
  connection,
  note,
  behind,
  onClose,
}: {
  facts: NodeFacts;
  gear?: GearFacts;
  connection?: ConnectionRow;
  /** One line on where Meshwork learned about the device. */
  note: string;
  /** Devices drawn behind it (for a segment or access point). */
  behind?: number;
  onClose: () => void;
}) {
  const toast = useStore((s) => s.toast);
  const { pinging, pingResult, pingOpen, ping: pingAddress, closePing } = usePing();
  const type = gear?.type && gear.type !== 'unknown' ? gear.type : (facts.type ?? 'unknown');
  const ip = facts.ip;
  const ping = async () => {
    if (ip) await pingAddress(ip);
  };
  return (
    <aside className="detail drawer" aria-label="Device details">
      <NodeHead facts={facts} type={type} onClose={onClose} />
      {ip && (
        <div className="actions">
          <button title="Open the device's web page" onClick={() => void window.api.actions.web(ip, false).catch((err: unknown) => toast('error', cleanError(err)))}>
            <Globe className="icon" />
            Web
          </button>
          <button disabled={pinging} title="Send four pings" onClick={() => void ping()}>
            <RadioTower className="icon" />
            {pinging ? 'Pinging…' : 'Ping'}
          </button>
        </div>
      )}
      {ip && pingOpen && <PingPanel ip={ip} result={pingResult} onClose={closePing} />}
      <div className="insp-body">
        <DeviceSectionTitle
          details={() => ({
            name: facts.name,
            ip,
            mac: facts.mac,
            vendor: facts.vendor,
            type: typeLabel(type),
            gear,
            connection: connection && connectionDetails(connection),
            note: behind !== undefined ? `${note} ${behind} ${behind === 1 ? 'device' : 'devices'} behind it.` : note,
          })}
        />
        <dl className="kv">
          <dt>IP address</dt>
          <dd>{ip ? <Copyable value={ip} label="IP address" mono /> : <span className="muted">Unknown</span>}</dd>
          <dt>MAC address</dt>
          <dd>{facts.mac ? <Copyable value={facts.mac} label="MAC address" mono /> : <span className="muted">Unknown</span>}</dd>
          <dt>Vendor</dt>
          <dd>{facts.vendor ? <Copyable value={facts.vendor} label="vendor" /> : <span className="muted">Unknown</span>}</dd>
          {gear && <GearRows gear={gear} />}
          <BehindRow behind={behind} />
        </dl>
        {connection && <ConnectionSection row={connection} />}
        <p className="muted node-note">{note}</p>
      </div>
    </aside>
  );
}

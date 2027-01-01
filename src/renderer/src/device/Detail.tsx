import { useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import type { DeviceDetailsInput } from '@shared/device-details';
import type { Asset, DeviceType } from '@shared/types';
import type { ConnectionRow } from '../map-model';
import { cleanError, useStore } from '../store';
import { t, useI18n } from '../i18n';
import { DeviceTile, SeverityBadge, displayName, typeLabel } from '../ui';
import { ConnectionSection, connectionDetails } from './ConnectionSection';
import { DetailActions, SshForm, useSshForm } from './DetailActions';
import { FactRows, Names, OpenPorts, Risks, WhyType } from './DetailFacts';
import { DeviceSectionTitle } from './DeviceSectionTitle';
import type { GearFacts } from './GearRows';
import { PingPanel } from './PingPanel';
import { EditAssetForm } from './EditAssetForm';
import { usePing } from './use-ping';

const RISK_LABEL = { high: () => t('detail.riskHigh'), medium: () => t('detail.riskMedium'), low: () => t('detail.riskLow') } as const;

/** What the drawer of an inventory device is given. */
interface DetailProps {
  asset: Asset;
  gear?: GearFacts;
  /** Where the map shows the device plugged in. */
  connection?: ConnectionRow;
  onClose?: () => void;
  className?: string;
}

/** The name of a device at the top of its drawer and in its copied details. */
const shownName = (asset: Asset, gear?: GearFacts) => asset.hostname || gear?.name || displayName(asset);

/** Everything known about an inventory device, as the text copied from its drawer tells it. */
function assetDetails(asset: Asset, type: DeviceType, gear?: GearFacts, connection?: ConnectionRow): DeviceDetailsInput {
  const scanned = asset.scanned ?? asset;
  return {
    name: shownName(asset, gear),
    ip: asset.ip,
    mac: asset.mac,
    vendor: asset.vendor,
    type: typeLabel(type),
    scanType: type !== scanned.type && scanned.type !== 'unknown' ? typeLabel(scanned.type) : undefined,
    confidence: scanned.typeConfidence,
    os: asset.os,
    osConfidence: asset.osConfidence,
    hostname: asset.hostname,
    names: asset.names,
    aliveVia: asset.aliveVia,
    rttMs: asset.rttMs,
    ttl: asset.ttl,
    ports: asset.ports,
    evidence: asset.evidence,
    fingerprint: asset.fingerprint,
    observed: asset.observed,
    gear,
    connection: connection && connectionDetails(connection),
  };
}

/** The top of the drawer: the picture of the device, its name and addresses, its worst risk, its type, and the close button. */
function DetailHead({ asset, gear, type, onClose }: { asset: Asset; gear?: GearFacts; type: DeviceType; onClose?: () => void }) {
  const top = asset.risks[0];
  return (
    <div className="insp-head">
      <DeviceTile type={type} size="lg" />
      <div style={{ minWidth: 0 }}>
        <h3>{shownName(asset, gear)}</h3>
        <p className="mono muted">
          {asset.ip}
          {asset.mac ? ` · ${asset.mac}` : ''}
        </p>
        <p style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {top && <SeverityBadge severity={top.severity}>{RISK_LABEL[top.severity]()}</SeverityBadge>}
          <span className="chip static" style={{ height: 20 }}>
            {typeLabel(type)}
          </span>
          {asset.isNew && (
            <span className="new-pill" style={{ marginLeft: 0 }}>
              New
            </span>
          )}
        </p>
      </div>
      {onClose && (
        <button className="icon-btn insp-close" aria-label="Close device details" onClick={onClose}>
          <X className="icon" />
        </button>
      )}
    </div>
  );
}

/**
 * Device inspector: identity, actions, risks, ports, names and classification evidence.
 * `onClose` adds a close button and is used when the inspector floats over another page.
 */
export function Detail({ asset, gear, connection, onClose, className }: DetailProps) {
  const { t: tr } = useI18n();
  const remove = useStore((s) => s.removeAsset);
  const toast = useStore((s) => s.toast);
  const networkName = useStore((s) => s.networks.find((n) => n.id === asset.networkId)?.name);
  const { pinging, pingResult, pingOpen, ping, closePing } = usePing();
  const ssh = useSshForm(asset.id);
  const [editing, setEditing] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      toast('error', cleanError(err));
    }
  };

  // What a device reports about itself over SNMP, LLDP or CDP beats the scan's guess, as on the map.
  const type = gear?.type && gear.type !== 'unknown' ? gear.type : asset.type;
  return (
    <aside className={className ? `detail ${className}` : 'detail'} aria-label="Device details">
      <DetailHead asset={asset} gear={gear} type={type} onClose={onClose} />

      <DetailActions asset={asset} run={run} ssh={ssh} pinging={pinging} onPing={() => void ping(asset.ip)} />

      {pingOpen && <PingPanel ip={asset.ip} result={pingResult} onClose={closePing} />}

      {ssh.sshOpen && <SshForm asset={asset} run={run} ssh={ssh} />}

      <div className="insp-body">
        <DeviceSectionTitle details={() => assetDetails(asset, type, gear, connection)} />
        {editing ? (
          <EditAssetForm key={asset.id} asset={asset} onDone={() => setEditing(false)} />
        ) : (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
            <button className="btn sm" onClick={() => setEditing(true)}>
              <Pencil className="icon" /> {tr('detail.edit')}
            </button>
          </div>
        )}
        <FactRows asset={asset} gear={gear} type={type} networkName={networkName} />

        {connection && <ConnectionSection row={connection} />}

        <WhyType asset={asset} gear={gear} type={type} />
        <Risks asset={asset} />
        <OpenPorts asset={asset} />
        <Names asset={asset} />

        <div style={{ marginTop: 22 }}>
          <button className="btn sm ghost" style={{ color: 'var(--danger-text)' }} onClick={() => void remove(asset.id)}>
            <Trash2 className="icon" /> {tr('detail.deleteDevice')}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Cells the lists of devices share: the device, its MAC address and vendor, and its worst risk. */
import type { Asset } from '@shared/types';
import { DeviceTile, SeverityBadge, displayName, topSeverity, typeLabel } from '../ui';

/** The picture and name of a device, with its type and system under it. */
export function DeviceCell({ asset: a }: { asset: Asset }) {
  return (
    <td>
      <div className="cell-dev">
        <DeviceTile type={a.type} size="sm" />
        <div>
          <div className="n">
            {displayName(a)}
            {a.isNew && <span className="new-pill">New</span>}
          </div>
          <div className="s">
            {typeLabel(a.type)}
            {a.os ? ` · ${a.os}` : ''}
          </div>
        </div>
      </div>
    </td>
  );
}

/** The MAC address of a device, with its vendor under it. */
export function MacCell({ asset: a }: { asset: Asset }) {
  return (
    <td className="clip" title={a.vendor}>
      <div className="mono t2">{a.mac ?? '—'}</div>
      {a.vendor && <div className="sub-line">{a.vendor}</div>}
    </td>
  );
}

/** The worst risk of a device, or a dash. */
export function RiskCell({ asset }: { asset: Asset }) {
  const sev = topSeverity(asset);
  return <td>{sev ? <SeverityBadge severity={sev} /> : <span className="muted">—</span>}</td>;
}

/** What the drawer of an inventory device lists: its facts, why it has its type, its risks, ports and names. */
import type { Asset, DeviceType } from '@shared/types';
import { useI18n } from '../i18n';
import { Copyable, SeverityBadge, relativeTime, typeLabel } from '../ui';
import { GearRows, gearVia, type GearFacts } from './GearRows';
import { ObservedRows } from './ObservedRows';

const SCOPE_LABEL = { global: 'global', 'unique-local': 'unique local', 'link-local': 'link-local' } as const;

const NAME_SOURCE = { mdns: 'Bonjour / mDNS', netbios: 'NetBIOS', dns: 'DNS' } as const;

/** An inventory device with what it says about itself and the type the drawer shows for it. */
interface Shown {
  asset: Asset;
  gear?: GearFacts;
  type: DeviceType;
}

/** The IPv6 addresses of a device, each with its scope. */
function Ipv6Rows({ asset }: { asset: Asset }) {
  if (!asset.ipv6?.length) return null;
  return (
    <>
      <dt>IPv6</dt>
      <dd className="v6-list">
        {asset.ipv6.map((a) => (
          <div key={a.address}>
            <Copyable value={a.address} label="IPv6 address" mono />
            <span className="v6-scope">{SCOPE_LABEL[a.scope]}</span>
          </div>
        ))}
      </dd>
    </>
  );
}

/** The type of a device and where it comes from: what the device says, else the confidence of the scan. */
function TypeRow({ asset, gear, type }: Shown) {
  const { t } = useI18n();
  return (
    <>
      <dt>{t('detail.type')}</dt>
      <dd>
        {typeLabel(type)}
        {gear && type !== (asset.scanned?.type ?? asset.type) ? (
          <span className="muted"> · {gearVia(gear.source)}</span>
        ) : (
          asset.typeConfidence > 0 && <span className="muted"> · {t('detail.confidence', { pct: Math.round(asset.typeConfidence * 100) })}</span>
        )}
      </dd>
    </>
  );
}

/** The operating system, the hostname, what answered the scan and when the device was seen. */
function SeenRows({ asset }: { asset: Asset }) {
  const { t } = useI18n();
  return (
    <>
      <dt>{t('detail.os')}</dt>
      <dd>
        {asset.os ?? <span className="muted">{t('detail.unknown')}</span>}
        {asset.os && asset.osConfidence ? <span className="muted"> · {t('detail.confidence', { pct: Math.round(asset.osConfidence * 100) })}</span> : null}
      </dd>
      <dt>{t('detail.hostname')}</dt>
      <dd>{asset.hostname ? <Copyable value={asset.hostname} label="hostname" mono /> : <span className="muted">{t('detail.notFound')}</span>}</dd>
      {asset.location && (
        <>
          <dt>{t('detail.location')}</dt>
          <dd>{asset.location}</dd>
        </>
      )}
      {asset.notes && (
        <>
          <dt>{t('detail.notes')}</dt>
          <dd>{asset.notes}</dd>
        </>
      )}
      <dt>{t('detail.answeredBy')}</dt>
      <dd>
        {asset.aliveVia.map((v) => ({ tcp: 'TCP', icmp: 'ping', arp: 'ARP' })[v]).join(', ') || '—'}
        {asset.rttMs !== undefined ? ` · ${asset.rttMs} ms` : ''}
        {asset.ttl !== undefined ? ` · TTL ${asset.ttl}` : ''}
      </dd>
      <dt>{t('detail.firstSeen')}</dt>
      <dd>{new Date(asset.firstSeen).toLocaleString()}</dd>
      <dt>{t('detail.lastSeen')}</dt>
      <dd>{relativeTime(asset.lastSeen)}</dd>
    </>
  );
}

/** The facts of a device: addresses, vendor, what it says about itself, network, type, system and when it was seen. */
export function FactRows({ asset, gear, type, networkName }: Shown & { networkName?: string }) {
  return (
    <dl className="kv">
      <dt>IP address</dt>
      <dd>
        <Copyable value={asset.ip} label="IP address" mono />
      </dd>
      <Ipv6Rows asset={asset} />
      <dt>MAC address</dt>
      <dd>{asset.mac ? <Copyable value={asset.mac} label="MAC address" mono /> : <span className="muted">Unknown</span>}</dd>
      <dt>Vendor</dt>
      <dd>{asset.vendor ? <Copyable value={asset.vendor} label="vendor" /> : <span className="muted">Unknown</span>}</dd>
      {gear && <GearRows gear={gear} />}
      {!gear && <ObservedRows asset={asset} />}
      <dt>Network</dt>
      <dd>{networkName ? <Copyable value={networkName} label="network name" /> : <span className="muted">Unknown</span>}</dd>
      <TypeRow asset={asset} gear={gear} type={type} />
      <SeenRows asset={asset} />
    </dl>
  );
}

/** Why the device has its type: what it says about itself when that differs from the scan, else the evidence of the scan. */
export function WhyType({ asset, gear, type }: Shown) {
  const scanType = asset.scanned?.type ?? asset.type;
  if (gear && type !== scanType) {
    return (
      <>
        <div className="section-title">Why this type</div>
        <ul className="evidence">
          <li>
            {gear?.source === 'snmp' ? 'reports itself' : `announces itself over ${(gear?.source ?? 'lldp').toUpperCase()}`} as {typeLabel(type).toLowerCase()}
          </li>
          {scanType !== 'unknown' && <li className="muted">the scan alone guessed {typeLabel(scanType).toLowerCase()}</li>}
        </ul>
      </>
    );
  }
  if (!asset.evidence.length) return null;
  return (
    <>
      <div className="section-title">Why this type</div>
      <ul className="evidence">
        {asset.evidence.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </>
  );
}

/** The risks found on a device. */
export function Risks({ asset }: { asset: Asset }) {
  return (
    <>
      <div className="section-title">Risks · {asset.risks.length}</div>
      {asset.risks.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          No risks detected on the ports that were scanned.
        </p>
      ) : (
        asset.risks.map((r) => (
          <div key={r.ruleId} className="risk-item">
            <SeverityBadge severity={r.severity} />
            <div>
              <div className="ttl">{r.title}</div>
              <div className="fix">{r.detail}</div>
            </div>
          </div>
        ))
      )}
    </>
  );
}

/** The open ports of a device. */
export function OpenPorts({ asset }: { asset: Asset }) {
  return (
    <>
      <div className="section-title">Open ports · {asset.ports.length}</div>
      {asset.ports.length ? (
        <div className="ports" style={{ gap: 6 }}>
          {asset.ports.map((p) => (
            <span key={p.port} className="port">
              {p.port} {p.service}
            </span>
          ))}
        </div>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          None found.
        </p>
      )}
    </>
  );
}

/** The names a device goes by, each with where it was read. */
export function Names({ asset }: { asset: Asset }) {
  if (!asset.names.length) return null;
  return (
    <>
      <div className="section-title">Names</div>
      <dl className="kv">
        {asset.names.map((n) => (
          <div key={n.source + n.name} style={{ display: 'contents' }}>
            <dt>{NAME_SOURCE[n.source]}</dt>
            <dd>
              <Copyable value={n.name} label={`${NAME_SOURCE[n.source]} name`} mono />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

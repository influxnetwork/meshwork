/** The parts of the Discover page under the scan controls: the notices of a scan, its figures, its live results and the recent scans. */
import { useState, type Dispatch, type SetStateAction } from 'react';
import { CircleHelp, History, MonitorCheck, PlugZap, Radar, ShieldAlert, Sparkle, TriangleAlert, X } from 'lucide-react';
import type { Asset } from '@shared/types';
import { useStore } from '../store';
import { useI18n } from '../i18n';
import { EmptyState, PortChips, SeverityBadge, V6Pill, relativeTime } from '../ui';
import { DeviceCell, MacCell, RiskCell } from '../inventory/cells';
import { SortHeader, type Sort } from '../inventory/SortHeader';
import { compareAssets } from '../inventory/sort';

type Scan = ReturnType<typeof useStore.getState>['scan'];

/** What a finished scan could not do on this computer: reach the local network, or read MAC addresses. */
export function ScanNotices({ scan }: { scan: Scan }) {
  const { t } = useI18n();
  return (
    <>
      {!scan.running && scan.summary?.lanBlocked && (
        <div className="panel" role="alert" style={{ marginTop: 14, padding: '12px 14px', display: 'flex', gap: 12, alignItems: 'center' }}>
          <ShieldAlert className="icon" style={{ color: 'var(--danger-text)' }} />
          <div style={{ flex: 1, lineHeight: 1.45 }}>
            <b>{t('disc.lanBlockedTitle')}</b>{' '}
            <span className="t2">{t('disc.lanBlockedDesc')}</span>
          </div>
          <button className="btn sm" onClick={() => void window.api.app.openLocalNetworkSettings()}>
            {t('disc.openLanSettings')}
          </button>
        </div>
      )}

      {!scan.running && scan.summary?.macHidden && (
        <div className="panel" role="alert" style={{ marginTop: 14, padding: '12px 14px', display: 'flex', gap: 12, alignItems: 'center' }}>
          <TriangleAlert className="icon" style={{ color: 'var(--warning-text)' }} />
          <div style={{ flex: 1, lineHeight: 1.45 }}>
            <b>{t('disc.macHiddenTitle')}</b>{' '}
            <span className="t2">{t('disc.macHiddenDesc')}</span>
          </div>
        </div>
      )}
    </>
  );
}

/** The figures of the scan: devices found, open ports, risks and devices that could not be identified. */
export function ScanStats({ seen, started }: { seen: Asset[]; started: boolean }) {
  const { t } = useI18n();
  const openPorts = seen.reduce((n, a) => n + a.ports.length, 0);
  const risks = seen.reduce((n, a) => n + a.risks.length, 0);
  const high = seen.reduce((n, a) => n + a.risks.filter((r) => r.severity === 'high').length, 0);
  const fresh = seen.filter((a) => a.isNew).length;
  const unknown = seen.filter((a) => a.type === 'unknown').length;
  return (
    <div className="stats">
      <div className="panel stat">
        <div className="lab">
          <MonitorCheck className="icon" /> {t('disc.stat.devices')}
        </div>
        <div className="val">{seen.length}</div>
        <div className="delta">
          {fresh ? <span style={{ color: 'var(--success-text)', fontWeight: 600 }}>{t('disc.stat.newCount', { count: fresh })}</span> : started ? t('disc.stat.noneNew') : t('disc.stat.startScan')}
        </div>
      </div>
      <div className="panel stat">
        <div className="lab">
          <PlugZap className="icon" /> {t('disc.stat.openPorts')}
        </div>
        <div className="val">{openPorts}</div>
        <div className="delta">{t('disc.stat.across', { count: seen.filter((a) => a.ports.length).length })}</div>
      </div>
      <div className="panel stat">
        <div className="lab">
          <ShieldAlert className="icon" /> {t('disc.stat.risks')}
        </div>
        <div className="val">{risks}</div>
        <div className="delta">{high > 0 ? <SeverityBadge severity="high">{t('disc.stat.highCount', { count: high })}</SeverityBadge> : t('disc.stat.noHigh')}</div>
      </div>
      <div className="panel stat">
        <div className="lab">
          <CircleHelp className="icon" /> {t('disc.stat.unknown')}
        </div>
        <div className="val">{unknown}</div>
        <div className="delta">{t('disc.stat.unknownDesc')}</div>
      </div>
    </div>
  );
}

/** What the table of live results shows and acts on. */
interface ResultsProps {
  scan: Scan;
  /** The devices the scan has found so far. */
  seen: Asset[];
  /** The name of the network the scan saves to, once it is known. */
  scanNetwork?: string;
  /** The device whose drawer is open. */
  openId?: string;
  setOpenId: (id?: string) => void;
}

/** The table of devices found. A click on a row opens its drawer, and closes it when it is the one open. */
function ResultsTable({ scan, seen, openId, setOpenId, sort, setSort }: Omit<ResultsProps, 'scanNetwork'> & { sort: Sort; setSort: Dispatch<SetStateAction<Sort>> }) {
  const { t } = useI18n();
  const rows = [...seen].sort((a, b) => compareAssets(a, b, sort.key) * sort.dir);
  const analysing = scan.running && scan.progress?.phase !== 'analysis';
  return (
    <div className="results-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <SortHeader sort={sort} setSort={setSort} column="name" label={t('disc.col.device')} />
            <SortHeader sort={sort} setSort={setSort} column="ip" label={t('disc.col.ip')} />
            <SortHeader sort={sort} setSort={setSort} column="vendor" label={t('disc.col.macVendor')} />
            <th>{t('disc.col.ports')}</th>
            <SortHeader sort={sort} setSort={setSort} column="risk" label={t('disc.col.risk')} />
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className={a.isNew ? 'new' : ''} aria-selected={a.id === openId} onClick={() => setOpenId(a.id === openId ? undefined : a.id)}>
              <DeviceCell asset={a} />
              <td className="mono">
                {a.ip}
                {a.ipv6?.length ? <V6Pill addresses={a.ipv6.map((x) => x.address)} /> : null}
              </td>
              <MacCell asset={a} />
              <td>{analysing && !a.ports.length ? <span className="muted">…</span> : <PortChips ports={a.ports} max={3} />}</td>
              <RiskCell asset={a} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The live results of the scan, with where they are saved and the way to the inventory of that network. */
export function LiveResults({ scan, seen, scanNetwork, openId, setOpenId }: ResultsProps) {
  const { t } = useI18n();
  const openNetwork = useStore((s) => s.openNetwork);
  // The order chosen stays from one scan to the next.
  const [sort, setSort] = useState<Sort>({ key: 'ip', dir: 1 });
  return (
    <div className="panel results-panel">
      <div className="panel-h">
        {t('disc.liveResults')}{' '}
        <span className="sub">
          {scanNetwork ? (
            <>
              · {scan.running ? t('disc.savingTo') : t('disc.savedTo')} <b className="t2">{scanNetwork}</b>
            </>
          ) : (
            `· ${t('disc.clickSort')}`
          )}
        </span>
        <div className="right">
          <button className="btn sm" disabled={!seen.length} onClick={() => openNetwork(scan.networkId)}>
            {t('disc.openInventory')}
          </button>
        </div>
      </div>
      {seen.length === 0 ? (
        <EmptyState icon={Radar} title={scan.running ? t('disc.looking') : t('disc.noResults')}>
          {scan.running ? t('disc.lookingDesc') : t('disc.noResultsDesc')}
        </EmptyState>
      ) : (
        <ResultsTable scan={scan} seen={seen} openId={openId} setOpenId={setOpenId} sort={sort} setSort={setSort} />
      )}
    </div>
  );
}

type Run = ReturnType<typeof useStore.getState>['runs'][number];

/** One recent scan: a click opens the inventory of its network, and a button removes it from the list. */
function RunRow({ run: r, name }: { run: Run; name?: string }) {
  const { t } = useI18n();
  const removeRun = useStore((s) => s.removeRun);
  const openNetwork = useStore((s) => s.openNetwork);
  return (
    <div className="run-row">
      <button className="run" disabled={!name} title={name ? `${t('disc.openInventory')}: ${name}` : undefined} onClick={() => openNetwork(r.networkId)}>
        <History className="icon muted" />
        <div style={{ minWidth: 0 }}>
          <div className="run-name">{name ?? r.targets}</div>
          <div className="meta">
            {name && name !== r.targets && <span className="mono">{r.targets} · </span>}
            {relativeTime(r.startedAt)}
            {r.status === 'cancelled' ? ` · ${t('disc.stopped')}` : ''}
          </div>
        </div>
        <div className="num">
          {r.live} {r.live === 1 ? t('disc.deviceOne') : t('disc.deviceMany')}
          <div style={{ color: r.newAssets ? 'var(--success-text)' : undefined, whiteSpace: 'nowrap' }}>
            {r.newAssets ? (
              <>
                <Sparkle className="icon" style={{ width: 11, height: 11, verticalAlign: -1 }} /> {t('disc.stat.newCount', { count: r.newAssets }).replace('+', '')}
              </>
            ) : (
              `${r.risks} ${r.risks === 1 ? t('disc.riskOne') : t('disc.riskMany')}`
            )}
          </div>
        </div>
      </button>
      <button className="run-remove" title={t('disc.removeRun')} aria-label={`${t('disc.removeRun')}: ${name ?? r.targets}`} onClick={() => void removeRun(r.runId)}>
        <X className="icon" />
      </button>
    </div>
  );
}

/** The recent scans, each named after its network when that network is still in the inventory. */
export function RecentScans({ networkName }: { networkName: (id?: string) => string | undefined }) {
  const { t } = useI18n();
  const runs = useStore((s) => s.runs);
  return (
    <div className="side-col">
      <div className="panel runs-panel">
        <div className="panel-h">
          {t('disc.recentScans')} {runs.length > 0 && <span className="sub">· {t('disc.recentLast', { count: runs.length })}</span>}
        </div>
        {runs.length === 0 ? (
          <div className="card-body muted">{t('disc.recentEmpty')}</div>
        ) : (
          <div className="runs-scroll">
            {runs.map((r) => (
              <RunRow key={r.runId} run={r} name={networkName(r.networkId)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

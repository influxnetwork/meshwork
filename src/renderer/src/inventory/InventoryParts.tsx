/** The parts of the Network Inventory page: its heading, its filters and its table. */
import { Download, Layers, Radar, Search, ShieldAlert, Sparkle, Upload, X } from 'lucide-react';
import type { DeviceType } from '@shared/types';
import { useStore } from '../store';
import { useI18n } from '../i18n';
import { EmptyState, PortChips, V6Pill, relativeTime, typeLabel } from '../ui';
import { DeviceCell, MacCell, RiskCell } from './cells';
import { SortHeader } from './SortHeader';
import type { InventoryList } from './use-inventory-list';

/** Shown in place of the page while the inventory holds no device. */
export function NoDevices({ onImport }: { onImport: () => Promise<void> }) {
  const { t } = useI18n();
  const setView = useStore((s) => s.setView);
  return (
    <div className="page">
      <div className="page-h">
        <div>
          <h1>{t('inv.titleEmpty')}</h1>
          <p>{t('inv.emptySubtitle')}</p>
        </div>
      </div>
      <div className="panel">
        <EmptyState
          icon={Radar}
          title={t('inv.noDevices')}
          action={
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn primary" onClick={() => setView('discover')}>
                <Radar className="icon" /> {t('inv.goDiscover')}
              </button>
              <button className="btn" onClick={() => void onImport()}>
                <Upload className="icon" /> {t('inv.import')}
              </button>
            </div>
          }
        >
          {t('inv.noDevicesDesc')}
        </EmptyState>
      </div>
    </div>
  );
}

/** The heading: the network listed, how many devices it has and when it was last scanned, with import and export actions. */
export function InventoryHeader({ list, exportCsv, importFile }: { list: InventoryList; exportCsv: () => Promise<void>; importFile: () => Promise<void> }) {
  const { t } = useI18n();
  const { network, networks, all, lastScan } = list;
  return (
    <div className="page-h">
      <div>
        <h1>{t('inv.title')}</h1>
        <p>
          {network ? (
            <>
              <span className="mono">{network.cidr}</span>
              {network.gatewayIp ? ` · router ${network.gatewayIp}` : ''} · {t('inv.devicesCount', { count: all.length })}
            </>
          ) : (
            `${networks.length === 1 ? t('inv.networkSingle') : t('inv.networksCount', { count: networks.length })} · ${t('inv.devicesCount', { count: all.length })}`
          )}
          {lastScan ? ` · ${t('inv.lastScan', { time: relativeTime(lastScan) })}` : ''}
        </p>
      </div>
      <div className="right" style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={() => void importFile()}>
          <Upload className="icon" /> {t('inv.import')}
        </button>
        <button className="btn" onClick={() => void exportCsv()}>
          <Download className="icon" /> {t('inv.export')}
        </button>
      </div>
    </div>
  );
}

/** The search box, the filters by risk and by novelty, the type, and how many devices are shown. */
export function InventoryFilters({ list }: { list: InventoryList }) {
  const { t } = useI18n();
  const { all, rows, types, query, setQuery, filter, setFilter, type, setType } = list;
  const withRisks = all.filter((a) => a.risks.length).length;
  const fresh = all.filter((a) => a.isNew).length;
  return (
    <div className="filters">
      <div className="input">
        <Search className="icon" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          placeholder={t('inv.searchPlaceholder')}
          aria-label={t('inv.searchLabel')}
        />
        {query && (
          <button className="input-clear" aria-label={t('inv.clearSearch')} title={t('inv.clearSearch')} onClick={() => setQuery('')}>
            <X className="icon" />
          </button>
        )}
      </div>
      <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
        <Layers className="icon" /> {t('inv.filterAll')}
      </button>
      <button className="chip" aria-pressed={filter === 'risks'} onClick={() => setFilter('risks')}>
        <ShieldAlert className="icon" /> {t('inv.filterRisks', { count: withRisks })}
      </button>
      <button className="chip" aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>
        <Sparkle className="icon" /> {t('inv.filterNew', { count: fresh })}
      </button>
      <select
        className="select"
        style={{ height: 24, fontSize: 12, backgroundPosition: 'calc(100% - 14px) 10px, calc(100% - 9px) 10px' }}
        value={type}
        onChange={(e) => setType(e.target.value as DeviceType | 'any')}
        aria-label={t('inv.typeLabel')}
      >
        <option value="any">{t('inv.anyType')}</option>
        {types.map((devType) => (
          <option key={devType} value={devType}>
            {typeLabel(devType)}
          </option>
        ))}
      </select>
      <span className="muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
        {t('inv.shown', { count: rows.length })}
      </span>
    </div>
  );
}

/** The table of devices: a click on a row opens that device. Over every network, each row tells its network. */
export function InventoryTable({ list, selectedId, select }: { list: InventoryList; selectedId?: string; select: (id: string) => void }) {
  const { t } = useI18n();
  const { rows, sort, setSort, network, networkName } = list;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <SortHeader sort={sort} setSort={setSort} column="name" label={t('inv.col.device')} />
            <SortHeader sort={sort} setSort={setSort} column="ip" label={t('inv.col.ip')} />
            <SortHeader sort={sort} setSort={setSort} column="vendor" label={t('inv.col.macVendor')} />
            <th>{t('inv.col.openPorts')}</th>
            <SortHeader sort={sort} setSort={setSort} column="risk" label={t('inv.col.risk')} />
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} aria-selected={a.id === selectedId} className={a.isNew ? 'new' : ''} onClick={() => select(a.id)}>
              <DeviceCell asset={a} />
              <td className="clip">
                <div className="mono">
                  {a.ip}
                  {a.ipv6?.length ? <V6Pill addresses={a.ipv6.map((x) => x.address)} /> : null}
                </div>
                {!network && <div className="sub-line">{networkName[a.networkId]}</div>}
              </td>
              <MacCell asset={a} />
              <td>
                <PortChips ports={a.ports} max={3} />
              </td>
              <RiskCell asset={a} />
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <EmptyState icon={Search} title={t('inv.noMatch')}>
          {t('inv.noMatchDesc')}
        </EmptyState>
      )}
    </div>
  );
}

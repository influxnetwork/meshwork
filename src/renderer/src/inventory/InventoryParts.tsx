/** The parts of the Network Inventory page: its heading, its filters and its table. */
import { Download, Layers, Radar, Search, ShieldAlert, Sparkle, X } from 'lucide-react';
import type { DeviceType } from '@shared/types';
import { useStore } from '../store';
import { EmptyState, PortChips, V6Pill, relativeTime, typeLabel } from '../ui';
import { DeviceCell, MacCell, RiskCell } from './cells';
import { SortHeader } from './SortHeader';
import type { InventoryList } from './use-inventory-list';

/** Shown in place of the page while the inventory holds no device. */
export function NoDevices() {
  const setView = useStore((s) => s.setView);
  return (
    <div className="page">
      <div className="page-h">
        <div>
          <h1>Inventory</h1>
          <p>Every device you discover is kept here, across scans.</p>
        </div>
      </div>
      <div className="panel">
        <EmptyState
          icon={Radar}
          title="No devices yet"
          action={
            <button className="btn primary" onClick={() => setView('discover')}>
              <Radar className="icon" /> Go to Discover
            </button>
          }
        >
          Run a scan to fill your inventory. Devices are remembered between scans so you can see what is new.
        </EmptyState>
      </div>
    </div>
  );
}

/** The heading: the network listed, how many devices it has and when it was last scanned, with the export of the list. */
export function InventoryHeader({ list, exportCsv }: { list: InventoryList; exportCsv: () => Promise<void> }) {
  const { network, networks, all, lastScan } = list;
  return (
    <div className="page-h">
      <div>
        <h1>Network Inventory</h1>
        <p>
          {network ? (
            <>
              <span className="mono">{network.cidr}</span>
              {network.gatewayIp ? ` · router ${network.gatewayIp}` : ''} · {all.length} devices
            </>
          ) : (
            `${networks.length} ${networks.length === 1 ? 'network' : 'networks'} · ${all.length} devices`
          )}
          {lastScan ? ` · last scan ${relativeTime(lastScan)}` : ''}
        </p>
      </div>
      <div className="right">
        <button className="btn" onClick={() => void exportCsv()}>
          <Download className="icon" /> Export CSV
        </button>
      </div>
    </div>
  );
}

/** The search box, the filters by risk and by novelty, the type, and how many devices are shown. */
export function InventoryFilters({ list }: { list: InventoryList }) {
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
          placeholder="Search name, IP, MAC, vendor, port…"
          aria-label="Search devices"
        />
        {query && (
          <button className="input-clear" aria-label="Clear search" title="Clear search" onClick={() => setQuery('')}>
            <X className="icon" />
          </button>
        )}
      </div>
      <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
        <Layers className="icon" /> All
      </button>
      <button className="chip" aria-pressed={filter === 'risks'} onClick={() => setFilter('risks')}>
        <ShieldAlert className="icon" /> Has risks · {withRisks}
      </button>
      <button className="chip" aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>
        <Sparkle className="icon" /> New · {fresh}
      </button>
      <select
        className="select"
        style={{ height: 24, fontSize: 12, backgroundPosition: 'calc(100% - 14px) 10px, calc(100% - 9px) 10px' }}
        value={type}
        onChange={(e) => setType(e.target.value as DeviceType | 'any')}
        aria-label="Device type"
      >
        <option value="any">Any type</option>
        {types.map((t) => (
          <option key={t} value={t}>
            {typeLabel(t)}
          </option>
        ))}
      </select>
      <span className="muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
        {rows.length} shown
      </span>
    </div>
  );
}

/** The table of devices: a click on a row opens that device. Over every network, each row tells its network. */
export function InventoryTable({ list, selectedId, select }: { list: InventoryList; selectedId?: string; select: (id: string) => void }) {
  const { rows, sort, setSort, network, networkName } = list;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <SortHeader sort={sort} setSort={setSort} column="name" label="Device" />
            <SortHeader sort={sort} setSort={setSort} column="ip" label="IP address" />
            <SortHeader sort={sort} setSort={setSort} column="vendor" label="MAC · vendor" />
            <th>Open ports</th>
            <SortHeader sort={sort} setSort={setSort} column="risk" label="Risk" />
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
        <EmptyState icon={Search} title="No matching devices">
          Try a different search or filter.
        </EmptyState>
      )}
    </div>
  );
}

/** The list of access points of the WiFi page, with its security filter and its text filter. */
import { ArrowDown, ArrowUp, Search, X } from 'lucide-react';
import type { WifiConnection } from '@shared/types';
import { EmptyState } from '../ui';
import { ago, formatSignal, modeLabel, type SecurityFilter, type SeenNetwork, type WifiOptions } from '../wifi-model';
import { SecurityChip, SignalBars } from './badges';
import { bandLabel, generationLabel } from './labels';
import type { NetworkList, Sort, SortKey } from './use-network-list';

/** The sort after a click on a column: the other way round on the column already sorted by; else that column upwards, but signal, standard and last seen downwards. */
const nextSort = (s: Sort, key: SortKey): Sort => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'signal' || key === 'generation' || key === 'seen' ? -1 : 1 });

/** A column heading: a click sorts by it, and an arrow tells the direction on the column sorted by. */
function SortHeader({ list, column, label }: { list: NetworkList; column: SortKey; label: string }) {
  const { sort, setSort } = list;
  return (
    <th aria-sort={sort.key === column ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((s) => nextSort(s, column))}>
        {label}
        {sort.key === column &&
          (sort.dir === 1 ? <ArrowUp className="icon" style={{ width: 12, height: 12 }} /> : <ArrowDown className="icon" style={{ width: 12, height: 12 }} />)}
      </button>
    </th>
  );
}

/** What the rows of the list are drawn with. */
interface RowContext {
  own?: WifiConnection;
  options: WifiOptions;
  notes: Record<string, string>;
  hiddenName: string;
  /** When the last scan with networks was: an access point last seen before it is no longer in range. */
  lastScanAt: number;
  now: number;
  openKey?: string;
  setOpenKey: (key: string) => void;
}

/** The name of a network, with its note under it and the mark of the one this computer is connected to. */
function NameCell({ n, mine, ours, note, hiddenName }: { n: SeenNetwork; mine: boolean; ours: boolean; note?: string; hiddenName: string }) {
  return (
    <td className="clip">
      <div className="cell-net">
        <span className={`swatch ${ours ? 'mine' : 'other'}`} />
        <span className="cell-net-text">
          <span className={n.ssid ? 'n' : 'n muted'}>{n.ssid ?? hiddenName}</span>
          {note && (
            <span className="note" title={note}>
              {note}
            </span>
          )}
        </span>
        {mine && <span className="chip connected">Connected</span>}
      </div>
    </td>
  );
}

/** The address of an access point, its vendor, its channel with the band, and the width of the channel. */
function AddressCells({ n }: { n: SeenNetwork }) {
  return (
    <>
      <td className="mono t2">{n.bssid ?? '—'}</td>
      <td className="t2 clip" title={n.vendor}>
        {n.vendor ?? '—'}
      </td>
      <td className="mono">
        {n.channel?.number ?? '—'} <span className="muted">· {bandLabel(n.channel?.band)}</span>
      </td>
      <td className="mono t2">{n.channel?.width ? `${n.channel.width} MHz` : '—'}</td>
    </>
  );
}

/** One access point. A click, Enter or Space opens its details. */
function NetworkRow({ n, c }: { n: SeenNetwork; c: RowContext }) {
  const { own, notes } = c;
  const mine = !!own?.bssid && n.bssid === own.bssid;
  const sibling = !!own?.ssid && n.ssid === own.ssid;
  const stale = n.lastSeen < c.lastScanAt;
  const note = n.bssid ? notes[n.bssid] : undefined;
  return (
    <tr
      className={`clickable${mine ? ' mine' : ''}${stale ? ' stale' : ''}`}
      aria-selected={c.openKey === n.key}
      tabIndex={0}
      onClick={() => c.setOpenKey(n.key)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), c.setOpenKey(n.key))}
    >
      <NameCell n={n} mine={mine} ours={mine || sibling} note={note} hiddenName={c.hiddenName} />
      <AddressCells n={n} />
      <td>
        <SignalBars rssi={n.rssi} mine={mine} text={formatSignal(n.rssi, c.options)} />
      </td>
      <td>
        <SecurityChip security={n.security} />
      </td>
      <td className="mono t2">{modeLabel(n.phy)}</td>
      <td className="t2">{generationLabel(n.generation, n.channel?.band)}</td>
      <td className="t2">{stale ? ago(n.lastSeen, c.now) : 'In range'}</td>
    </tr>
  );
}

/** The filters of the list: by security and by text. */
function ListFilters({ list }: { list: NetworkList }) {
  const { security, setSecurity, query, setQuery } = list;
  return (
    <div className="right">
      <span className="seg" role="group" aria-label="Security">
        {(['all', 'open', 'secure'] as SecurityFilter[]).map((f) => (
          <button key={f} aria-pressed={security === f} onClick={() => setSecurity(f)}>
            {f === 'all' ? 'All' : f === 'open' ? 'Open' : 'Secure'}
          </button>
        ))}
      </span>
      <div className="input" style={{ width: 270 }}>
        <Search className="icon" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          placeholder="Filter name, BSSID, vendor, note"
          aria-label="Filter networks"
        />
        {query && (
          <button className="input-clear" aria-label="Clear filter" onClick={() => setQuery('')}>
            <X className="icon" />
          </button>
        )}
      </div>
    </div>
  );
}

/** What the panel shows besides its rows. */
interface PanelProps {
  list: NetworkList;
  /** Every access point seen, and how many of them are in the last scan. */
  total: number;
  inRange: number;
  /** True once a scan has answered. */
  scanned: boolean;
  rows: RowContext;
}

export function NetworksPanel({ list, total, inRange, scanned, rows: c }: PanelProps) {
  const { rows } = list;
  return (
    <div className="panel fill networks-panel">
      <div className="panel-h">
        Networks{' '}
        <span className="sub">
          · {rows.length} access points
          {total > inRange ? ` · ${total - inRange} not in the last scan` : ''}
        </span>
        <ListFilters list={list} />
      </div>
      <div className="wifi-table-scroll">
        <table className="data-table wifi-table">
          <thead>
            <tr>
              <SortHeader list={list} column="ssid" label="Network" />
              <th>BSSID</th>
              <th>Vendor</th>
              <SortHeader list={list} column="channel" label="Channel" />
              <th>Width</th>
              <SortHeader list={list} column="signal" label="Signal" />
              <SortHeader list={list} column="security" label="Security" />
              <th>Mode</th>
              <SortHeader list={list} column="generation" label="Standard" />
              <SortHeader list={list} column="seen" label="Last seen" />
            </tr>
          </thead>
          <tbody>
            {rows.map((n) => (
              <NetworkRow key={n.key} n={n} c={c} />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <EmptyState icon={Search} title={scanned ? 'No networks match' : 'Scanning…'}>
          {scanned ? 'Try another band or filter.' : 'Nearby access points appear here.'}
        </EmptyState>
      )}
    </div>
  );
}

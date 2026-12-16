/** The parts of the side panel of the map that choose what is shown: its heading, the network, the view and the arrangement. */
import { FileSpreadsheet, FileText, ImageDown, LayoutGrid, Maximize, PanelLeftClose } from 'lucide-react';
import type { FitViewOptions } from '@xyflow/react';
import type { Asset, Network } from '@shared/types';
import type { GearSnapshot } from '@shared/types';
import type { ZabbixSnapshot } from '@shared/zabbix';
import type { Positions, Topology } from '../map-model';
import { FIT_ALL } from './constants';
import { MapSection } from './MapSection';
import type { ViewPrefs } from './prefs';
import { summarizeNetworkStatus } from '@shared/network-status';
import { isPhysicalPort } from '@shared/topology/ports';

/** Which sections of the side panel are open, and how to open or close one. */
export interface Sections {
  sections: Record<string, boolean>;
  toggleSection: (id: string) => void;
}

/** The heading of the side panel, with the button that hides it. */
export function SideHeader({ setSideHidden }: { setSideHidden: (hidden: boolean) => void }) {
  return (
    <div className="map-side-h">
      <div>
        <h1>Map</h1>
        <p className="muted">Drawn from the latest scans of a network.</p>
      </div>
      <button className="icon-btn" aria-label="Hide the side panel" title="Hide the side panel" onClick={() => setSideHidden(true)}>
        <PanelLeftClose className="icon" />
      </button>
    </div>
  );
}

/** The network the map shows, chosen among those scanned. */
export function NetworkSection({
  sections,
  toggleSection,
  network,
  sorted,
  members,
  chooseNetwork,
  closeDrawer,
}: Sections & { network: Network; sorted: Network[]; members: Asset[]; chooseNetwork: (id: string) => void; closeDrawer: () => void }) {
  const risky = members.filter((a) => a.risks.length).length;
  return (
    <MapSection id="network" title="Network" open={sections} onToggle={toggleSection}>
      <select
        className="select"
        aria-label="Network"
        value={network.id}
        onChange={(e) => {
          chooseNetwork(e.target.value);
          closeDrawer();
        }}
      >
        {sorted.map((n) => (
          <option key={n.id} value={n.id}>
            {n.name}
          </option>
        ))}
      </select>
      <span className="muted map-meta">
        {members.length} devices{risky ? ` · ${risky} with risks` : ''} · {network.cidr}
      </span>
    </MapSection>
  );
}

/** Live switch-port, radio-bridge and on-demand Zabbix states, separate from inferred map links. */
export function NetworkStatusSection({ sections, toggleSection, gear, zabbix }: Sections & { gear: GearSnapshot | null; zabbix?: ZabbixSnapshot }) {
  const summary = summarizeNetworkStatus(gear, zabbix);
  const ports = (gear?.devices ?? []).flatMap((device) =>
    device.interfaces.filter((iface) => isPhysicalPort(iface.name)).map((iface) => ({ device: device.sysName || device.ip, iface })),
  );
  const downRadios = (gear?.devices ?? []).flatMap((device) => {
    const portByIndex = new Map(device.interfaces.map((iface) => [iface.ifIndex, iface]));
    return device.neighbors
      .filter((neighbor) => neighbor.capabilities?.some((capability) => capability === 'wlanAccessPoint' || capability === 'repeater'))
      .map((neighbor) => ({ name: neighbor.sysName || neighbor.platform || neighbor.mgmtIp || 'Wireless bridge', port: neighbor.localPort, up: neighbor.localIfIndex === undefined ? undefined : portByIndex.get(neighbor.localIfIndex)?.up }))
      .filter((bridge) => bridge.up === false);
  });
  const downHosts = zabbix?.hosts.filter((host) => host.enabled && host.availability === 'unavailable') ?? [];
  const visiblePorts = [...ports.filter(({ iface }) => !iface.up), ...ports.filter(({ iface }) => iface.up)].slice(0, 10);
  return (
    <MapSection id="status" title="Network status" open={sections} onToggle={toggleSection}>
      <div className="map-status-counts">
        <span><b>{summary.portsUp}</b> ports up</span>
        <span className={summary.portsDown ? 'critical' : ''}><b>{summary.portsDown}</b> down</span>
      </div>
      <div className="map-status-counts">
        <span>{summary.radioBridgeCount - summary.radioBridgesDown} / {summary.radioBridgeCount} radio bridges up</span>
        <span className={summary.radioBridgesDown ? 'critical' : ''}>{summary.radioBridgesDown} down</span>
      </div>
      {visiblePorts.length > 0 && (
        <ul className="map-status-list" aria-label="Reported switch port states">
          {visiblePorts.map(({ device, iface }) => <li key={`${device}-${iface.ifIndex}`}><span className={`dot ${iface.up ? 'up' : 'idle'}`} /><span className="mono">{device} · {iface.name}</span><b>{iface.up ? 'Up' : 'Down'}</b></li>)}
        </ul>
      )}
      {downRadios.map((bridge, index) => <p className="map-status-alert" key={`${bridge.name}-${bridge.port}-${index}`}>Radio bridge {bridge.name} is on down port {bridge.port}.</p>)}
      {zabbix ? (
        <p className={`map-status-zabbix${summary.unavailableNodes ? ' critical' : ''}`}>Zabbix: {summary.unavailableNodes} unavailable · {summary.activeProblems} current problems</p>
      ) : <p className="map-hint">Refresh data in the Zabbix module to show monitored host states here.</p>}
      {downHosts.slice(0, 5).map((host) => <p className="map-status-alert" key={host.id}>{host.name} · unavailable</p>)}
      {!gear?.devices.length && <p className="map-hint">Read switches over SNMP to see physical port and radio-bridge states.</p>}
    </MapSection>
  );
}

/** The view of the map, the labels on its cards and the folding of its groups. */
export function ViewSection({ sections, toggleSection, prefs, updatePrefs, topo }: Sections & { prefs: ViewPrefs; updatePrefs: (patch: Partial<ViewPrefs>) => void; topo: Topology }) {
  return (
    <MapSection id="view" title="View" open={sections} onToggle={toggleSection}>
      <span className="seg map-seg" role="group" aria-label="Map view">
        <button aria-pressed={prefs.clients} onClick={() => updatePrefs({ clients: true })}>
          Topology
        </button>
        <button aria-pressed={!prefs.clients} onClick={() => updatePrefs({ clients: false })}>
          Infrastructure
        </button>
      </span>
      <p className="map-hint">{prefs.clients ? 'Every device, grouped by kind.' : 'Network gear only: gateway, firewalls, switches and access points.'}</p>
      <div className="map-sub">Labels</div>
      <div className="map-checks">
        <label className="map-check">
          <input type="checkbox" checked={prefs.ip} onChange={(e) => updatePrefs({ ip: e.target.checked })} /> IP address
        </label>
        <label className="map-check">
          <input type="checkbox" checked={prefs.vendor} onChange={(e) => updatePrefs({ vendor: e.target.checked })} /> Vendor
        </label>
      </div>
      {prefs.clients && (
        <>
          <div className="map-sub">Groups</div>
          <div className="map-row">
            <button className="btn sm" onClick={() => updatePrefs({ collapsed: [] })} disabled={!prefs.collapsed.length}>
              Expand all
            </button>
            <button className="btn sm" onClick={() => updatePrefs({ collapsed: topo.nodes.filter((n) => n.kind === 'group').map((n) => n.id) })}>
              Collapse all
            </button>
          </div>
        </>
      )}
    </MapSection>
  );
}

/** What the arrangement section acts on. */
interface ArrangeProps extends Sections {
  fitView: (options?: FitViewOptions) => Promise<boolean>;
  rearrange: () => void;
  /** Where the user dropped cards. */
  saved: Positions;
  exportImage: (format: 'png' | 'svg') => Promise<void>;
  setExportOpen: (open: boolean) => void;
  setReportOpen: (open: boolean) => void;
}

/** Fitting and re-arranging the map, and its exports: image, connections and site report. */
export function ArrangeSection({ sections, toggleSection, fitView, rearrange, saved, exportImage, setExportOpen, setReportOpen }: ArrangeProps) {
  return (
    <MapSection id="arrange" title="Arrange & export" open={sections} onToggle={toggleSection}>
      <div className="map-row">
        <button className="btn sm" onClick={() => void fitView(FIT_ALL)}>
          <Maximize className="icon" /> Fit
        </button>
        <button className="btn sm" onClick={rearrange} disabled={!Object.keys(saved).length} title="Discard moved nodes and arrange the map again">
          <LayoutGrid className="icon" /> Re-arrange
        </button>
      </div>
      <div className="map-row" style={{ marginTop: 6 }}>
        <button className="btn sm" onClick={() => void exportImage('png')}>
          <ImageDown className="icon" /> PNG
        </button>
        <button className="btn sm" onClick={() => void exportImage('svg')}>
          <ImageDown className="icon" /> SVG
        </button>
      </div>
      <div className="map-row" style={{ marginTop: 6 }}>
        <button className="btn sm" onClick={() => setExportOpen(true)} title="A spreadsheet of every device and where it is plugged in">
          <FileSpreadsheet className="icon" /> Connections (CSV)
        </button>
      </div>
      <div className="map-row" style={{ marginTop: 6 }}>
        <button className="btn sm" onClick={() => setReportOpen(true)} title="A PDF for your client: findings, map and inventory, with your logo">
          <FileText className="icon" /> Site report (PDF)
        </button>
      </div>
    </MapSection>
  );
}

/** The parts of the side panel of the map that choose what is shown: its heading, the network, the view and the arrangement. */
import { FileSpreadsheet, FileText, ImageDown, LayoutGrid, Maximize, PanelLeftClose } from 'lucide-react';
import type { FitViewOptions } from '@xyflow/react';
import type { Asset, Network } from '@shared/types';
import type { Positions, Topology } from '../map-model';
import { FIT_ALL } from './constants';
import { MapSection } from './MapSection';
import type { ViewPrefs } from './prefs';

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

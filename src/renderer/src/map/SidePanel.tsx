/** The parts of the side panel of the map that choose what is shown: its heading, the network, the view and the arrangement. */
import { FileSpreadsheet, FileText, ImageDown, LayoutGrid, Maximize, PanelLeftClose } from 'lucide-react';
import type { FitViewOptions } from '@xyflow/react';
import type { Asset, Network } from '@shared/types';
import type { Positions, Topology } from '../map-model';
import { FIT_ALL } from './constants';
import { MapSection } from './MapSection';
import type { ViewPrefs } from './prefs';
import { useI18n } from '../i18n';

/** Which sections of the side panel are open, and how to open or close one. */
export interface Sections {
  sections: Record<string, boolean>;
  toggleSection: (id: string) => void;
}

/** The heading of the side panel, with the button that hides it. */
export function SideHeader({ setSideHidden }: { setSideHidden: (hidden: boolean) => void }) {
  const { t } = useI18n();
  return (
    <div className="map-side-h">
      <div>
        <h1>{t('nav.map')}</h1>
        <p className="muted">{t('map.noNetworkDesc')}</p>
      </div>
      <button className="icon-btn" aria-label={t('map.hidePanel')} title={t('map.hidePanel')} onClick={() => setSideHidden(true)}>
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
  const { t } = useI18n();
  const risky = members.filter((a) => a.risks.length).length;
  return (
    <MapSection id="network" title={t('map.section.network')} open={sections} onToggle={toggleSection}>
      <select
        className="select"
        aria-label={t('map.section.network')}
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
        {t('inv.devicesCount', { count: members.length })}{risky ? ` · ${t('net.atRisk', { count: risky })}` : ''} · {network.cidr}
      </span>
    </MapSection>
  );
}

/** The view of the map, the labels on its cards and the folding of its groups. */
export function ViewSection({ sections, toggleSection, prefs, updatePrefs, topo }: Sections & { prefs: ViewPrefs; updatePrefs: (patch: Partial<ViewPrefs>) => void; topo: Topology }) {
  const { t } = useI18n();
  return (
    <MapSection id="view" title={t('map.section.view')} open={sections} onToggle={toggleSection}>
      <span className="seg map-seg" role="group" aria-label={t('map.section.view')}>
        <button aria-pressed={prefs.clients} onClick={() => updatePrefs({ clients: true })}>
          {t('map.clients')}
        </button>
        <button aria-pressed={!prefs.clients} onClick={() => updatePrefs({ clients: false })}>
          {t('map.infra')}
        </button>
      </span>
      <p className="map-hint">{prefs.clients ? t('map.clientsHint') : t('map.infraHint')}</p>
      <div className="map-sub">{t('map.labels')}</div>
      <div className="map-checks">
        <label className="map-check">
          <input type="checkbox" checked={prefs.ip} onChange={(e) => updatePrefs({ ip: e.target.checked })} /> {t('map.ipAddresses')}
        </label>
        <label className="map-check">
          <input type="checkbox" checked={prefs.vendor} onChange={(e) => updatePrefs({ vendor: e.target.checked })} /> {t('map.vendors')}
        </label>
      </div>
      {prefs.clients && (
        <>
          <div className="map-sub">{t('map.groups')}</div>
          <div className="map-row">
            <button className="btn sm" onClick={() => updatePrefs({ collapsed: [] })} disabled={!prefs.collapsed.length}>
              {t('map.expandAll')}
            </button>
            <button className="btn sm" onClick={() => updatePrefs({ collapsed: topo.nodes.filter((n) => n.kind === 'group').map((n) => n.id) })}>
              {t('map.collapseAll')}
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
  const { t } = useI18n();
  return (
    <MapSection id="arrange" title={t('map.section.arrange')} open={sections} onToggle={toggleSection}>
      <div className="map-row">
        <button className="btn sm" onClick={() => void fitView(FIT_ALL)}>
          <Maximize className="icon" /> {t('map.fit')}
        </button>
        <button className="btn sm" onClick={rearrange} disabled={!Object.keys(saved).length} title={t('map.rearrange')}>
          <LayoutGrid className="icon" /> {t('map.rearrange')}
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
        <button className="btn sm" onClick={() => setExportOpen(true)}>
          <FileSpreadsheet className="icon" /> {t('map.exportCsv')} (CSV)
        </button>
      </div>
      <div className="map-row" style={{ marginTop: 6 }}>
        <button className="btn sm" onClick={() => setReportOpen(true)}>
          <FileText className="icon" /> {t('map.report')} (PDF)
        </button>
      </div>
    </MapSection>
  );
}

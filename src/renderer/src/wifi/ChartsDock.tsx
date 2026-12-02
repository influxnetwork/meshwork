/** The charts panel under the list: the channel graph, the signal over time and the channel advisor, one tab each. */
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { WifiBand, WifiConnection } from '@shared/types';
import type { Advice } from '@shared/wifi/channels';
import type { SeenNetwork, SignalSample } from '../wifi-model';
import { Advisor } from './Advisor';
import { ChannelGraph } from './ChannelGraph';
import { ChartBox } from './ChartBox';
import { SignalHistory } from './SignalHistory';
import { DOCK_MAX, DOCK_MIN, DOCK_TABS, type DockTab } from './stored';
import type { BandFilter } from './use-network-list';
import type { Dock } from './use-wifi-prefs';

/** What the charts are drawn from. */
export interface ChartsProps {
  dock: Dock;
  /** True once a scan has answered. */
  scanned: boolean;
  seen: SeenNetwork[];
  own?: WifiConnection;
  notes: Record<string, string>;
  hiddenName: string;
  lastScanAt: number;
  /** The band the list shows, the one the charts show, and how many access points each band has. */
  band: BandFilter;
  graphBand: WifiBand;
  counts: Record<BandFilter, number>;
  setChartBand: (band: WifiBand) => void;
  advice?: Advice;
  /** The access point selected, in the graph as in the list. */
  openKey?: string;
  setOpenKey: (key: string | undefined) => void;
  /** The signal the signal tab draws, and whose it is. */
  signalPoints: SignalSample[];
  signalTitle: string;
}

/** The top edge of the panel: a drag or the arrow keys change its height. */
function ResizeHandle({ dock }: { dock: Dock }) {
  const dockHeight = dock.dock.height;
  return (
    <div
      className="dock-resize"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the charts panel"
      aria-valuenow={dockHeight}
      aria-valuemin={DOCK_MIN}
      aria-valuemax={DOCK_MAX}
      tabIndex={0}
      onPointerDown={dock.startResize}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          dock.resizeDock(dockHeight + (e.key === 'ArrowUp' ? 20 : -20));
        }
      }}
    />
  );
}

/** The band the charts show: chosen here while the list shows every band, else the band of the list. */
function ChartBand({ band, graphBand, counts, setChartBand, own }: Pick<ChartsProps, 'band' | 'graphBand' | 'counts' | 'setChartBand' | 'own'>) {
  if (band !== 'all') return <span className="sub">{graphBand} GHz</span>;
  return (
    <span className="seg graph-band" role="group" aria-label="Band shown in the charts">
      {(['2.4', '5', '6'] as WifiBand[]).map((b) => (
        <button
          key={b}
          aria-pressed={graphBand === b}
          disabled={counts[b] === 0 && graphBand !== b}
          onClick={() => setChartBand(b)}
          title={b === own?.channel?.band ? 'Band of your connection' : undefined}
        >
          {b} GHz
        </button>
      ))}
    </span>
  );
}

/** What the open tab says beside the tabs. */
function TabHint({ tab, signalTitle, advice }: { tab: DockTab; signalTitle: string; advice?: Advice }) {
  if (tab === 'signal') return <span className="sub graph-hint">{signalTitle} · last 10 min, dBm</span>;
  if (tab === 'advisor') return <span className="sub graph-hint">Channel use by nearby networks{advice && advice.width > 20 ? ` · ${advice.width} MHz blocks` : ''}</span>;
  return (
    <>
      <span className="sub graph-hint" title="Click a network to select it; click the same spot again to step through the networks behind it.">
        Click to select, again for the ones behind
      </span>
      <div className="legend">
        <span>
          <i className="swatch mine" /> Your network
        </span>
        <span>
          <i className="swatch other" /> Other networks
        </span>
      </div>
    </>
  );
}

/** The tabs, the band of the charts, the hint of the open tab and the button that folds the panel. */
function DockHeader(p: ChartsProps) {
  const { open: dockOpen, tab: dockTab } = p.dock.dock;
  return (
    <div className="dock-h">
      <div className="dock-tabs" role="tablist" aria-label="Charts">
        {DOCK_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={dockOpen && dockTab === t.id} onClick={() => p.dock.showDock(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {dockOpen && dockTab !== 'signal' && <ChartBand band={p.band} graphBand={p.graphBand} counts={p.counts} setChartBand={p.setChartBand} own={p.own} />}
      {dockOpen && <TabHint tab={dockTab} signalTitle={p.signalTitle} advice={p.advice} />}
      <button
        className="icon-btn dock-toggle"
        aria-label={dockOpen ? 'Collapse the charts panel' : 'Expand the charts panel'}
        aria-expanded={dockOpen}
        onClick={() => p.dock.setDock({ open: !dockOpen })}
      >
        {dockOpen ? <ChevronDown className="icon" /> : <ChevronUp className="icon" />}
      </button>
    </div>
  );
}

/** The channel graph, once a scan has answered. */
function GraphTab(p: ChartsProps) {
  if (!p.scanned) return null;
  return (
    <ChartBox>
      {({ width, height }) => (
        <ChannelGraph
          networks={p.seen}
          band={p.graphBand}
          own={p.own}
          notes={p.notes}
          freshSince={p.lastScanAt}
          selected={p.openKey}
          onSelect={p.setOpenKey}
          hiddenName={p.hiddenName}
          width={width}
          height={height}
        />
      )}
    </ChartBox>
  );
}

/** The signal over time: of the access point selected, else of the connection. */
function SignalTab({ signalPoints, signalTitle }: Pick<ChartsProps, 'signalPoints' | 'signalTitle'>) {
  if (!signalPoints.length) return <div className="muted dock-empty">Signal history appears after the first scans.</div>;
  return <ChartBox>{({ width, height }) => <SignalHistory points={signalPoints} label={`Signal of ${signalTitle} over the last 10 minutes`} width={width} height={height} />}</ChartBox>;
}

export function ChartsDock(p: ChartsProps) {
  const { open: dockOpen, tab: dockTab, height: dockHeight } = p.dock.dock;
  return (
    <section className={`panel dock${dockOpen ? '' : ' collapsed'}`} style={dockOpen ? { height: dockHeight } : undefined} aria-label="Charts">
      {dockOpen && <ResizeHandle dock={p.dock} />}
      <DockHeader {...p} />
      {dockOpen && (
        <div className="dock-body" role="tabpanel">
          {dockTab === 'graph' && <GraphTab {...p} />}
          {dockTab === 'signal' && <SignalTab signalPoints={p.signalPoints} signalTitle={p.signalTitle} />}
          {dockTab === 'advisor' && (p.advice ? <Advisor advice={p.advice} own={p.own} /> : <div className="muted dock-empty">No networks on this band yet.</div>)}
        </div>
      )}
    </section>
  );
}

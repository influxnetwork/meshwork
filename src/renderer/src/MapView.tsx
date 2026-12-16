/**
 * Network map: one network drawn as a tree on a pan-and-zoom canvas. Network gear sits under the
 * gateway and end devices are grouped by category; nodes can be dragged and the arrangement is
 * remembered per network. Clicking a device opens its details.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  PanelLeftOpen,
  Waypoints,
} from 'lucide-react';
import { useStore } from './store';
import { EmptyState } from './ui';
import { ReportDialog } from './ReportDialog';
import type { DeviceData } from './map/types';
import { DeviceNode, GroupNode, InternetNode, MemberNode } from './map/nodes';
import { ExportConnectionsDialog } from './map/ExportConnectionsDialog';
import { MapSearch } from './map/MapSearch';
import { SnmpChooser } from './map/SnmpChooser';
import { LinkEdge } from './map/LinkEdge';
import { fileSafe, gearNodeOf } from './map/view-model';
import { useSidePanel, useViewPrefs } from './map/use-view-prefs';
import { useNetworkChoice, useSelfIps } from './map/use-network';
import { useGear, useLiveTraffic, useReadAfterScan } from './map/use-gear';
import { useMoving, useSavedLayout } from './map/use-canvas-moves';
import { useDrawer } from './map/use-drawer';
import { useFocus } from './map/use-focus';
import { useMapExport } from './map/use-map-export';
import { useFindings, useMapModel } from './map/use-map-model';
import { useFlow } from './map/use-flow';
import { ArrangeSection, NetworkSection, NetworkStatusSection, SideHeader, ViewSection } from './map/SidePanel';
import { LoopAlerts, MismatchAlerts, UnscannedNotice } from './map/SideAlerts';
import { SnmpSection, silentGear } from './map/SnmpSection';
import { VlanSection } from './map/VlanSection';
import { Legend } from './map/Legend';
import { MapDrawer } from './map/MapDrawer';
import { FIT } from './map/constants';
import { zabbixStatusByAddress } from '@shared/zabbix';

// ---------------------------------------------------------------- nodes

const NODE_TYPES = { device: DeviceNode, member: MemberNode, internet: InternetNode, cluster: GroupNode };
const EDGE_TYPES = { link: LinkEdge };

// ---------------------------------------------------------------- page

/** Shown in place of the map while no network has been scanned. */
function NoNetwork() {
  const setView = useStore((s) => s.setView);
  return (
    <div className="page">
      <EmptyState
        icon={Waypoints}
        title="No network to draw yet"
        action={
          <button className="btn primary" onClick={() => setView('discover')}>
            Go to Discover
          </button>
        }
      >
        Scan a network and its devices are drawn here as a map.
      </EmptyState>
    </div>
  );
}

/** What a click on a node opens. */
interface ClickActions {
  openAsset: (id: string) => void;
  openNode: (id: string) => void;
  openScanned: (cidr: string) => void;
}

/** A click on a device opens its details; on a separate network behind the gateway, the map of that network. */
function clickNode(n: Node, act: ClickActions): void {
  const d = n.data as Partial<DeviceData>;
  if (d.asset) act.openAsset(d.asset.id);
  else if (!d.network && (n.type === 'device' || n.type === 'member')) act.openNode(n.id);
  else if (d.network) act.openScanned(d.network);
}

function MapCanvas() {
  const assets = useStore((s) => s.assets);
  const zabbixSnapshot = useStore((s) => s.zabbixSnapshot);
  const theme = useStore((s) => s.theme);
  const { fitView } = useReactFlow();

  const { sorted, network, chooseNetwork, openScanned } = useNetworkChoice();
  const currentId = network?.id;
  const { prefs, updatePrefs, toggleGroup } = useViewPrefs();
  const { sideHidden, setSideHidden, sections, toggleSection } = useSidePanel();
  const [vlanFilter, setVlanFilter] = useState<number>();
  /** Shows one VLAN on the map, or every VLAN again when it is already shown. */
  const showVlan = useCallback((vlan: number) => setVlanFilter((v) => (v === vlan ? undefined : vlan)), []);
  // Another network starts with every VLAN shown.
  useEffect(() => {
    if (currentId) setVlanFilter(undefined);
  }, [currentId]);
  const { snmp, setSnmp, gear, reading, readGear, traffic, setTraffic } = useGear(currentId);
  useReadAfterScan(currentId, snmp.configured, readGear);
  const [setupOpen, setSetupOpen] = useState(false);
  const liveOn = prefs.live && snmp.configured && !!gear?.devices.length;
  useLiveTraffic(liveOn, currentId, gear, setTraffic);
  const selfIps = useSelfIps(currentId);
  const zabbixByAddress = useMemo(() => zabbixStatusByAddress(zabbixSnapshot), [zabbixSnapshot]);

  const { members, topo, layout, fullTopo, facts, searchIndex, connections, fullIndex, connectionByAsset } = useMapModel({ network, assets, prefs, gear, selfIps });
  // The devices of the network are the addresses a reading asks.
  const silent = useMemo(() => silentGear(gear, new Set(members.map((m) => m.ip))), [gear, members]);
  const { unscanned, scanning, scanNetwork, loops, loopAt } = useFindings({ network, assets, gear }, members, topo.nodes);
  const [exportOpen, setExportOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const { openId, openNodeId, closeDrawer, openAsset, openNode } = useDrawer(fullIndex.byId);

  const { canvasRef, startDrag, stopDrag, startView, stopView } = useMoving();
  const { saved, onNodeDragStop, discard } = useSavedLayout(currentId, stopDrag);
  const { nodes, setNodes, edges, onNodesChange, vlanColor, redundantShown } = useFlow(topo, {
    layout,
    saved,
    assets,
    unscanned,
    scanning,
    scanNetwork,
    toggleGroup,
    loopAt,
    traffic,
    liveOn,
    vlanFilter,
    showVlan,
    showIp: prefs.ip,
    showVendor: prefs.vendor,
    clients: prefs.clients,
    zabbixByAddress,
  });

  // Fits the drawing whenever another network or view is shown.
  useEffect(() => {
    const t = setTimeout(() => void fitView(FIT), 60);
    return () => clearTimeout(t);
  }, [currentId, prefs.clients, fitView]);

  /** Node that draws a device read over SNMP (the gateway node when it is the gateway). */
  const gearNodeId = (ip: string) => gearNodeOf(topo.nodes, assets, ip);
  const showEveryVlan = () => setVlanFilter(undefined);
  const { focused, focusNode, goToDevice } = useFocus({ networkId: currentId, gear, topo, nodes, setNodes, prefs, updatePrefs, parentOf: searchIndex.parent, showEveryVlan });

  const rearrange = () => {
    if (discard()) setTimeout(() => void fitView(FIT), 60);
  };
  const { exportImage, captureMap } = useMapExport(network, prefs, updatePrefs);

  if (!network) return <NoNetwork />;
  return (
    <div className={`map-page${sideHidden ? ' side-hidden' : ''}`}>
      {sideHidden ? null : (
        <aside className="map-side" aria-label="Map options">
          <SideHeader setSideHidden={setSideHidden} />

          <NetworkSection sections={sections} toggleSection={toggleSection} network={network} sorted={sorted} members={members} chooseNetwork={chooseNetwork} closeDrawer={closeDrawer} />
          <NetworkStatusSection sections={sections} toggleSection={toggleSection} gear={gear} zabbix={zabbixSnapshot} />

          <LoopAlerts loops={loops} gearNodeId={gearNodeId} focusNode={focusNode} />

          <MismatchAlerts gear={gear} gearNodeId={gearNodeId} focusNode={focusNode} />

          <UnscannedNotice unscanned={unscanned} scanning={scanning} scanNetwork={scanNetwork} />

          <SnmpSection
            sections={sections}
            toggleSection={toggleSection}
            gear={gear}
            snmp={snmp}
            silent={silent}
            readGear={readGear}
            reading={reading}
            setSetupOpen={setSetupOpen}
            prefs={prefs}
            updatePrefs={updatePrefs}
            gearNodeId={gearNodeId}
            topo={topo}
            focused={focused}
            focusNode={focusNode}
          />

          <VlanSection sections={sections} toggleSection={toggleSection} topo={topo} vlanFilter={vlanFilter} setVlanFilter={setVlanFilter} gear={gear} connections={connections} vlanColor={vlanColor} />

          <ViewSection sections={sections} toggleSection={toggleSection} prefs={prefs} updatePrefs={updatePrefs} topo={topo} />

          <ArrangeSection sections={sections} toggleSection={toggleSection} fitView={fitView} rearrange={rearrange} saved={saved} exportImage={exportImage} setExportOpen={setExportOpen} setReportOpen={setReportOpen} />
        </aside>
      )}

      <div className="map-canvas" ref={canvasRef}>
        {sideHidden && (
          <button className="btn map-side-open" onClick={() => setSideHidden(false)} aria-label="Show the side panel" title="Show the side panel">
            <PanelLeftOpen className="icon" />
          </button>
        )}
        <MapSearch entries={searchIndex.entries} shifted={sideHidden} onPick={goToDevice} />
        <Legend sections={sections} toggleSection={toggleSection} topo={topo} vlanColor={vlanColor} redundantShown={redundantShown} />
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={onNodesChange}
          onNodeDragStart={startDrag}
          onNodeDragStop={onNodeDragStop}
          onMoveStart={startView}
          onMoveEnd={stopView}
          onNodeClick={(_, n) => clickNode(n, { openAsset, openNode, openScanned })}
          onPaneClick={closeDrawer}
          nodesConnectable={false}
          edgesFocusable={false}
          colorMode={theme}
          minZoom={0.15}
          maxZoom={2}
          fitView
          fitViewOptions={FIT}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
        <MapDrawer openId={openId} openNodeId={openNodeId} assets={assets} topo={topo} fullTopo={fullTopo} fullIndex={fullIndex} connections={connections} connectionByAsset={connectionByAsset} facts={facts} closeDrawer={closeDrawer} />
      </div>
      <ExportConnectionsDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        rows={connections}
        hasSwitchData={!!gear?.devices.length}
        fileBase={`${fileSafe(network.name)}-connections-${new Date().toISOString().slice(0, 10)}`}
      />
      <ReportDialog open={reportOpen} onOpenChange={setReportOpen} network={network} members={members} gear={gear} captureMap={captureMap} />
      <SnmpChooser
        open={setupOpen}
        onOpenChange={setSetupOpen}
        networkId={network.id}
        chosen={snmp.chosen}
        silent={silent}
        onApply={async (settings) => {
          setSnmp(settings);
          setSetupOpen(false);
          // A network left without credentials keeps its last reading and is not read again.
          if (settings.configured) await readGear();
        }}
      />
    </div>
  );
}

export function MapView() {
  return (
    <ReactFlowProvider>
      <MapCanvas />
    </ReactFlowProvider>
  );
}

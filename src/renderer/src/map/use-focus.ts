/** Bringing one device of the map into view. */
import { useEffect, useEffectEvent, useState, type Dispatch, type SetStateAction } from 'react';
import { useReactFlow, type Node } from '@xyflow/react';
import type { GearSnapshot } from '@shared/types';
import { useStore } from '../store';
import type { Topology } from '../map-model';
import type { ViewPrefs } from './prefs';

/** What bringing a device into view reads and changes. */
export interface FocusContext {
  networkId?: string;
  gear: GearSnapshot | null;
  /** The map as drawn now. */
  topo: Topology;
  nodes: Node[];
  setNodes: Dispatch<SetStateAction<Node[]>>;
  prefs: ViewPrefs;
  updatePrefs: (patch: Partial<ViewPrefs>) => void;
  /** Device → the group it is in. */
  parentOf: Map<string, string>;
  showEveryVlan: () => void;
}

/** Selects one node and marks it as found; the node found before loses its mark. */
const markFound = (id: string) => (ns: Node[]) =>
  ns.map((n) => ({ ...n, selected: n.id === id, className: n.id === id ? 'found' : n.className === 'found' ? undefined : n.className }));

/**
 * `focusNode` centres the canvas on a node that is drawn and selects it. `goToDevice` shows any
 * device: it switches to the full view or unfolds its group when needed, then zooms to it. The
 * device another module asked for is shown once the network's switch reading is loaded.
 */
export function useFocus(c: FocusContext) {
  const { fitView } = useReactFlow();
  const { nodes, setNodes, networkId, gear } = c;
  const [focused, setFocused] = useState<string>();
  const [pendingFocus, setPendingFocus] = useState<string>();

  const focusNode = (id: string) => {
    setFocused(id);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
    void fitView({ nodes: [{ id }], duration: 300, maxZoom: 1.1, padding: 0.6 });
  };

  const goToDevice = (id: string) => {
    const parent = c.parentOf.get(id);
    const patch: Partial<ViewPrefs> = {};
    if (!c.topo.nodes.some((n) => n.id === id) && !c.prefs.clients) patch.clients = true;
    if (parent && c.prefs.collapsed.includes(parent)) patch.collapsed = c.prefs.collapsed.filter((x) => x !== parent);
    if (Object.keys(patch).length) c.updatePrefs(patch);
    c.showEveryVlan();
    setPendingFocus(id);
  };

  const mapFocus = useStore((s) => s.mapFocus);
  const showAsked = useEffectEvent((id: string) => goToDevice(id));
  useEffect(() => {
    if (!mapFocus || mapFocus.networkId !== networkId || gear?.networkId !== networkId) return;
    useStore.getState().clearMapFocus();
    showAsked(mapFocus.nodeId);
  }, [mapFocus, networkId, gear]);

  useEffect(() => {
    if (!pendingFocus || !nodes.some((n) => n.id === pendingFocus)) return;
    const id = pendingFocus;
    // Waits until the canvas stops changing (a group just unfolded gets its size) before zooming;
    // any change in between restarts the wait.
    const t = setTimeout(() => {
      setPendingFocus(undefined);
      setFocused(id);
      setNodes(markFound(id));
      void fitView({ nodes: [{ id }], duration: 400, maxZoom: 1.3, padding: 0.8 });
    }, 80);
    return () => clearTimeout(t);
  }, [pendingFocus, nodes, fitView, setNodes]);

  return { focused, focusNode, goToDevice };
}

/** What moves on the canvas: the gestures in progress, and the places where the user dropped cards. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Node } from '@xyflow/react';
import type { Positions } from '../map-model';
import { cableLabelBoxes } from './label-boxes';
import { layoutKey, readJson } from './prefs';

/**
 * While the map or a node moves, traffic dots pause and labels skip the cross-cable pass. Returns
 * the reference the canvas takes and what to call when a drag or a move of the view starts or ends.
 */
export function useMoving() {
  const canvasRef = useRef<HTMLDivElement>(null);
  const setMoving = useCallback((kind: 'drag' | 'view', on: boolean) => {
    cableLabelBoxes.setMoving(kind, on);
    canvasRef.current?.classList.toggle('moving', cableLabelBoxes.moving);
  }, []);
  const startDrag = useCallback(() => setMoving('drag', true), [setMoving]);
  const stopDrag = useCallback(() => setMoving('drag', false), [setMoving]);
  const startView = useCallback(() => setMoving('view', true), [setMoving]);
  const stopView = useCallback(() => setMoving('view', false), [setMoving]);
  useEffect(() => () => cableLabelBoxes.reset(), []);
  return { canvasRef, startDrag, stopDrag, startView, stopView };
}

/**
 * Where the user dropped nodes, remembered per network. `onNodeDragStop` ends the drag (`stopDrag`)
 * and remembers the places; `discard` forgets them and tells whether there was a network to forget them for.
 */
export function useSavedLayout(networkId: string | undefined, stopDrag: () => void) {
  const [saved, setSaved] = useState<Positions>({});
  useEffect(() => {
    if (!networkId) return;
    setSaved(readJson<Positions>(layoutKey(networkId), {}));
  }, [networkId]);

  const onNodeDragStop = useCallback(
    (_: unknown, _node: Node, dragged: Node[]) => {
      stopDrag();
      if (!networkId) return;
      setSaved((prev) => {
        const next = { ...prev };
        for (const n of dragged) next[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
        localStorage.setItem(layoutKey(networkId), JSON.stringify(next));
        return next;
      });
    },
    [networkId, stopDrag],
  );

  const discard = (): boolean => {
    if (!networkId) return false;
    localStorage.removeItem(layoutKey(networkId));
    setSaved({});
    return true;
  };

  return { saved, onNodeDragStop, discard };
}

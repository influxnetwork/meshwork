import type { Box } from '../map-model';

/**
 * Label boxes each cable has placed on the canvas, so later cables keep their labels clear of them.
 * A cable only looks at cables earlier in the drawing order, so placement settles instead of looping,
 * and it redraws only when one of those earlier cables moved a label.
 */
export const cableLabelBoxes = (() => {
  const boxes = new Map<string, { order: number; list: Box[] }>();
  const listeners = new Set<() => void>();
  let version = 0;
  const signatures = new Map<number, { version: number; value: string }>();
  const notify = () => {
    version++;
    for (const fn of listeners) fn();
  };
  const key = (list: Box[]) => list.map((b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)},${Math.round(b.h)}`).join(';');
  // While a node is dragged or the view pans or zooms, labels skip the cross-cable pass; it runs once
  // when both have ended. Kept as two flags, since a zoom can end in the middle of a drag.
  const active = { drag: false, view: false };
  let moving = false;
  return {
    get moving() {
      return moving;
    },
    setMoving(kind: 'drag' | 'view', on: boolean) {
      active[kind] = on;
      const now = active.drag || active.view;
      if (now === moving) return;
      moving = now;
      if (!now) notify();
    },
    /** Ends every gesture, for a canvas that goes away in the middle of one. */
    reset() {
      active.drag = active.view = false;
      if (moving) {
        moving = false;
        notify();
      }
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    before(order: number): Box[] {
      const out: Box[] = [];
      for (const v of boxes.values()) if (v.order < order) out.push(...v.list);
      return out;
    },
    /** A short text that changes only when a label before `order` moved. */
    signature(order: number): string {
      if (moving) return 'moving';
      const cached = signatures.get(order);
      if (cached?.version === version) return cached.value;
      const value = key(this.before(order));
      signatures.set(order, { version, value });
      return value;
    },
    set(id: string, order: number, list: Box[]) {
      const prev = boxes.get(id);
      if (prev && prev.order === order && key(prev.list) === key(list)) return;
      boxes.set(id, { order, list });
      if (!moving) notify();
    },
    drop(id: string) {
      if (boxes.delete(id)) notify();
    },
  };
})();

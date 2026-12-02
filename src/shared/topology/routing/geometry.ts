/** Boxes, their sides and the points links attach to. */

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Attachment {
  sx: number;
  sy: number;
  sourceSide: Side;
  tx: number;
  ty: number;
  targetSide: Side;
  /** Position of this link among those leaving the same side, for staggering port labels. */
  sourceRank?: number;
  /**
   * Where the link turns: a y for links leaving a top or bottom side, an x for left or right.
   * Set when several links leave the same side, so each runs in its own lane.
   */
  turn?: number;
  /** Index of that lane, counted outwards from the side (0 is nearest). */
  lane?: number;
}

export const LANE_GAP = 22;

export const LANE_START = 22;

/**
 * The side of `from` that faces `to`. Links leave through the left or right side only when the two
 * boxes sit side by side (their heights overlap); otherwise through the top or bottom, which keeps
 * a top-down tree tidy even when a child is far to one side.
 */
export function facingSide(from: Box, to: Box): Side {
  const dx = to.x + to.w / 2 - (from.x + from.w / 2);
  const dy = to.y + to.h / 2 - (from.y + from.h / 2);
  const sideBySide = to.y < from.y + from.h && from.y < to.y + to.h;
  if (sideBySide) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'bottom' : 'top';
}

export function pointOn(b: Box, side: Side, fraction: number): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: b.x + b.w * fraction, y: b.y };
    case 'bottom':
      return { x: b.x + b.w * fraction, y: b.y + b.h };
    case 'left':
      return { x: b.x, y: b.y + b.h * fraction };
    case 'right':
      return { x: b.x + b.w, y: b.y + b.h * fraction };
  }
}

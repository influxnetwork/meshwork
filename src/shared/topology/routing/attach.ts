/** Where each link leaves its source and enters its target, and the lane it runs in. */
import { type Side, type Box, type Attachment, LANE_GAP, LANE_START, facingSide, pointOn } from './geometry';
import { separateCables } from './separate';

/** A node with at least this many links leaving its bottom sends the outermost ones out of its sides. */
const SPREAD_MIN = 5;

/** Most links moved to each of the left and right sides. */
const SPREAD_PER_SIDE = 2;

interface Link {
  id: string;
  source: string;
  target: string;
}

/** One end of a link: the node it is on, the node at its other end, the side it uses and whether it is the source or the target end. */
interface End {
  link: string;
  node: string;
  other: string;
  side: Side;
  role: 's' | 't';
  /** True for a link moved from the bottom of its node to one of its sides. */
  spread?: boolean;
}

/** Where an end of a link sits on its node, and its place among the links sharing that side. */
interface EndPoint {
  x: number;
  y: number;
  side: Side;
  rank: number;
}

type Boxes = ReadonlyMap<string, Box>;

/** Centre of a card, across. */
const cx = (b: Box) => b.x + b.w / 2;

/**
 * Where each link leaves and enters its nodes: on the side facing the other end. Links sharing a
 * side are spread along it, ordered by where their other ends sit, so they do not cross.
 *
 * When many links leave a node's bottom, the ones going furthest left and right (to devices wholly
 * beyond that edge of the node) leave through the left and right sides instead, so the bottom keeps
 * fewer, wider-spaced links. These run out sideways and drop straight into their device; the one
 * going furthest leaves highest, so they nest without crossing.
 *
 * Cables of different nodes are then moved clear of each other (`separateCables`), unless
 * `lanesOnly` asks for the lanes alone.
 */
export function attachLinks(boxes: Boxes, links: Link[], lanesOnly = false): Map<string, Attachment> {
  const ends = linkEnds(boxes, links);
  spreadDownward(boxes, ends);
  const points = endPoints(boxes, ends);
  const out = new Map<string, Attachment>();
  for (const l of links) {
    const s = points.get(`${l.id}|s`);
    const t = points.get(`${l.id}|t`);
    if (s && t) out.set(l.id, { sx: s.x, sy: s.y, sourceSide: s.side, sourceRank: s.rank, tx: t.x, ty: t.y, targetSide: t.side });
  }
  assignLanes(links, out, new Set(ends.filter((e) => e.spread).map((e) => e.link)));
  if (!lanesOnly) separateCables(boxes, links, out);
  return out;
}

/** The two ends of every link whose nodes both have a box, each on the side that faces the other. */
function linkEnds(boxes: Boxes, links: Link[]): End[] {
  const ends: End[] = [];
  for (const l of links) {
    const s = boxes.get(l.source);
    const t = boxes.get(l.target);
    if (!s || !t) continue;
    ends.push({ link: l.id, node: l.source, other: l.target, side: facingSide(s, t), role: 's' });
    ends.push({ link: l.id, node: l.target, other: l.source, side: facingSide(t, s), role: 't' });
  }
  return ends;
}

/** Moves the outermost links of a crowded bottom side to the left and right sides of their node. */
function spreadDownward(boxes: Boxes, ends: End[]): void {
  const downward = new Map<string, End[]>();
  for (const e of ends) if (e.role === 's' && e.side === 'bottom') downward.set(e.node, [...(downward.get(e.node) ?? []), e]);
  for (const [node, list] of downward) {
    if (list.length < SPREAD_MIN) continue;
    const box = boxes.get(node) as Box;
    const far = (side: 'left' | 'right') =>
      list
        .filter((e) => {
          const o = boxes.get(e.other) as Box;
          return side === 'left' ? o.x + o.w < box.x : o.x > box.x + box.w;
        })
        .sort((a, b) => Math.abs(cx(boxes.get(b.other) as Box) - cx(box)) - Math.abs(cx(boxes.get(a.other) as Box) - cx(box)))
        .slice(0, SPREAD_PER_SIDE);
    for (const side of ['left', 'right'] as const)
      for (const e of far(side)) {
        e.side = side;
        e.spread = true;
      }
  }
}

/** The point of every end, by link and role ("id|s", "id|t"): the ends sharing a side of a node are spread along it. */
function endPoints(boxes: Boxes, ends: End[]): Map<string, EndPoint> {
  const groups = new Map<string, End[]>();
  for (const e of ends) groups.set(`${e.node}|${e.side}`, [...(groups.get(`${e.node}|${e.side}`) ?? []), e]);
  const points = new Map<string, EndPoint>();
  for (const list of groups.values()) {
    const first = list[0] as End;
    const box = boxes.get(first.node) as Box;
    // A single link uses the middle of the side; several share its inner 80%.
    alongSide(boxes, list).forEach((e, i, sorted) => {
      const fraction = sorted.length === 1 ? 0.5 : 0.1 + (0.8 * (i + 0.5)) / sorted.length;
      points.set(`${e.link}|${e.role}`, { ...pointOn(box, e.side, fraction), side: e.side, rank: i });
    });
  }
  return points;
}

/** The ends sharing one side of a node, in the order they take along it. Links moved to a side go furthest-first from its top; the rest follow their far ends. */
function alongSide(boxes: Boxes, list: End[]): End[] {
  const first = list[0] as End;
  const box = boxes.get(first.node) as Box;
  const along = first.side === 'top' || first.side === 'bottom' ? 'x' : 'y';
  const centre = (id: string) => {
    const b = boxes.get(id) as Box;
    return along === 'x' ? b.x + b.w / 2 : b.y + b.h / 2;
  };
  const distance = (e: End) => Math.abs(cx(boxes.get(e.other) as Box) - cx(box));
  return [...list].sort((a, b) =>
    a.spread && b.spread ? distance(b) - distance(a) : a.spread ? -1 : b.spread ? 1 : centre(a.other) - centre(b.other),
  );
}

/**
 * Lanes: links leaving one side turn at different distances from it. Links heading one way take
 * lanes from the far end of the side inwards, so their bends never cross each other. Links moved
 * to a side (`spread`) need no lane: each makes a single bend straight into its device. The lane
 * and the turn are written on the attachments of `out`.
 */
function assignLanes(links: Link[], out: Map<string, Attachment>, spread: ReadonlySet<string>): void {
  const bySide = new Map<string, string[]>();
  for (const l of links) {
    const a = out.get(l.id);
    if (a && !spread.has(l.id)) bySide.set(`${l.source}|${a.sourceSide}`, [...(bySide.get(`${l.source}|${a.sourceSide}`) ?? []), l.id]);
  }
  for (const ids of bySide.values()) {
    if (ids.length >= 2) laneSide(ids.map((id) => out.get(id) as Attachment));
  }
}

/** Gives a lane, and the distance at which it turns, to each of the links leaving one side of a node. */
function laneSide(items: Attachment[]): void {
  const vertical = (items[0] as Attachment).sourceSide === 'top' || (items[0] as Attachment).sourceSide === 'bottom';
  const start = (a: Attachment) => (vertical ? a.sx : a.sy);
  const end = (a: Attachment) => (vertical ? a.tx : a.ty);
  const forward = items.filter((a) => end(a) >= start(a)).sort((a, b) => start(b) - start(a));
  const backward = items.filter((a) => end(a) < start(a)).sort((a, b) => start(a) - start(b));
  // Links heading the other way take the lanes after these: sharing a lane would put the port
  // labels of a left-going and a right-going link at the same height, where they can collide.
  for (const [lane, first] of [[forward, 0], [backward, forward.length]] as const) {
    lane.forEach((a, k) => {
      const i = first + k;
      const dir = a.sourceSide === 'bottom' || a.sourceSide === 'right' ? 1 : -1;
      const from = vertical ? a.sy : a.sx;
      const to = vertical ? a.ty : a.tx;
      const wanted = from + dir * (LANE_START + i * LANE_GAP);
      a.lane = i;
      // Never turn past the far end; keep a little room before it.
      a.turn = dir > 0 ? Math.min(wanted, to - 10) : Math.max(wanted, to + 10);
    });
  }
}

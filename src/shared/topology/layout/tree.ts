/** Positions of the nodes of a map: a tree from the internet down, with groups and wrapping rows. */
import { attachLinks } from '../routing/attach';
import { type Box, LANE_GAP, LANE_START } from '../routing/geometry';
import { type MapNode, type MapNodeKind, type Topology, INTERNET_ID } from '../types';

export interface Size {
  w: number;
  h: number;
}

export const NODE_SIZE: Record<MapNodeKind, Size> = {
  internet: { w: 176, h: 52 },
  gateway: { w: 216, h: 60 },
  device: { w: 216, h: 52 },
  group: { w: 216, h: 40 },
};

/** Extra height of a router card that lists the VLANs it routes. */
export const ROUTES_ROW = 22;

/** Extra height of a router card that names the shared gateway addresses it holds. */
export const GATEWAY_ROW = 18;

/** A device drawn inside a group container. */
export const MEMBER_SIZE: Size = { w: 232, h: 42 };

export const GROUP_HEADER = 40;

/** Room kept inside a group container, around its devices. */
const GROUP_PAD = 10;

const MEMBER_GAP = 8;

const GAP_X = 32; // between siblings

const TREE_GAP = 120; // between two trees standing side by side: room for the link that joins them and its port names

const GAP_Y = 96; // between a parent and its children: room for a few cable lanes and their labels

/** A node with at least this many end devices below it lays them out in two staggered rows. */
export const WRAP_MIN = 9;

/** Gap between devices of a staggered row: a cable to the row behind drops through it, with its label. */
const WRAP_GAP = 72;

/** Vertical space between the two staggered rows. */
const WRAP_ROW_GAP = 56;

export type Positions = Record<string, { x: number; y: number }>;

export interface Layout {
  /** Top-left corner; relative to the group for contained devices, absolute otherwise. */
  positions: Positions;
  /** Size of every node (group containers grow with their devices). */
  sizes: Record<string, Size>;
}

/** The map as the layout reads it, with the positions and sizes it works out. */
interface Plan {
  byId: ReadonlyMap<string, MapNode>;
  /** Node → the nodes that hang from it. */
  kids: ReadonlyMap<string, string[]>;
  positions: Positions;
  sizes: Record<string, Size>;
  /** Node → the width of the tree below it. */
  widths: Map<string, number>;
  /** A node is measured and placed once: a map whose links looped would otherwise never end. */
  measured: Set<string>;
  laid: Set<string>;
}

/** Columns inside a group: tall rather than wide, so the map keeps a readable shape. */
export function memberColumns(n: number): number {
  return n <= 8 ? 1 : n <= 20 ? 2 : 3;
}

/**
 * Top-down tree layout. Each parent is centred over its children; a group is a container whose
 * devices are stacked in one to three columns. Returns positions and sizes for every node.
 */
export function layoutTree(topo: Topology, rootId = INTERNET_ID): Layout {
  const byId = new Map(topo.nodes.map((n) => [n.id, n]));
  const kids = new Map<string, string[]>();
  for (const e of topo.edges) if (byId.has(e.target)) kids.set(e.source, [...(kids.get(e.source) ?? []), e.target]);
  const plan: Plan = { byId, kids, positions: {}, sizes: {}, widths: new Map(), measured: new Set(), laid: new Set() };
  sizeNodes(topo, plan);
  // Each root heads a tree; the trees stand side by side, their tops level.
  let left = 0;
  for (const root of topo.roots?.length ? topo.roots : [rootId]) {
    if (!byId.has(root)) continue;
    const width = measure(plan, root);
    place(plan, root, left, 0);
    left += width + TREE_GAP;
  }
  standUnderTwoNeighbours(topo, plan);
  return { positions: plan.positions, sizes: plan.sizes };
}

const sizeOf = (plan: Plan, id: string) => plan.sizes[id] ?? NODE_SIZE.device;
const centre = (plan: Plan, id: string) => (plan.positions[id]?.x ?? 0) + sizeOf(plan, id).w / 2;

/** Gives every node its size, and every device inside a group its place within the group. */
function sizeNodes(topo: Topology, plan: Plan): void {
  const members = new Map<string, string[]>();
  for (const n of topo.nodes) if (n.parent) members.set(n.parent, [...(members.get(n.parent) ?? []), n.id]);
  for (const n of topo.nodes) {
    if (n.kind === 'group') sizeGroup(plan, n.id, members.get(n.id) ?? []);
    else plan.sizes[n.id] = cardSize(n);
  }
}

/** The size of the card of a node that is not a group: taller when it lists the VLANs it routes or the shared addresses it holds. */
function cardSize(n: MapNode): Size {
  const base = n.parent ? MEMBER_SIZE : NODE_SIZE[n.sharedGateway ? 'device' : n.kind];
  const rows = n.parent ? 0 : (n.routes?.some((r) => r.vlan !== undefined) ? ROUTES_ROW : 0) + (n.gateways?.length ? GATEWAY_ROW : 0);
  return rows ? { w: base.w, h: base.h + rows } : base;
}

/** A group container: its header plus a grid of the cards of its devices. */
function sizeGroup(plan: Plan, id: string, list: string[]): void {
  if (!list.length) {
    plan.sizes[id] = NODE_SIZE.group;
    return;
  }
  const cols = memberColumns(list.length);
  const rows = Math.ceil(list.length / cols);
  plan.sizes[id] = {
    w: Math.max(NODE_SIZE.group.w, cols * MEMBER_SIZE.w + (cols - 1) * MEMBER_GAP + GROUP_PAD * 2),
    h: GROUP_HEADER + rows * MEMBER_SIZE.h + (rows - 1) * MEMBER_GAP + GROUP_PAD,
  };
  list.forEach((member, i) => {
    plan.positions[member] = { x: GROUP_PAD + (i % cols) * (MEMBER_SIZE.w + MEMBER_GAP), y: GROUP_HEADER + Math.floor(i / cols) * (MEMBER_SIZE.h + MEMBER_GAP) };
  });
}

/**
 * True when the children of a node are laid out in two staggered rows: many end devices of the
 * same card size. Child i sits half a step right of child i-1, alternating rows, so a cable to
 * the back row drops through the gap between two front-row cards and the left-to-right order is
 * kept.
 */
function wraps(plan: Plan, id: string): boolean {
  const { byId, kids } = plan;
  const children = kids.get(id) ?? [];
  if (children.length < WRAP_MIN) return false;
  const w = sizeOf(plan, children[0] as string).w;
  const h = sizeOf(plan, children[0] as string).h;
  return children.every((k) => !(kids.get(k)?.length) && byId.get(k)?.kind === 'device' && sizeOf(plan, k).w === w && sizeOf(plan, k).h === h);
}

/** The width of the tree below a node, the node included; kept for every node it passes. */
function measure(plan: Plan, id: string): number {
  const { kids, widths, measured } = plan;
  const own = sizeOf(plan, id).w;
  if (measured.has(id)) return widths.get(id) ?? own;
  measured.add(id);
  const children = kids.get(id) ?? [];
  for (const k of children) measure(plan, k);
  let w: number;
  if (wraps(plan, id)) {
    const cw = sizeOf(plan, children[0] as string).w;
    w = Math.max(own, ((children.length - 1) * (cw + WRAP_GAP)) / 2 + cw);
  } else {
    w = children.length ? Math.max(own, children.reduce((sum, k) => sum + (widths.get(k) ?? 0), 0) + GAP_X * (children.length - 1)) : own;
  }
  widths.set(id, w);
  return w;
}

/** Places a node centred over the room its tree takes, from `left`, and its children below it. */
function place(plan: Plan, id: string, left: number, top: number): void {
  if (plan.laid.has(id)) return;
  plan.laid.add(id);
  const width = plan.widths.get(id) ?? sizeOf(plan, id).w;
  plan.positions[id] = { x: left + (width - sizeOf(plan, id).w) / 2, y: top };
  if (wraps(plan, id)) placeStaggered(plan, id, left, top);
  else placeRow(plan, id, left, top);
}

/** Places the children of a node in two staggered rows below it. */
function placeStaggered(plan: Plan, id: string, left: number, top: number): void {
  const { kids, positions, widths } = plan;
  const size = sizeOf(plan, id);
  const width = widths.get(id) ?? size.w;
  const children = kids.get(id) ?? [];
  const c = sizeOf(plan, children[0] as string);
  const step = (c.w + WRAP_GAP) / 2;
  const total = ((children.length - 1) * step) + c.w;
  const x0 = left + (width - total) / 2;
  const boxes = children.map((_, i) => ({ x: x0 + i * step, w: c.w, h: c.h }));
  // Room for the lanes is worked out for the front row; the back row sits below it.
  const gap = childGap({ ...(positions[id] as { x: number; y: number }), ...size }, boxes);
  const front = top + size.h + gap;
  children.forEach((k, i) => {
    positions[k] = { x: (boxes[i] as { x: number }).x, y: i % 2 === 0 ? front : front + c.h + WRAP_ROW_GAP };
  });
}

/** Places the children of a node side by side below it, each with the tree it heads. */
function placeRow(plan: Plan, id: string, left: number, top: number): void {
  const { kids, positions, widths } = plan;
  const size = sizeOf(plan, id);
  const width = widths.get(id) ?? size.w;
  const children = kids.get(id) ?? [];
  const total = children.reduce((sum, k) => sum + (widths.get(k) ?? 0), 0) + GAP_X * Math.max(0, children.length - 1);
  let x = left + (width - total) / 2;
  const lefts = children.map((k) => {
    const at = x;
    x += (widths.get(k) ?? 0) + GAP_X;
    return at;
  });
  const gap = childGap({ ...(positions[id] as { x: number; y: number }), ...size }, children.map((k, i) => ({ x: (lefts[i] as number) + ((widths.get(k) ?? 0) - sizeOf(plan, k).w) / 2, w: sizeOf(plan, k).w, h: sizeOf(plan, k).h })));
  children.forEach((k, i) => place(plan, k, lefts[i] as number, top + size.h + gap));
}

/**
 * Moves a node and everything below it. A device inside a group is placed within its group and
 * never moved here; a move reaches each node below once, so links that loop cannot carry it round
 * again.
 */
function shift(plan: Plan, id: string, by: { dx: number; dy: number }, seen = new Set<string>()): void {
  const at = plan.positions[id];
  if (seen.has(id) || !at || plan.byId.get(id)?.parent) return;
  seen.add(id);
  plan.positions[id] = { x: at.x + by.dx, y: at.y + by.dy };
  for (const k of plan.kids.get(id) ?? []) shift(plan, k, by, seen);
}

/** A node, a neighbour in its row, and the devices below the node that are cabled to both. */
interface Shared {
  first: string;
  second: string;
  /** Everything below `first`, from left to right. */
  below: string[];
  /** Those of `below` cabled to `second` too. */
  order: string[];
  /** How many of `below` only `first` holds. */
  alone: number;
  /** True when `second` stands to the right of `first`. */
  right: boolean;
}

/**
 * Devices cabled to two neighbours of the row above (one cable carries their traffic, spanning
 * tree holds the other back) stand under the two, spread from one to the other, with whatever
 * hangs from them: a single one in between, two under one each. Devices the first neighbour holds
 * alone keep their place, and then the nearest of the others keeps its place too; this needs the
 * devices cabled to both to be the ones on the side of the second neighbour. It holds only when
 * the second neighbour has nothing below it of its own, so the room under it is free, and when
 * the devices fit side by side without reaching past it.
 */
function standUnderTwoNeighbours(topo: Topology, plan: Plan): void {
  const joined = new Set((topo.redundant ?? []).flatMap((e) => [`${e.source}|${e.target}`, `${e.target}|${e.source}`]));
  // Rows from the top down, so what a row above moves is in place before the rows below it are looked at.
  const above = (id: string) => plan.positions[id] ?? { x: 0, y: 0 };
  const rows = [...plan.kids].sort(([p], [q]) => above(p).y - above(q).y || above(p).x - above(q).x || p.localeCompare(q)).map(([, row]) => row);
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const shared = cabledToBoth(plan, joined, row, i);
      if (shared) spreadBetween(plan, shared);
    }
  }
}

/** The node at `i` of a row with the neighbour beside it that shares devices with it, when those devices can stand under the two. */
function cabledToBoth(plan: Plan, joined: ReadonlySet<string>, row: string[], i: number): Shared | undefined {
  const { byId, kids, positions } = plan;
  const first = row[i] as string;
  const below = [...(kids.get(first) ?? [])].sort((p, q) => centre(plan, p) - centre(plan, q));
  if (!below.length || byId.get(first)?.kind === 'group' || wraps(plan, first)) return undefined;
  const free = (q: string | undefined): q is string => q !== undefined && byId.get(q)?.kind !== 'group' && !(kids.get(q)?.length) && positions[q]?.y === positions[first]?.y;
  const second = [row[i - 1], row[i + 1]].filter(free).find((q) => below.some((k) => joined.has(`${q}|${k}`)));
  if (!second) return undefined;
  const order = below.filter((k) => joined.has(`${second}|${k}`));
  const alone = below.length - order.length;
  // The ones cabled to both are the ones nearest the second neighbour, so none passes over another.
  const right = centre(plan, second) > centre(plan, first);
  if (alone && (order.length < 2 || !below.slice(right ? alone : 0, right ? undefined : order.length).every((k) => order.includes(k)))) return undefined;
  return { first, second, below, order, alone, right };
}

/** Spreads the devices cabled to two neighbours from one to the other, and moves their row down to make room. */
function spreadBetween(plan: Plan, shared: Shared): void {
  const { first, second, below, order, alone, right } = shared;
  const near = (right ? order[0] : order[order.length - 1]) as string;
  const start = alone ? centre(plan, near) : centre(plan, first);
  const from = Math.min(start, centre(plan, second));
  const to = Math.max(start, centre(plan, second));
  const width = (id: string) => plan.widths.get(id) ?? sizeOf(plan, id).w;
  // The cables of the second neighbour turn in lanes of their own: the row moves down to make room for them.
  const room = order.length * LANE_GAP;
  const rest = below.filter((k) => !order.includes(k));
  if (order.length === 1) {
    shift(plan, order[0] as string, { dx: (from + to) / 2 - centre(plan, order[0] as string), dy: room });
    return;
  }
  const step = (to - from) / (order.length - 1);
  const fits = order.every((k, n) => n === 0 || step >= width(order[n - 1] as string) / 2 + width(k) / 2 + GAP_X);
  // The outermost must not reach past the card above it by more than half the room between siblings.
  const outer = (right ? order[order.length - 1] : order[0]) as string;
  if (!fits || width(outer) / 2 > sizeOf(plan, second).w / 2 + GAP_X / 2) return;
  order.forEach((k, n) => shift(plan, k, { dx: from + n * step - centre(plan, k), dy: room }));
  for (const k of rest) shift(plan, k, { dx: 0, dy: room });
}

/** Room kept below the deepest lane, for the drop into the child and the port label on it. */
const LANE_CLEAR = 100;

/**
 * Vertical space between a parent and its row of children: enough for every link leaving the
 * parent's bottom to turn in its own lane, with clear room below the last lane. `children` gives
 * each child's left edge and size; their row's height does not change the answer.
 */
function childGap(parent: Box, children: { x: number; w: number; h: number }[]): number {
  if (children.length < 2) return GAP_Y;
  const boxes = new Map<string, Box>([['p', parent]]);
  children.forEach((c, i) => boxes.set(`c${i}`, { x: c.x, y: parent.y + parent.h + GAP_Y, w: c.w, h: c.h }));
  const at = attachLinks(
    boxes,
    children.map((_, i) => ({ id: `c${i}`, source: 'p', target: `c${i}` })),
    true,
  );
  const deepest = Math.max(-1, ...[...at.values()].map((a) => (a.sourceSide === 'bottom' ? (a.lane ?? 0) : -1)));
  return deepest < 0 ? GAP_Y : Math.max(GAP_Y, LANE_START + deepest * LANE_GAP + LANE_CLEAR);
}

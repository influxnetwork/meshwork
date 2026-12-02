/** Where the port and middle labels of a cable go so that none covers another or a node. */
import type { Box } from '../routing/geometry';

export interface Point {
  x: number;
  y: number;
}

export interface LabelSize {
  w: number;
  h: number;
}

export interface CableLabels {
  src?: Point;
  dst?: Point;
  mid?: Point;
}

/** Share of the cable, from its own end, where a port name sits: nearer its device than the middle. */
const PORT_SHARE = 0.28;

/** Space kept between a label and the card, and between two labels. */
const LABEL_GAP = 6;

/**
 * Furthest a port name's near edge moves from its device on a long cable: it moves out with the
 * cable's length, so labels of nearby cables spread apart, but stays readable as that device's.
 */
const PORT_MAX_GAP = 90;

/** The path of one cable as the placing of its labels sees it. */
interface Path {
  /** Its length. */
  total: number;
  /** The point at a distance along it. */
  at: (distance: number) => Point;
  /** The rendered boxes of its labels. */
  sizes: { src?: LabelSize; dst?: LabelSize; mid?: LabelSize };
  /** Label boxes already placed by other cables. */
  avoid: readonly Box[];
}

/** The labels of a cable while they are placed. Distances are measured from each port name's own end. */
interface Placing {
  c: Path;
  out: CableLabels;
  srcD: number;
  dstD: number;
  /** The closest each port name can sit to its own end. */
  srcMin: number;
  dstMin: number;
  /** The middle of the cable, where its middle label goes when nothing is in the way. */
  middle?: Point;
}

/**
 * Where the labels of one cable go: the port name of each end on the cable, a share of its length
 * from the device that owns the port, and the PoE or traffic label at the middle. Positions sit on
 * straight stretches, not on bends. On short cables the port names move towards their own ends to
 * make room; when even that is not enough, the middle label moves beside the line, and the port
 * names last of all, so no two labels cover each other.
 *
 * `at` gives the point at a distance along the cable; sizes are the rendered label boxes.
 */
export function placeCableLabels(
  total: number,
  at: (distance: number) => Point,
  sizes: { src?: LabelSize; dst?: LabelSize; mid?: LabelSize },
  /** Label boxes already placed by other cables; these labels slide along their cable to stay clear. */
  avoid: readonly Box[] = [],
): CableLabels {
  if (!(total > 0)) return {};
  const st = startingPlaces({ total, at, sizes, avoid });
  portsGiveWay(st);
  splitShortCable(st);
  st.out.mid = st.middle;
  // Other cables' labels: each label here slides along its own cable until it is clear of them.
  if (avoid.length) {
    slide(st, 'src');
    slide(st, 'dst');
  }
  placeMiddle(st);
  // A cable that is not drawn yet can measure as NaN; such positions are left out.
  const finite = (p?: Point) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : undefined);
  return { src: finite(st.out.src), dst: finite(st.out.dst), mid: finite(st.out.mid) };
}

const clampS = (c: Path, s: number) => Math.min(c.total, Math.max(0, s));

/** Whether the cable runs level or upright at a distance along it; neither on a bend or a slant. */
function dirAt(c: Path, s: number): 'h' | 'v' | undefined {
  const a = c.at(clampS(c, s - 3));
  const b = c.at(clampS(c, s + 3));
  if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) >= 0.5) return 'h';
  if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) >= 0.5) return 'v';
  return undefined;
}

/** The nearest distance to `s` that lies on a straight stretch. */
function snap(c: Path, s: number): number {
  for (let d = 0; d <= 30; d += 3) {
    if (dirAt(c, s + d) && s + d <= c.total) return s + d;
    if (dirAt(c, s - d) && s - d >= 0) return s - d;
  }
  return s;
}

/** Length a label takes up along the cable at distance `s`. */
const extent = (c: Path, size: LabelSize, s: number) => (dirAt(c, s) === 'h' ? size.w : size.h);

const box = (p: Point, size: LabelSize) => ({ x: p.x - size.w / 2, y: p.y - size.h / 2, w: size.w, h: size.h });

/** True when two boxes are closer than the space kept between labels. */
const tooClose = (p: Box, q: Box) => p.x < q.x + q.w + LABEL_GAP && q.x < p.x + p.w + LABEL_GAP && p.y < q.y + q.h + LABEL_GAP && q.y < p.y + p.h + LABEL_GAP;

/** True when two labels, each at its point, would cover each other; a label that is not there covers nothing. */
function overlaps(a?: Point, sa?: LabelSize, b?: Point, sb?: LabelSize): boolean {
  if (!a || !b || !sa || !sb) return false;
  return tooClose(box(a, sa), box(b, sb));
}

/** First and last distance of the straight stretch through `s`. */
function run(c: Path, s: number): [number, number] {
  const d = dirAt(c, s);
  if (!d) return [s, s];
  let a = s;
  let b = s;
  while (a > 0 && dirAt(c, a - 4) === d) a -= 4;
  while (b < c.total && dirAt(c, b + 4) === d) b += 4;
  return [Math.max(0, a - 3), Math.min(c.total, b + 3)];
}

/** The closest a label can sit to an end of the cable: half its length there, and the gap. */
const minFrom = (c: Path, size: LabelSize, fromEnd: boolean) => extent(c, size, fromEnd ? c.total - 4 : 4) / 2 + LABEL_GAP;

/** Where a port name starts: a share of the cable from its own end, never past the middle nor too far from its device. */
const startFrom = (c: Path, size: LabelSize, fromEnd: boolean) =>
  Math.max(minFrom(c, size, fromEnd), Math.min(c.total * PORT_SHARE, c.total * 0.45, minFrom(c, size, fromEnd) + PORT_MAX_GAP));

/**
 * The point of a port name at a distance from its own end. A label past a bend sits wholly on its
 * own stretch, clear of the corner, so it never reaches back over the bend into the cables beside it.
 */
function pos(c: Path, d: number, fromEnd: boolean, size: LabelSize): Point {
  let s = snap(c, clampS(c, fromEnd ? c.total - d : d));
  const half = extent(c, size, s) / 2 + LABEL_GAP;
  const [a, b] = run(c, s);
  if (!fromEnd && a > 0 && s - a < half) s = Math.min(a + half, (a + b) / 2);
  if (fromEnd && b < c.total && b - s < half) s = Math.max(b - half, (a + b) / 2);
  return c.at(s);
}

/** The closest distance from its own end at which a port name has a straight stretch long enough. */
function closest(c: Path, size: LabelSize, fromEnd: boolean, from: number): number {
  for (let d = from; d < c.total / 2; d += 2) {
    const s = snap(c, clampS(c, fromEnd ? c.total - d : d));
    const [a, b] = run(c, s);
    if (b - a >= extent(c, size, s) + LABEL_GAP) return d;
  }
  return from;
}

/** The port names at their starting distances, and the middle of the cable. */
function startingPlaces(c: Path): Placing {
  const { sizes, total } = c;
  const srcStart = sizes.src ? startFrom(c, sizes.src, false) : 0;
  const dstStart = sizes.dst ? startFrom(c, sizes.dst, true) : 0;
  // Copied field by field: browser points keep x and y on their prototype, which spreading skips.
  const halfway = c.at(snap(c, total / 2));
  const middle = sizes.mid ? { x: halfway.x, y: halfway.y } : undefined;
  const srcMin = sizes.src ? closest(c, sizes.src, false, minFrom(c, sizes.src, false)) : 0;
  const dstMin = sizes.dst ? closest(c, sizes.dst, true, minFrom(c, sizes.dst, true)) : 0;
  const st: Placing = { c, out: {}, srcD: Math.max(srcStart, srcMin), dstD: Math.max(dstStart, dstMin), srcMin, dstMin, middle };
  placePorts(st);
  return st;
}

/** Puts each port name at its distance from its own end. */
function placePorts(st: Placing): void {
  const { c, out } = st;
  out.src = c.sizes.src ? pos(c, st.srcD, false, c.sizes.src) : undefined;
  out.dst = c.sizes.dst ? pos(c, st.dstD, true, c.sizes.dst) : undefined;
}

/** Port names give way first, sliding towards their own device, while they cover the middle label or each other. */
function portsGiveWay(st: Placing): void {
  const { out } = st;
  const { sizes } = st.c;
  for (let i = 0; i < 200; i++) {
    const srcHit = overlaps(out.src, sizes.src, st.middle, sizes.mid) || overlaps(out.src, sizes.src, out.dst, sizes.dst);
    const dstHit = overlaps(out.dst, sizes.dst, st.middle, sizes.mid) || overlaps(out.src, sizes.src, out.dst, sizes.dst);
    const srcCan = sizes.src && st.srcD > st.srcMin;
    const dstCan = sizes.dst && st.dstD > st.dstMin;
    if (!(srcHit && srcCan) && !(dstHit && dstCan)) break;
    if (srcHit && srcCan) st.srcD = Math.max(st.srcMin, st.srcD - 2);
    if (dstHit && dstCan) st.dstD = Math.max(st.dstMin, st.dstD - 2);
    placePorts(st);
  }
}

/** Very short cables: the two port names sit on either side of the line. */
function splitShortCable(st: Placing): void {
  const { out } = st;
  const { sizes } = st.c;
  if (!(out.src && out.dst && sizes.src && sizes.dst && overlaps(out.src, sizes.src, out.dst, sizes.dst))) return;
  if (dirAt(st.c, st.srcD) === 'h') {
    out.src = { x: out.src.x, y: out.src.y - sizes.src.h / 2 - 2 };
    out.dst = { x: out.dst.x, y: out.dst.y + sizes.dst.h / 2 + 2 };
  } else {
    out.src = { x: out.src.x - sizes.src.w / 2 - 2, y: out.src.y };
    out.dst = { x: out.dst.x + sizes.dst.w / 2 + 2, y: out.dst.y };
  }
}

/** True when a label at a point is clear of the labels of other cables; a label that is not there is clear. */
function clearOf(c: Path, p: Point | undefined, size: LabelSize | undefined): boolean {
  if (!p || !size) return true;
  const a = box(p, size);
  return !c.avoid.some((q) => tooClose(a, q));
}

const portsClear = (st: Placing) => !overlaps(st.out.src, st.c.sizes.src, st.out.dst, st.c.sizes.dst);

/** True when no two labels of this cable cover each other. */
const ownClear = (st: Placing) =>
  portsClear(st) && !overlaps(st.out.src, st.c.sizes.src, st.out.mid, st.c.sizes.mid) && !overlaps(st.out.dst, st.c.sizes.dst, st.out.mid, st.c.sizes.mid);

/**
 * Moves a port name clear of the labels of other cables: away from its device along the cable,
 * as far as the other end's own label allows; with nowhere clear along it, beside it. With
 * nowhere clear at all it stays where it was.
 */
function slide(st: Placing, end: 'src' | 'dst'): void {
  const { c, out } = st;
  const size = c.sizes[end];
  if (!size || !out[end] || clearOf(c, out[end], size)) return;
  const before = { d: end === 'src' ? st.srcD : st.dstD, p: out[end] };
  // As far as the other end's own label allows (checked below), not just to the middle.
  const limit = c.total - minFrom(c, size, end !== 'dst');
  const span = { from: before.d, limit };
  if (slideAlong(st, end, size, span) || standBeside(st, end, size, span)) return;
  out[end] = before.p;
}

/** The distances from its own end over which a port name looks for a clear spot. */
interface Span {
  from: number;
  limit: number;
}

/** Tries the spots along the cable from a distance on; true when the port name found one clear. The middle label of this cable moves out of the way afterwards. */
function slideAlong(st: Placing, end: 'src' | 'dst', size: LabelSize, span: Span): boolean {
  const { c, out } = st;
  for (let d = span.from + 4; d < span.limit; d += 4) {
    const p = pos(c, d, end === 'dst', size);
    out[end] = p;
    if (clearOf(c, p, size) && portsClear(st)) return true;
  }
  return false;
}

/** Tries the spots beside the cable, on whichever side is free, at the closest distance that works; true when the port name found one clear. */
function standBeside(st: Placing, end: 'src' | 'dst', size: LabelSize, span: Span): boolean {
  const { c, out } = st;
  const fromEnd = end === 'dst';
  for (let d = span.from; d < span.limit; d += 4) {
    const p = pos(c, d, fromEnd, size);
    const dir = dirAt(c, fromEnd ? c.total - d : d);
    const beside =
      dir === 'h'
        ? [{ x: p.x, y: p.y - size.h - 2 }, { x: p.x, y: p.y + size.h + 2 }]
        : [{ x: p.x - size.w / 2 - 6, y: p.y }, { x: p.x + size.w / 2 + 6, y: p.y }];
    for (const q of beside) {
      out[end] = q;
      if (clearOf(c, q, size) && portsClear(st)) return true;
    }
  }
  return false;
}

/**
 * The middle label stays on its cable: where the middle is taken, by the port names of this
 * cable or by the labels of others, it takes the free spot along the cable nearest the middle.
 * Only when the cable has none does it stand beside the line.
 */
function placeMiddle(st: Placing): void {
  const { c, out } = st;
  const midSize = c.sizes.mid;
  if (!(midSize && out.mid && (!clearOf(c, out.mid, midSize) || !ownClear(st)))) return;
  const start = out.mid;
  if (searchMiddle(st, midSize, false) || afterPortsStepBack(st, midSize)) return;
  // Nothing is free anywhere: beside the middle of the line, clear of this cable's own port names at least.
  out.mid = start;
  if (!ownClear(st)) out.mid = besideMiddle(c, start, midSize);
}

/** The spot beside the middle of the line that the port names of this cable, at their largest, do not reach. */
function besideMiddle(c: Path, start: Point, midSize: LabelSize): Point {
  const tall = Math.max(c.sizes.src?.h ?? 0, c.sizes.dst?.h ?? 0);
  const wide = Math.max(c.sizes.src?.w ?? 0, c.sizes.dst?.w ?? 0);
  return dirAt(c, c.total / 2) === 'h' ? { x: start.x, y: start.y + tall / 2 + midSize.h / 2 + LABEL_GAP / 2 } : { x: start.x + wide / 2 + midSize.w / 2 + LABEL_GAP, y: start.y };
}

/** Tries the spots for the middle label from the middle outwards, on the line or beside it; true when it found one clear. */
function searchMiddle(st: Placing, midSize: LabelSize, beside: boolean): boolean {
  const { c, out } = st;
  const { total } = c;
  const fits = (q: Point) => {
    out.mid = q;
    return clearOf(c, q, midSize) && ownClear(st);
  };
  for (let k = 0; k <= 50 && k * 6 <= total / 2; k++) {
    for (const sign of k ? [1, -1] : [1]) {
      const d = total / 2 + sign * k * 6;
      if (k && (d < total * 0.12 || d > total * 0.88)) continue;
      if (middleSpots(c, midSize, d, beside).some(fits)) return true;
    }
  }
  return false;
}

/** The spots at a distance along the cable: on the line, or the two beside it. */
function middleSpots(c: Path, midSize: LabelSize, d: number, beside: boolean): Point[] {
  const pt = c.at(snap(c, d));
  if (!beside) return [{ x: pt.x, y: pt.y }];
  return dirAt(c, snap(c, d)) === 'h'
    ? [{ x: pt.x, y: pt.y - midSize.h - 2 }, { x: pt.x, y: pt.y + midSize.h + 2 }]
    : [{ x: pt.x - midSize.w / 2 - 6, y: pt.y }, { x: pt.x + midSize.w / 2 + 6, y: pt.y }];
}

/** No room on the cable: the port names step to their closest spots on it, then the middle label tries again, on the line and then beside it. */
function afterPortsStepBack(st: Placing, midSize: LabelSize): boolean {
  const { c, out } = st;
  const keep = { src: out.src, dst: out.dst };
  if (c.sizes.dst && out.dst) out.dst = pos(c, st.dstMin, true, c.sizes.dst);
  if (!clearOf(c, out.dst, c.sizes.dst)) out.dst = keep.dst;
  if (out.dst !== keep.dst && searchMiddle(st, midSize, false)) return true;
  out.dst = keep.dst;
  out.src = keep.src;
  return searchMiddle(st, midSize, true);
}

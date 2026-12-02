/** Cables of different devices that would run on the same line are moved apart. */
import { type Side, type Box, type Attachment, LANE_GAP } from './geometry';

/** Closest two level runs of different cables may be. */
const RUN_CLEAR = LANE_GAP - 4;

/** Closest two drops of different cables may be, side by side. */
const DROP_CLEAR = 8;

/** How far an end moves along its side to get out from under another cable. */
const DROP_STEP = 20;

/** The level stretch of a bent cable. */
interface Run {
  x1: number;
  x2: number;
  y: number;
}

/** The upright stretch of a cable at one of its ends. */
interface Drop {
  end: 's' | 't';
  x: number;
  y1: number;
  y2: number;
}

const upright = (side: Side) => side === 'top' || side === 'bottom';
const turnOf = (a: Attachment) => a.turn ?? (a.sy + a.ty) / 2;
const bent = (a: Attachment) => Math.abs(a.sx - a.tx) > 1;
const runOf = (a: Attachment): Run | undefined => (bent(a) ? { x1: Math.min(a.sx, a.tx), x2: Math.max(a.sx, a.tx), y: turnOf(a) } : undefined);
const dropsOf = (a: Attachment): Drop[] => [
  { end: 's', x: a.sx, y1: Math.min(a.sy, turnOf(a)), y2: Math.max(a.sy, turnOf(a)) },
  { end: 't', x: a.tx, y1: Math.min(a.ty, turnOf(a)), y2: Math.max(a.ty, turnOf(a)) },
];
/** True for a cable between a top and a bottom side: the only ones moved. */
const crossesLevels = (a: Attachment) => upright(a.sourceSide) && upright(a.targetSide) && a.sourceSide !== a.targetSide;

/**
 * Moves cables that would run over the cables of another device. Lanes keep the links of one side
 * of one device apart; two devices in a row know nothing of each other, so a cable from the second
 * can turn at the height where one from the first already runs, or drop down the line another
 * climbs. Cables are taken in the order given, each kept clear of those before it: its level run
 * moves a lane further from its source until it is free, and an end that shares its drop with
 * another cable moves along its side towards the cable's other end. A straight cable is never
 * bent, and a cable with nowhere to go stays where it was. Only cables between a top and a bottom
 * side are looked at; the rest keep the single bend they have.
 */
export function separateCables(boxes: ReadonlyMap<string, Box>, links: { id: string; source: string; target: string }[], out: Map<string, Attachment>): void {
  // Cables already in place do not move again: their stretches are worked out once.
  const runs: Run[] = [];
  const drops: Drop[] = [];
  for (const l of links) {
    const a = out.get(l.id);
    const source = boxes.get(l.source);
    const target = boxes.get(l.target);
    if (!a || !source || !target || !crossesLevels(a)) continue;
    if (bent(a) && drops.length) {
      clearRun(a, runs);
      clearDrops(a, drops, { source, target });
    }
    const run = runOf(a);
    if (run) runs.push(run);
    drops.push(...dropsOf(a));
  }
}

/** The level run of a cable takes a lane further from the source each time, never past the far end; with none free it stays where it was. */
function clearRun(a: Attachment, runs: readonly Run[]): void {
  const runUnder = (p: Run): Run | undefined => {
    for (const q of runs) if (Math.abs(p.y - q.y) < RUN_CLEAR && Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1) > 4) return q;
    return undefined;
  };
  const dir = a.ty > a.sy ? 1 : -1;
  const first = a.turn;
  let free = false;
  for (let tries = 0; tries < 12 && !free; tries++) {
    const over = runUnder(runOf(a) as Run);
    if (!over) {
      free = true;
      break;
    }
    const wanted = over.y + dir * LANE_GAP;
    if (dir > 0 ? wanted > a.ty - 10 : wanted < a.ty + 10) break;
    a.turn = wanted;
  }
  if (!free) a.turn = first;
}

/**
 * The drops of a cable: the end on a line another cable uses steps along its side towards its own
 * far end, as long as the cable stays longer than the step and the end stays on its card.
 */
function clearDrops(a: Attachment, drops: readonly Drop[], cards: { source: Box; target: Box }): void {
  /** The end of the cable whose drop shares a line with a drop already in place, if any. */
  const sharedDrop = (): 's' | 't' | undefined => {
    for (const p of dropsOf(a)) for (const q of drops) if (Math.abs(p.x - q.x) < DROP_CLEAR && Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1) > 4) return p.end;
    return undefined;
  };
  const before = { sx: a.sx, tx: a.tx };
  for (let tries = 0; tries < 6; tries++) {
    const end = sharedDrop();
    if (!end) break;
    const box = end === 's' ? cards.source : cards.target;
    const moved = (end === 's' ? a.sx : a.tx) + (end === 's' ? Math.sign(a.tx - a.sx) : Math.sign(a.sx - a.tx)) * DROP_STEP;
    if (Math.abs(a.sx - a.tx) < DROP_STEP * 2 || moved < box.x + 8 || moved > box.x + box.w - 8) {
      Object.assign(a, before);
      break;
    }
    if (end === 's') a.sx = moved;
    else a.tx = moved;
  }
}

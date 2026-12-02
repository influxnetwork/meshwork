/** A cable of the map: its line, the port names at its ends and the label at its middle. */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { BaseEdge, EdgeLabelRenderer, Position, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import { Zap } from 'lucide-react';
import { placeCableLabels, type Attachment, type Box, type CableLabels, type Side } from '../map-model';
import { FLOW_MIN_BPS, TRUNK_STRIPE } from './constants';
import { bundlePorts, middleLabel } from './format';
import { cableLabelBoxes } from './label-boxes';
import { RoutesTip, useTipAt } from './tips';
import type { LinkData } from './types';

interface Point {
  x: number;
  y: number;
}

interface Size {
  w: number;
  h: number;
}

type LinkProps = EdgeProps<Edge<LinkData>>;

const POSITION: Record<Side, Position> = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };

/** Same position within half a pixel; both absent counts as the same. */
const near = (a?: Point, b?: Point) => a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5);

const size = (el: HTMLDivElement | null): Size | undefined => (el ? { w: el.offsetWidth, h: el.offsetHeight } : undefined);

/** Where a label is drawn: centred on its place on the cable, else on the point given. */
const onLine = (p: Point | undefined, x: number, y: number) => `translate(-50%, -50%) translate(${p?.x ?? x}px, ${p?.y ?? y}px)`;

/** Each link sharing a side turns in its own lane. */
function laneTurn(at: Attachment | undefined, sourceSide: Side): { centerX?: number; centerY?: number } {
  if (at?.turn === undefined) return {};
  return sourceSide === 'top' || sourceSide === 'bottom' ? { centerY: at.turn } : { centerX: at.turn };
}

/**
 * The drawn line of a link, its ends and its middle. Links meet each node on the side facing the
 * other end; the handles only anchor them.
 */
function cableRoute(props: LinkProps) {
  const at = props.data?.at;
  const sourceSide: Side = at?.sourceSide ?? 'bottom';
  const targetSide: Side = at?.targetSide ?? 'top';
  const ends = { sx: at?.sx ?? props.sourceX, sy: at?.sy ?? props.sourceY, tx: at?.tx ?? props.targetX, ty: at?.ty ?? props.targetY };
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX: ends.sx,
    sourceY: ends.sy,
    sourcePosition: POSITION[sourceSide],
    targetX: ends.tx,
    targetY: ends.ty,
    targetPosition: POSITION[targetSide],
    borderRadius: 12,
    ...laneTurn(at, sourceSide),
  });
  return { ...ends, path, labelX, labelY };
}

/**
 * The length of a drawn cable and the point at any distance along it. The cable is measured once,
 * every 2 px; placement then reads these points instead of asking the browser for each one, which
 * is the costly part. Points are read lazily and kept, so a cable with few labels asks for few points.
 */
function cablePoints(el: SVGPathElement): { total: number; at: (d: number) => Point } {
  const total = el.getTotalLength();
  const step = 2;
  const last = Math.ceil(total / step);
  const samples = new Map<number, Point>();
  const sample = (k: number) => {
    let p = samples.get(k);
    if (!p) {
      const q = el.getPointAtLength(Math.min(k * step, total));
      p = { x: q.x, y: q.y };
      samples.set(k, p);
    }
    return p;
  };
  const at = (d: number) => {
    const i = Math.max(0, Math.min(last, (Number.isFinite(d) ? d : 0) / step));
    const a = sample(Math.floor(i));
    const b = sample(Math.ceil(i));
    const t = i - Math.floor(i);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  return { total, at };
}

/** The box a label of a given size takes when it is centred on a point; none when either is missing. */
const boxOf = (p?: Point, sz?: Size): Box[] => (p && sz ? [{ x: p.x - sz.w / 2, y: p.y - sz.h / 2, w: sz.w, h: sz.h }] : []);

/**
 * Where the labels of a cable go. Labels ride on the drawn cable: each port name towards the device
 * that owns it, the PoE and traffic label at the middle. They are placed from their rendered sizes
 * so they never cover each other, and follow the line wherever either end is dragged. Returns the
 * places and the references the measured path and the three labels take.
 */
function useCableLabels(id: string, data: LinkData | undefined, path: string, middleText: string) {
  const measure = useRef<SVGPathElement>(null);
  const srcRef = useRef<HTMLDivElement>(null);
  const dstRef = useRef<HTMLDivElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<CableLabels>({});
  const [retry, setRetry] = useState(0);
  const order = data?.order ?? 0;
  const earlier = useSyncExternalStore(cableLabelBoxes.subscribe, () => cableLabelBoxes.signature(order));
  useEffect(() => () => cableLabelBoxes.drop(id), [id]);
  useLayoutEffect(() => {
    const el = measure.current;
    if (!el) return;
    // Labels mount in a separate layer and can arrive a frame after the cable; measure again then.
    const missing = (data?.sourcePort && !srcRef.current) || (data?.targetPort && !dstRef.current) || (middleText && !midRef.current);
    if (missing) {
      const frame = requestAnimationFrame(() => setRetry((n) => n + 1));
      return () => cancelAnimationFrame(frame);
    }
    const sizes = { src: size(srcRef.current), dst: size(dstRef.current), mid: size(midRef.current) };
    const { total, at } = cablePoints(el);
    const next = placeCableLabels(total, at, sizes, cableLabelBoxes.moving ? [] : cableLabelBoxes.before(order));
    setPlaced((prev) => (near(prev.src, next.src) && near(prev.dst, next.dst) && near(prev.mid, next.mid) ? prev : next));
    cableLabelBoxes.set(id, order, [...boxOf(next.src, sizes.src), ...boxOf(next.dst, sizes.dst), ...boxOf(next.mid, sizes.mid)]);
    // Label sizes change only with their text, so the cable, the texts and earlier cables' labels are enough to watch.
  }, [path, data?.sourcePort, data?.vlanText, data?.targetPort, middleText, retry, earlier, order, id]);
  return { measure, srcRef, dstRef, midRef, placed };
}

/** The end of a link that carries the networks a router routes, and how many of them are on VLAN subinterfaces. */
function routedPort(data?: LinkData): { routedAt?: 'source' | 'target'; subinterfaces: number } {
  const routes = data?.routes ?? [];
  const subinterfaces = routes.filter((r) => r.vlan !== undefined).length;
  if (!routes.length) return { subinterfaces };
  return { routedAt: data?.routesAtTarget ? 'target' : 'source', subinterfaces };
}

/** The line of a cable. One VLAN colours the whole cable; a trunk alternates the colours of the VLANs it carries. Traffic moves a dash along it. */
function CableLine({ id, path, data }: { id: string; path: string; data?: LinkData }) {
  const colors = data?.vlanColors;
  const rate = data?.rate ?? 0;
  // Faster dash for busier links: about 2 s per cycle when idle-ish, 0.4 s near 1 Gbps.
  const level = Math.min(1, Math.log10(1 + rate) / 9);
  return (
    <>
      <BaseEdge id={id} path={path} style={colors?.length === 1 ? { stroke: colors[0], strokeWidth: 2 } : colors?.length ? { stroke: 'transparent' } : undefined} />
      {colors && colors.length > 1 &&
        colors.map((color, i, all) => (
          <path
            key={i}
            d={path}
            className="map-trunk"
            stroke={color}
            strokeDasharray={`${TRUNK_STRIPE} ${TRUNK_STRIPE * (all.length - 1)}`}
            strokeDashoffset={-TRUNK_STRIPE * i}
          />
        ))}
      {rate >= FLOW_MIN_BPS && <path d={path} className="map-flow" style={{ animationDuration: `${(1.6 - level * 1.2).toFixed(2)}s` }} />}
    </>
  );
}

/** What a port name on a cable is drawn from. */
interface PortProps {
  data: LinkData;
  /** True when this port carries the routed networks: it shows them while the pointer or the keyboard is on it. */
  routed: boolean;
  /** Routed networks on VLAN subinterfaces, counted beside the port that carries them. */
  subinterfaces: number;
  transform: string;
  innerRef: React.Ref<HTMLDivElement>;
  tipProps: ReturnType<typeof useTipAt<HTMLDivElement>>[1];
}

/** How many routed networks a port carries on VLAN subinterfaces, beside its name. */
function SubCount({ routed, subinterfaces }: Pick<PortProps, 'routed' | 'subinterfaces'>) {
  return routed && subinterfaces ? <span className="map-sub-count"> ({subinterfaces})</span> : null;
}

/** The port at the source end, with the VLANs on it. */
function SourcePort({ data, routed, subinterfaces, transform, innerRef, tipProps }: PortProps) {
  const blocked = data.redundant?.blockedEnd === 'source';
  return (
    <div
      ref={innerRef}
      className={`map-port src${blocked ? ' blocked' : ''}${routed ? ' has-tip' : ''}`}
      title={blocked ? 'Spanning tree blocks this port' : routed ? undefined : (data.sourcePortsAll ?? data.bundle?.sourcePorts?.join(', '))}
      style={{ transform }}
      {...(routed ? tipProps : {})}
    >
      {data.sourcePort}
      {bundlePorts(data.bundle?.sourcePorts)}
      {data.vlanText ? <span className="map-vlan-tag"> · {data.vlanText}</span> : null}
      <SubCount routed={routed} subinterfaces={subinterfaces} />
    </div>
  );
}

/** A plain port at the target end, with what spanning tree does on it. */
function PeerPort({ data, routed, subinterfaces, transform, innerRef, tipProps }: PortProps) {
  const blocked = data.redundant?.blockedEnd === 'target';
  return (
    <div
      ref={innerRef}
      className={`map-port dst${blocked ? ' blocked' : ''}${routed ? ' has-tip' : ''}`}
      title={blocked ? 'Spanning tree blocks this port' : data.bundle?.targetPorts?.join(', ')}
      style={{ transform }}
      {...(routed ? tipProps : {})}
    >
      {data.targetPort}
      {bundlePorts(data.bundle?.targetPorts)}
      <SubCount routed={routed} subinterfaces={subinterfaces} />
    </div>
  );
}

/** The port at the target end of any other cable: the uplink of the device below. */
function UplinkPort({ data, routed, subinterfaces, transform, innerRef, tipProps }: PortProps) {
  return (
    <div
      ref={innerRef}
      className={`map-port dst uplink${routed ? ' has-tip' : ''}`}
      title={routed ? undefined : `Uplink: the port this device uses to reach the network above it`}
      style={{ transform }}
      {...(routed ? tipProps : {})}
    >
      <span aria-hidden>↑</span> {data.targetPort}
      {bundlePorts(data.bundle?.targetPorts)}
      <SubCount routed={routed} subinterfaces={subinterfaces} />
    </div>
  );
}

/** The port at the target end: a plain port on a redundant cable or between two routers that each head a tree, else an uplink. */
function TargetPort(props: PortProps) {
  return props.data.redundant || props.data.peer ? <PeerPort {...props} /> : <UplinkPort {...props} />;
}

/** The label at the middle of a cable: PoE, traffic, or what makes the cable special. */
function MiddleLabel({ data, transform, innerRef }: { data?: LinkData; transform: string; innerRef: React.Ref<HTMLDivElement> }) {
  const middle = middleLabel(data);
  if (!middle.length) return null;
  const redundant = data?.redundant;
  const poe = data?.poe && !redundant;
  return (
    <div ref={innerRef} className={`map-link-label${poe ? ' poe' : ''}${redundant ? ' redundant' : ''}`} style={{ transform }}>
      {poe && <Zap className="icon" />}
      {middle.join(' · ')}
    </div>
  );
}

/** A link with port names at both ends, PoE colour and, while traffic flows, a moving dash. */
export function LinkEdge(props: LinkProps) {
  const { id, data } = props;
  const route = cableRoute(props);
  const labels = useCableLabels(id, data, route.path, middleLabel(data).join(' · '));
  const { src, dst, mid } = labels.placed;
  const { routedAt, subinterfaces } = routedPort(data);
  const [tipAt, tipProps] = useTipAt<HTMLDivElement>();
  return (
    <>
      <path ref={labels.measure} d={route.path} fill="none" stroke="none" aria-hidden />
      <CableLine id={id} path={route.path} data={data} />
      <EdgeLabelRenderer>
        <div className={data?.dim ? 'map-labels dim' : 'map-labels'}>
          {/* Each port name sits on the cable, on the side of the device that owns the port. */}
          {data?.sourcePort && (
            <SourcePort data={data} routed={routedAt === 'source'} subinterfaces={subinterfaces} transform={onLine(src, route.sx, route.sy)} innerRef={labels.srcRef} tipProps={tipProps} />
          )}
          {tipAt && data?.routes?.length
            ? createPortal(<RoutesTip at={tipAt} port={routedAt === 'target' ? data.targetPort : data.sourcePort} routes={data.routes} />, document.body)
            : null}
          {data?.targetPort && (
            <TargetPort data={data} routed={routedAt === 'target'} subinterfaces={subinterfaces} transform={onLine(dst, route.tx, route.ty)} innerRef={labels.dstRef} tipProps={tipProps} />
          )}
          <MiddleLabel data={data} transform={onLine(mid, route.labelX, route.labelY)} innerRef={labels.midRef} />
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

/** The networks of a band drawn over the channels they occupy, as tall as their signal. */
import { useRef, useState } from 'react';
import type { WifiBand, WifiConnection } from '@shared/types';
import { AXIS, span } from '@shared/wifi/channels';
import type { SeenNetwork } from '../wifi-model';
import { dbmTicks } from './ChartBox';
import { generationLabel } from './labels';

interface Curve {
  n: SeenNetwork;
  x0: number;
  x1: number;
  yT: number;
  mine: boolean;
  sibling: boolean;
  stale: boolean;
}

interface Tag {
  key: string;
  text: string;
  x: number;
  y: number;
  w: number;
  /** Top of the curve the label names, for a leader line when the label had to move up. */
  top: number;
}

/** What a curve tells while the pointer is on it: the network, its signal and channel, its security and standard. */
function curveTitle(n: SeenNetwork, notes: Record<string, string>, mine: boolean, stale: boolean): string {
  return `${n.ssid ?? 'Hidden network'}${mine ? ' (connected)' : ''}${n.bssid && notes[n.bssid] ? ` · ${notes[n.bssid]}` : ''}\n${n.rssi} dBm · channel ${n.channel?.number} · ${n.channel?.width ?? 20} MHz\n${n.security[0] ?? ''} · ${generationLabel(n.generation, n.channel?.band)}${stale ? '\nNot in the last scan' : ''}`;
}

/** True for a network with neither a name nor a note. */
const unnamed = (n: SeenNetwork, notes: Record<string, string>) => !n.ssid && !(n.bssid && notes[n.bssid]);

/** Approximate rendered width of label text at the graph's label size. */
function textWidth(text: string): number {
  return text.length * 6.1 + 4;
}

/**
 * Places one name per curve above its top, strongest (and selected/own) first. A label that would
 * cover an earlier one is moved up a line or two, and dropped when there is no room.
 */
function placeTags(curves: Curve[], label: (n: SeenNetwork) => string, priority: (c: Curve) => number, bounds: { l: number; r: number; t: number }): Tag[] {
  const placed: Tag[] = [];
  const order = [...curves].sort((a, b) => priority(b) - priority(a) || b.n.rssi - a.n.rssi);
  for (const c of order) {
    let text = label(c.n);
    if (text.length > 22) text = `${text.slice(0, 21)}…`;
    const w = textWidth(text);
    const x = Math.max(bounds.l + w / 2, Math.min(bounds.r - w / 2, (c.x0 + c.x1) / 2));
    for (const dy of [0, -13, -26, 13]) {
      const y = c.yT - 5 + dy;
      if (y < bounds.t) continue;
      const hit = placed.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 3 && Math.abs(p.y - y) < 12);
      if (!hit) {
        placed.push({ key: c.n.key, text, x, y, w, top: c.yT });
        break;
      }
    }
  }
  return placed;
}

export function ChannelGraph({
  networks,
  band,
  own,
  notes,
  freshSince,
  selected,
  onSelect,
  hiddenName,
  width = 760,
  height = 250,
}: {
  networks: SeenNetwork[];
  band: WifiBand;
  own?: WifiConnection;
  notes: Record<string, string>;
  /** Networks last seen before this time are drawn as no longer in range. */
  freshSince: number;
  selected?: string;
  onSelect: (key: string | undefined) => void;
  hiddenName: string;
  /** Drawing size in CSS pixels; the graph is laid out for it instead of being scaled. */
  width?: number;
  height?: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string>();
  const axis = AXIS[band];
  const W = width;
  const H = height;
  const m = { l: 40, r: 10, t: 14, b: 26 };
  const step = (W - m.l - m.r) / axis.length;
  const xOf = (ch: number) => {
    let i = axis.indexOf(ch);
    if (i < 0) i = Math.max(0, axis.findIndex((a) => a > ch)) - 0.5;
    return m.l + (i + 0.5) * step;
  };
  // Headroom above −20 dBm leaves space for the names of the strongest networks.
  const yOf = (dbm: number) => m.t + 30 + (1 - (Math.max(-100, Math.min(-20, dbm)) + 100) / 80) * (H - m.t - 30 - m.b);
  const pad = band === '2.4' ? 0 : step * 0.45;
  const yB = H - m.b;

  const curves: Curve[] = networks
    .filter((n) => n.channel?.band === band)
    .flatMap((n) => {
      const s = span(n);
      if (!s) return [];
      return [
        {
          n,
          x0: xOf(s[0]) - pad,
          x1: xOf(s[1]) + pad,
          yT: yOf(n.rssi),
          mine: !!own?.bssid && n.bssid === own.bssid,
          sibling: !!own?.ssid && n.ssid === own.ssid,
          stale: n.lastSeen < freshSince,
        },
      ];
    });
  // Weaker networks first, so stronger and highlighted curves are drawn on top.
  const drawOrder = [...curves].sort(
    (a, b) =>
      Number(a.n.key === selected) - Number(b.n.key === selected) ||
      Number(a.mine || a.sibling) - Number(b.mine || b.sibling) ||
      a.n.rssi - b.n.rssi,
  );
  const nameOf = (n: SeenNetwork) => (n.bssid && notes[n.bssid]) || n.ssid || (n.vendor ? `${n.vendor} (hidden)` : hiddenName);
  const tags = placeTags(
    curves.filter((c) => !c.stale || c.n.key === selected),
    nameOf,
    (c) => (c.n.key === selected ? 3 : c.mine ? 2 : 0),
    { l: m.l, r: W - m.r, t: m.t + 4 },
  );
  const labels = band === '6' ? axis.filter((_, i) => i % 6 === 0) : band === '5' ? axis.filter((_, i) => i % 2 === 0) : axis;

  /** Networks whose curve covers a point, top-most (strongest) first. */
  const under = (x: number, y: number) =>
    curves.filter((c) => x >= c.x0 && x <= c.x1 && y >= c.yT - 6 && y <= yB).sort((a, b) => b.n.rssi - a.n.rssi);

  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const tag = tags.find((t) => Math.abs(t.x - pt.x) <= t.w / 2 && pt.y <= t.y + 3 && pt.y >= t.y - 11);
    if (tag) return onSelect(tag.key);
    const hits = under(pt.x, pt.y);
    if (!hits.length) return onSelect(undefined);
    // Repeated clicks on the same spot step through the networks stacked there.
    const at = hits.findIndex((c) => c.n.key === selected);
    onSelect(hits[(at + 1) % hits.length]?.n.key);
  };

  return (
    <svg
      ref={svgRef}
      className={`chart channel-graph${selected && curves.some((c) => c.n.key === selected) ? ' has-selection' : ''}`}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Networks by channel, ${band} GHz`}
      onClick={onClick}
    >
      {dbmTicks(yOf(-90) - yOf(-30)).map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={yOf(v)} y2={yOf(v)} className="grid-line" />
          <text x={m.l - 6} y={yOf(v) + 3} className="axis-label" textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {labels.map((ch) => (
        <text key={ch} x={xOf(ch)} y={H - 8} className="axis-label" textAnchor="middle">
          {ch}
        </text>
      ))}
      {drawOrder.map(({ n, x0, x1, yT, mine, sibling, stale }) => {
        const sl = Math.min(10, (x1 - x0) / 4);
        const d = `M${x0},${yB} C${x0 + sl},${yB} ${x0 + sl},${yT} ${x0 + sl * 2},${yT} L${x1 - sl * 2},${yT} C${x1 - sl},${yT} ${x1 - sl},${yB} ${x1},${yB}`;
        return (
          <g
            key={n.key}
            className={`ch-net${mine || sibling ? ' mine' : ''}${stale ? ' stale' : ''}${n.key === selected ? ' selected' : ''}${n.key === hover ? ' hover' : ''}`}
          >
            <path d={d} />
            <title>
              {curveTitle(n, notes, mine, stale)}
            </title>
          </g>
        );
      })}
      {tags.map((t) => {
        const c = curves.find((x) => x.n.key === t.key);
        return (
          <g key={t.key} onMouseEnter={() => setHover(t.key)} onMouseLeave={() => setHover(undefined)}>
            {t.y < t.top - 8 && <line x1={t.x} x2={t.x} y1={t.y + 3} y2={t.top} className="ch-leader" />}
            <text
              x={t.x}
              y={t.y}
              textAnchor="middle"
              className={`ch-tag${c?.mine || c?.sibling ? ' mine' : ''}${t.key === selected ? ' selected' : ''}${c && unnamed(c.n, notes) ? ' anon' : ''}`}
            >
              {t.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

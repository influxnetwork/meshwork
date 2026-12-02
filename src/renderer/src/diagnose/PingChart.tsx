import { useState } from 'react';
import type { PingSample } from '@shared/diagnose';
import { CHART_SAMPLES, clock } from './live-ping';

/** Latency line for the last two minutes, with a red bar for every lost echo. Hovering shows each echo's time and value. */
export function PingChart({ samples }: { samples: PingSample[] }) {
  const W = 720;
  const H = 150;
  const [hover, setHover] = useState<number | undefined>();
  const shown = samples.slice(-CHART_SAMPLES);
  const top = Math.max(10, ...shown.map((s) => s.rttMs ?? 0)) * 1.15;
  const x = (i: number) => (i / (CHART_SAMPLES - 1)) * W;
  const y = (v: number) => H - (v / top) * H;
  const offset = CHART_SAMPLES - shown.length;
  const segments: string[] = [];
  let d = '';
  shown.forEach((s, i) => {
    // A lost echo has no time to draw: the line breaks there and a red bar marks it.
    if (s.rttMs === undefined) {
      if (d) segments.push(d);
      d = '';
      return;
    }
    d += `${d ? 'L' : 'M'}${x(i + offset).toFixed(1)},${y(s.rttMs).toFixed(1)} `;
  });
  if (d) segments.push(d);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const slot = Math.round(((e.clientX - r.left) / r.width) * (CHART_SAMPLES - 1));
    const i = slot - offset;
    setHover(i >= 0 && i < shown.length ? i : undefined);
  };
  const h = hover !== undefined ? shown[hover] : undefined;
  const hx = hover !== undefined ? (x(hover + offset) / W) * 100 : 0;
  const n = samples.length - shown.length + (hover ?? 0) + 1;

  return (
    <div className="lp-chart-wrap" onMouseMove={onMove} onMouseLeave={() => setHover(undefined)}>
      <svg className="lp-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Round-trip time over the last two minutes">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="lp-grid" />
        ))}
        {shown.map((s, i) => (s.rttMs === undefined ? <rect key={i} x={x(i + offset) - 2} y="0" width="4" height={H} className="lp-loss" /> : null))}
        {segments.map((p, i) => (
          <path key={i} d={p} className="lp-line" />
        ))}
        {h && <line x1={x(hover! + offset)} x2={x(hover! + offset)} y1="0" y2={H} className="lp-cursor" />}
      </svg>
      {/* Axis labels and the hover point sit outside the stretched SVG so text and dots keep their shape. */}
      {[0, 0.25, 0.5, 0.75].map((f) => (
        <span key={f} className="lp-axis" style={{ top: `${f * 100}%` }}>
          {Math.round(top * (1 - f))} ms
        </span>
      ))}
      {h && h.rttMs !== undefined && <i className="lp-dot" style={{ left: `${hx}%`, top: `${(y(h.rttMs) / H) * 100}%` }} />}
      {h && (
        <div className={`lp-tip${hx > 70 ? ' left' : ''}`} style={{ left: `${hx}%` }}>
          <b className={h.rttMs === undefined ? 'lost' : ''}>{h.rttMs === undefined ? 'Lost' : `${h.rttMs} ms`}</b>
          <span>
            Echo {n} · {clock(h.at)}
          </span>
        </div>
      )}
    </div>
  );
}

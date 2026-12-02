import { useId } from 'react';
import type { SignalSample } from '../wifi-model';
import { dbmTicks } from './ChartBox';

/** Signal history window. */
export const HISTORY_MS = 10 * 60_000;

export function SignalHistory({ points, label, width = 420, height = 230 }: { points: SignalSample[]; label: string; width?: number; height?: number }) {
  const W = width;
  const H = height;
  const m = { l: 40, r: 10, t: 14, b: 26 };
  const yOf = (dbm: number) => m.t + (1 - (Math.max(-100, Math.min(-30, dbm)) + 100) / 70) * (H - m.t - m.b);
  const now = points.at(-1)?.t ?? Date.now();
  const xOf = (t: number) => m.l + (1 - (now - t) / HISTORY_MS) * (W - m.l - m.r);
  // Scans can take longer than the interval, so samples are kept by age, not by count.
  const visible = points.filter((p) => now - p.t <= HISTORY_MS);
  const path = visible.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.t).toFixed(1)},${yOf(p.rssi).toFixed(1)}`).join(' ');
  const last = points.at(-1);
  const clipId = `sig-plot-${useId().replace(/:/g, '')}`;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <rect x={m.l} width={W - m.l - m.r} y={yOf(-30)} height={yOf(-67) - yOf(-30)} className="good-band" />
      {dbmTicks(yOf(-90) - yOf(-30)).map((v) => (
        <g key={v}>
          <line x1={m.l} x2={W - m.r} y1={yOf(v)} y2={yOf(v)} className="grid-line" />
          <text x={m.l - 6} y={yOf(v) + 3} className="axis-label" textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {[10, 5, 0].map((min) => (
        <text key={min} x={xOf(now - min * 60_000)} y={H - 8} className="axis-label" textAnchor={min === 10 ? 'start' : min ? 'middle' : 'end'}>
          {min ? `−${min} min` : 'now'}
        </text>
      ))}
      <clipPath id={clipId}>
        <rect x={m.l} y={0} width={W - m.l - m.r + 6} height={H - m.b} />
      </clipPath>
      {visible.length > 1 && <path d={path} className="sig-line" clipPath={`url(#${clipId})`} />}
      {last && (
        <circle cx={xOf(last.t)} cy={yOf(last.rssi)} r={4} className="sig-dot">
          <title>{`${last.rssi} dBm now`}</title>
        </circle>
      )}
    </svg>
  );
}

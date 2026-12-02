/** Small marks of the WiFi page: the bars of a signal, the security of a network and the ring of the connection. */
import { Lock, LockOpen, ShieldX } from 'lucide-react';
import { signalPercent, type WifiOptions } from '../wifi-model';
import { quality } from './labels';

export function SignalBars({ rssi, mine, text }: { rssi: number; mine?: boolean; text: string }) {
  const n = rssi >= -55 ? 4 : rssi >= -67 ? 3 : rssi >= -75 ? 2 : 1;
  return (
    <span className={`sigbar${mine ? ' mine' : ''}`}>
      <span className="bars" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= n ? 'on' : ''} style={{ height: 2 + i * 3 }} />
        ))}
      </span>
      <span className="mono">{text}</span>
    </span>
  );
}

export function SecurityChip({ security }: { security: string[] }) {
  const top = security[0];
  if (!top) return <span className="muted">—</span>;
  if (top === 'Open') {
    return (
      <span className="sec bad">
        <LockOpen className="icon" /> Open
      </span>
    );
  }
  if (top.includes('WEP')) {
    return (
      <span className="sec bad">
        <ShieldX className="icon" /> WEP · insecure
      </span>
    );
  }
  return (
    <span className="sec">
      <Lock className="icon" /> {top}
    </span>
  );
}

export function SignalRing({ rssi, options }: { rssi: number; options: WifiOptions }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const known = rssi < 0;
  const frac = known ? Math.max(0, Math.min(1, (rssi + 100) / 70)) : 0;
  const tone = known ? quality(rssi).tone : 'fair';
  return (
    <svg className={`conn-ring ${tone}`} viewBox="0 0 92 92" role="img" aria-label={`Signal ${rssi} dBm`}>
      <circle cx="46" cy="46" r={r} className="ring-track" />
      <circle cx="46" cy="46" r={r} className="ring-value" strokeDasharray={`${(frac * c).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 46 46)" />
      <text x="46" y="49" textAnchor="middle" className="ring-num">
        {known ? (options.unit === 'percent' ? signalPercent(rssi, options) : rssi) : '—'}
      </text>
      <text x="46" y="63" textAnchor="middle" className="ring-unit">
        {options.unit === 'percent' ? '%' : 'dBm'}
      </text>
    </svg>
  );
}

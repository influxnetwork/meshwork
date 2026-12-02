import { X } from 'lucide-react';
import type { PingResult } from '@shared/types';

/** Four-packet ping series: one row per echo request, then loss and round-trip statistics. */
export function PingPanel({ ip, result, onClose }: { ip: string; result?: PingResult; onClose: () => void }) {
  const slowest = Math.max(1, ...(result?.replies.map((r) => r.timeMs ?? 0) ?? []));
  return (
    <section className="ping-panel" aria-label={`Ping results for ${ip}`} aria-busy={!result}>
      <div className="ping-head">
        <span>Ping {ip}</span>
        {result && (
          <span className={`ping-loss ${result.lossPct === 0 ? 'ok' : result.lossPct === 100 ? 'bad' : 'warn'}`}>
            {result.lossPct}% loss
          </span>
        )}
        <button className="icon-btn" aria-label="Close ping results" onClick={onClose}>
          <X className="icon" />
        </button>
      </div>
      <ol className="ping-rows">
        {(result?.replies ?? [1, 2, 3, 4].map((seq) => ({ seq, timeMs: undefined }))).map((r) => (
          <li key={r.seq} className={!result ? 'pending' : r.timeMs === undefined ? 'lost' : 'ok'}>
            <span className="seq">#{r.seq}</span>
            <span className="bar">
              {result && r.timeMs !== undefined && <span style={{ width: `${Math.max(4, (r.timeMs / slowest) * 100)}%` }} />}
            </span>
            <span className="val mono">
              {!result ? '…' : r.timeMs === undefined ? 'timeout' : `${Math.round(r.timeMs * 10) / 10} ms`}
            </span>
          </li>
        ))}
      </ol>
      {result && (
        <div className="ping-stats">
          <span>
            {result.sent} sent · {result.received} received
          </span>
          {result.received > 0 && (
            <span className="mono">
              min {result.minMs} / avg {result.avgMs} / max {result.maxMs} ms
            </span>
          )}
        </div>
      )}
    </section>
  );
}

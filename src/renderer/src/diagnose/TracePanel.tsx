/** Traceroute: the route to a host hop by hop, and where it stops answering. */
import { useMemo, useState } from 'react';
import { Play, Search, Square } from 'lucide-react';
import { hopStats, isTraceTarget, type TraceHop } from '@shared/diagnose';
import type { Asset } from '@shared/types';
import { useStore } from '../store';
import { displayName } from '../ui';
import { startTrace, useDiagnose, useSuggestions, type TraceState } from './state';
import { StatusDot } from './parts';

/** The box for the host to trace, the button that starts or stops the trace, and the hosts offered as shortcuts. */
function TraceBar() {
  const trace = useDiagnose((s) => s.trace);
  const setTrace = useDiagnose((s) => s.setTrace);
  const [draft, setDraft] = useState(trace.target);
  const valid = isTraceTarget(draft.trim());
  const suggestions = useSuggestions();

  const submit = () => {
    if (trace.running || !valid) return;
    setTrace({ target: draft.trim() });
    startTrace(draft);
  };

  return (
    <div className="dg-trace-bar">
      <form
        className="dg-trace-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="input" style={{ width: 300 }}>
          <Search className="icon" />
          <input aria-label="Host or IP address to trace" placeholder="Host name or IP address" value={draft} spellCheck={false} onChange={(e) => setDraft(e.target.value)} />
        </label>
        {trace.running ? (
          <button type="button" className="btn" onClick={() => trace.id && void window.api.diagnose.cancelTrace(trace.id)}>
            <Square className="icon" /> Stop
          </button>
        ) : (
          <button type="submit" className="btn primary" disabled={!valid}>
            <Play className="icon" /> Trace
          </button>
        )}
      </form>
      <div className="dg-suggest">
        {suggestions.map((s) => (
          <button key={s.value} className="chip" disabled={trace.running} onClick={() => setDraft(s.value)} title={s.value}>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One hop: its address, the device of the inventory it is when known, and how its probes were answered. */
function HopRow({ h, known, slowest, trace }: { h: TraceHop; known?: Asset; slowest: number; trace: TraceState }) {
  const { lossPct, avgMs } = hopStats(h);
  const isDest = !!h.ip && h.ip === trace.destination;
  return (
    <tr className={h.ip ? '' : 'silent'}>
      <td className="num mono">{h.n}</td>
      <td className="mono">
        {h.ip ?? '* * *'}
        {h.others.length > 0 && <span className="muted"> +{h.others.length}</span>}
      </td>
      <td>
        {known ? displayName(known) : h.ip ? (isDest ? trace.target : '') : <span className="muted">No reply. Normal for routers that ignore traceroute.</span>}
        {h.flags.length > 0 && <span className="dg-flag"> Unreachable ({h.flags.join(' ')})</span>}
      </td>
      <td>
        <span className="dg-probes" aria-label={`${100 - lossPct}% of probes answered`}>
          {h.times.map((t, i) => (
            <i key={i} className={t === null ? 'lost' : ''} />
          ))}
        </span>
      </td>
      <td className="num mono">{avgMs !== undefined ? `${avgMs} ms` : '—'}</td>
      <td className="dg-barcol">
        {avgMs !== undefined && <span className="dg-bar" style={{ width: `${Math.max(2, (avgMs / slowest) * 100)}%` }} />}
      </td>
    </tr>
  );
}

/** The hops found so far, and a row that waits for the next one while the trace runs. */
function HopsTable({ trace, byIp }: { trace: TraceState; byIp: Map<string, Asset> }) {
  const slowest = Math.max(1, ...trace.hops.flatMap((h) => h.times.filter((t): t is number => t !== null)));
  return (
    <table className="data-table dg-hops">
      <thead>
        <tr>
          <th className="num">Hop</th>
          <th>Address</th>
          <th>Name</th>
          <th>Replies</th>
          <th className="num">Average</th>
          <th className="dg-barcol">Latency</th>
        </tr>
      </thead>
      <tbody>
        {trace.hops.map((h) => (
          <HopRow key={h.n} h={h} known={h.ip ? byIp.get(h.ip) : undefined} slowest={slowest} trace={trace} />
        ))}
        {trace.running && (
          <tr className="dg-pending">
            <td className="num mono">{(trace.hops.at(-1)?.n ?? 0) + 1}</td>
            <td colSpan={5} className="muted">
              Waiting for replies…
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** How a finished trace ended, in words. */
function traceOutcome(trace: TraceState, done: NonNullable<TraceState['done']>): string {
  if (done.reached) return `Reached ${trace.target}${trace.destination && trace.destination !== trace.target ? ` (${trace.destination})` : ''} in ${trace.hops.at(-1)?.n ?? 0} hops.`;
  if (done.stoppedEarly)
    return `Stopped after ${trace.hops.filter((h) => !h.ip).length >= 5 ? 'five' : 'several'} hops in a row with no reply. The path likely breaks after hop ${[...trace.hops].reverse().find((h) => h.ip)?.n ?? 0}, or the destination blocks traceroute.`;
  return `Did not reach ${trace.target}. The last hop that answered is ${[...trace.hops].reverse().find((h) => h.ip)?.ip ?? 'none'}.`;
}

export function TracePanel() {
  const trace = useDiagnose((s) => s.trace);
  const assets = useStore((s) => s.assets);
  const byIp = useMemo(() => new Map(Object.values(assets).map((a) => [a.ip, a])), [assets]);

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        Traceroute
        <span className="sub">The route to a host, hop by hop, and where it stops answering.</span>
      </div>
      <TraceBar />
      {trace.error && <p className="dg-error">{trace.error}</p>}
      {trace.hops.length > 0 || trace.running ? (
        <HopsTable trace={trace} byIp={byIp} />
      ) : (
        !trace.error && <p className="dg-hint muted">Trace the gateway, a public address or any host the customer cannot reach. Names come from the inventory when a hop is a known device.</p>
      )}
      {trace.done && (
        <div className={`dg-verdict ${trace.done.reached ? 'ok' : 'warn'}`} role="status">
          <StatusDot status={trace.done.reached ? 'ok' : 'warn'} />
          <span>{traceOutcome(trace, trace.done)}</span>
        </div>
      )}
    </section>
  );
}

/** The live ping tool: the host to ping, the echoes as numbers and as a chart, and the drops. */
import { useMemo, useState } from 'react';
import { Play, Search, Square } from 'lucide-react';
import { isTraceTarget, pingStats, type PingSample } from '@shared/diagnose';
import { clock, fmtMs, startPing, stopPing, useLivePing } from './live-ping';
import { PingChart } from './PingChart';
import type { Suggestion } from './parts';

/** What the echoes of a run add up to: the last one, the counts and times, the chart and the drops. */
function PingBody({ samples, running, target }: { samples: PingSample[]; running: boolean; target: string }) {
  const stats = useMemo(() => pingStats(samples), [samples]);
  const last = samples.at(-1);
  return (
    <div className="lp-body">
      <div className="lp-stats">
        <div className={`lp-now ${last?.rttMs === undefined ? 'lost' : ''}`}>
          <b>{last?.rttMs === undefined ? 'Lost' : `${last.rttMs} ms`}</b>
          <span>{running ? `Pinging ${target}` : `Stopped · ${target}`}</span>
        </div>
        <div><b>{stats.sent}</b><span>sent</span></div>
        <div className={stats.lossPct > 0 ? 'warn' : ''}><b>{stats.lossPct}%</b><span>loss</span></div>
        <div><b>{fmtMs(stats.minMs)}</b><span>min</span></div>
        <div><b>{fmtMs(stats.avgMs)}</b><span>average</span></div>
        <div><b>{fmtMs(stats.maxMs)}</b><span>max</span></div>
        <div><b>{fmtMs(stats.jitterMs)}</b><span>jitter</span></div>
      </div>
      <PingChart samples={samples} />
      <div className="lp-outages">
        {stats.outages.length === 0 ? (
          <span className="muted">No echoes lost{samples.length > 1 ? ` since ${clock(samples[0]!.at)}` : ''}.</span>
        ) : (
          <>
            <b>{stats.outages.length === 1 ? '1 drop' : `${stats.outages.length} drops`}</b>
            {stats.outages
              .slice(-6)
              .reverse()
              .map((o) => (
                <span key={o.at} className="lp-drop">
                  {clock(o.at)} · {o.lost === 1 ? '1 echo' : `${o.lost} echoes`} lost
                </span>
              ))}
          </>
        )}
      </div>
    </div>
  );
}

export function LivePing({ suggestions }: { suggestions: Suggestion[] }) {
  const { target, running, samples, error } = useLivePing();
  const [draft, setDraft] = useState(target || suggestions[0]?.value || '');
  const valid = isTraceTarget(draft.trim());

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        Live ping
        <span className="sub">One echo per second while you work: swap a cable, restart a switch or walk the building.</span>
      </div>
      <div className="dg-trace-bar">
        <form
          className="dg-trace-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!running && valid) startPing(draft);
          }}
        >
          <label className="input" style={{ width: 300 }}>
            <Search className="icon" />
            <input aria-label="Host or IP address to ping" placeholder="Host name or IP address" value={draft} spellCheck={false} disabled={running} onChange={(e) => setDraft(e.target.value)} />
          </label>
          {/* Keys keep Stop and Start as separate elements: reusing one would turn Stop into a submit button mid-click and restart the run. */}
          {running ? (
            <button
              key="stop"
              type="button"
              className="btn"
              onClick={(e) => {
                e.preventDefault();
                stopPing();
              }}
            >
              <Square className="icon" /> Stop
            </button>
          ) : (
            <button key="start" type="submit" className="btn primary" disabled={!valid}>
              <Play className="icon" /> Start
            </button>
          )}
        </form>
        <div className="dg-suggest">
          {suggestions.map((s) => (
            <button key={s.value} className="chip" disabled={running} onClick={() => setDraft(s.value)} title={s.value}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="dg-error">{error}</p>}
      {samples.length > 0 ? (
        <PingBody samples={samples} running={running} target={target} />
      ) : (
        !error && <p className="dg-hint muted">Pick the gateway, a switch or the device that drops. The chart keeps the last two minutes; statistics cover the whole run, up to an hour.</p>
      )}
    </section>
  );
}

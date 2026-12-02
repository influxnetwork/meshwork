/** The path MTU: the largest packet that reaches a host without being split. */
import { useState } from 'react';
import { Play, Search } from 'lucide-react';
import { isTraceTarget, type MtuResult } from '@shared/diagnose';
import { cleanError } from '../store';
import type { Suggestion } from './parts';

export function MtuTool({ suggestions }: { suggestions: Suggestion[] }) {
  const [target, setTarget] = useState('1.1.1.1');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MtuResult>();
  const [error, setError] = useState<string>();
  const valid = isTraceTarget(target.trim());

  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setResult(await window.api.diagnose.mtu(target.trim()));
    } catch (err) {
      setResult(undefined);
      setError(cleanError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        Path MTU
        <span className="sub">The largest packet that reaches a destination without being split.</span>
      </div>
      <form
        className="dg-trace-bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) void run();
        }}
      >
        <label className="input" style={{ width: 300 }}>
          <Search className="icon" />
          <input aria-label="Host or IP address" placeholder="Host name or IP address" value={target} spellCheck={false} onChange={(e) => setTarget(e.target.value)} />
        </label>
        <button type="submit" className="btn primary" disabled={!valid || busy}>
          <Play className="icon" /> {busy ? 'Measuring…' : 'Measure'}
        </button>
        <div className="dg-suggest">
          {suggestions.map((s) => (
            <button type="button" key={s.value} className="chip" onClick={() => setTarget(s.value)} title={s.value}>
              {s.label}
            </button>
          ))}
        </div>
      </form>
      {error && <p className="dg-error">{error}</p>}
      {result ? (
        <div className="mtu-result">
          <div className={`mtu-value ${result.status}`}>
            <b>{result.mtu ? `${result.mtu} bytes` : '—'}</b>
            <span>
              to {result.target} · {result.probes} probes
            </span>
          </div>
          <div className={`dg-verdict ${result.status}`} role="status">
            <span className={`dg-dot ${result.status}`} />
            <span>{result.explanation}</span>
          </div>
        </div>
      ) : (
        !error && (
          <p className="dg-hint muted">
            Normal is 1500 bytes. A smaller value explains pages or transfers that hang, or a VPN that connects but freezes. Takes a few seconds.
          </p>
        )
      )}
    </section>
  );
}

/** The port test: which of a list of ports a host accepts connections on. */
import { useMemo, useState } from 'react';
import { Play, Search } from 'lucide-react';
import { isTraceTarget, type PortCheck } from '@shared/diagnose';
import { cleanError, useStore } from '../store';
import { displayName } from '../ui';
import type { Suggestion } from './parts';

/** Common port sets offered as shortcuts. */
const PORT_SETS = [
  { label: 'Web', ports: '80, 443, 8080, 8443' },
  { label: 'Remote access', ports: '22, 23, 3389, 5900' },
  { label: 'Files & printing', ports: '21, 139, 445, 515, 631, 9100' },
  { label: 'Cameras & voice', ports: '554, 8000, 5060, 5061' },
];

const STATE_TEXT = { open: 'Open', closed: 'Closed', silent: 'Filtered', unreachable: 'Unreachable' } as const;

/** What a test found: the host, how many ports are open, and a row per port (only the open ones when many were tested). */
function PortResult({ result }: { result: PortCheck }) {
  const assets = useStore((s) => s.assets);
  const known = useMemo(() => Object.values(assets).find((a) => a.ip === result.ip), [assets, result]);
  const open = result.results.filter((r) => r.state === 'open');
  const rows = result.results.length <= 40 ? result.results : open;
  return (
    <>
      <p className="pt-summary">
        <b>{known ? displayName(known) : result.host}</b>
        {result.ip !== result.host && <span className="mono muted"> {result.ip}</span>} · {open.length} of {result.results.length} ports open
        <span className="muted"> · {(result.ms / 1000).toFixed(1)} s</span>
      </p>
      {rows.length > 0 && (
        <table className="data-table">
          <thead>
            <tr>
              <th className="num">Port</th>
              <th>Service</th>
              <th>State</th>
              <th className="num">Connect time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.port}>
                <td className="num mono">{r.port}</td>
                <td>{r.service || <span className="muted">—</span>}</td>
                <td>
                  <span className={`pt-state ${r.state}`}>{STATE_TEXT[r.state]}</span>
                </td>
                <td className="num mono">{r.ms !== undefined ? `${r.ms} ms` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="dg-hint muted">
        Open: a service accepted the connection. Closed: the device answered that nothing listens there. Filtered: no answer, usually a firewall.
      </p>
    </>
  );
}

export function PortTest({ suggestions }: { suggestions: Suggestion[] }) {
  const [host, setHost] = useState(suggestions[0]?.value ?? '');
  const [ports, setPorts] = useState('22, 80, 443, 3389');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PortCheck>();
  const [error, setError] = useState<string>();
  const valid = isTraceTarget(host.trim()) && /^[\d,\s-]+$/.test(ports.trim()) && /\d/.test(ports);

  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setResult(await window.api.diagnose.ports(host.trim(), ports));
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
        Port test
        <span className="sub">Which services a device accepts connections on.</span>
      </div>
      <form
        className="dg-trace-bar"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) void run();
        }}
      >
        <label className="input" style={{ width: 240 }}>
          <Search className="icon" />
          <input aria-label="Host or IP address" placeholder="Host name or IP address" value={host} spellCheck={false} onChange={(e) => setHost(e.target.value)} />
        </label>
        <label className="input" style={{ width: 260 }}>
          <input aria-label="Ports" placeholder="22, 80, 443 or 5060-5070" value={ports} spellCheck={false} onChange={(e) => setPorts(e.target.value)} />
        </label>
        <button type="submit" className="btn primary" disabled={!valid || busy}>
          <Play className="icon" /> {busy ? 'Testing…' : 'Test'}
        </button>
        <div className="dg-suggest">
          {suggestions.map((s) => (
            <button type="button" key={s.value} className="chip" onClick={() => setHost(s.value)} title={s.value}>
              {s.label}
            </button>
          ))}
          <span className="dg-sep" aria-hidden />
          {PORT_SETS.map((s) => (
            <button type="button" key={s.label} className="chip" onClick={() => setPorts(s.ports)} title={s.ports}>
              {s.label}
            </button>
          ))}
        </div>
      </form>
      {error && <p className="dg-error">{error}</p>}
      {result ? (
        <PortResult result={result} />
      ) : (
        !error && <p className="dg-hint muted">Up to 1,024 ports per test. Use the shortcuts for common sets, or type a list and ranges.</p>
      )}
    </section>
  );
}

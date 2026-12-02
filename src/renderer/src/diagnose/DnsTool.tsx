/** The DNS lookup: the same question asked to the network's DNS servers and to a public one, side by side. */
import { useState } from 'react';
import { Play, Search } from 'lucide-react';
import { isTraceTarget, type DnsLookup, type DnsRecordType } from '@shared/diagnose';
import { cleanError } from '../store';

const DNS_VERDICT: Record<DnsLookup['agreement'], { status: 'ok' | 'warn' | 'fail'; title: string; text: string }> = {
  same: { status: 'ok', title: 'Consistent.', text: 'Every server that answered returned the same records.' },
  varies: {
    status: 'ok',
    title: 'Consistent.',
    text: 'The servers return different public addresses for this name, which is normal for large sites that spread their traffic.',
  },
  internal: {
    status: 'warn',
    title: 'Resolves differently inside the network.',
    text: "The network's DNS returns private addresses the public server does not. Expected for an internal system; otherwise an old internal entry is sending devices to the wrong place.",
  },
  missing: {
    status: 'warn',
    title: 'Some servers do not know this name.',
    text: 'One server finds the name and another reports it does not exist: a record only on one side, or a change that has not reached every server yet.',
  },
  none: { status: 'fail', title: 'No server returned a record.', text: 'Check the spelling, or whether this record type exists for the name.' },
};

function DnsVerdict({ agreement }: { agreement: DnsLookup['agreement'] }) {
  const v = DNS_VERDICT[agreement];
  return (
    <div className={`dg-verdict ${v.status}`} role="status">
      <span className={`dg-dot ${v.status}`} />
      <span>
        <b>{v.title}</b> {v.text}
      </span>
    </div>
  );
}

const RECORD_TYPES: DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'MX', 'TXT'];

export function DnsTool() {
  const [name, setName] = useState('');
  const [type, setType] = useState<DnsRecordType>('A');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DnsLookup>();
  const [error, setError] = useState<string>();
  const valid = isTraceTarget(name.trim().replace(/\.$/, ''));
  const reverse = /^\d+\.\d+\.\d+\.\d+$/.test(name.trim());

  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setResult(await window.api.diagnose.dnsLookup(name.trim(), type));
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
        DNS lookup
        <span className="sub">Asks the network&apos;s DNS servers and a public one, side by side.</span>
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
          <input aria-label="Name or IP address to look up" placeholder="erp.example.com, or an IP for its name" value={name} spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        <span className="seg" role="group" aria-label="Record type">
          {RECORD_TYPES.map((t) => (
            <button type="button" key={t} aria-pressed={!reverse && type === t} disabled={reverse} onClick={() => setType(t)}>
              {t}
            </button>
          ))}
        </span>
        <button type="submit" className="btn primary" disabled={!valid || busy}>
          <Play className="icon" /> {busy ? 'Looking up…' : 'Look up'}
        </button>
      </form>
      {error && <p className="dg-error">{error}</p>}
      {result ? (
        <>
          <table className="data-table">
            <thead>
              <tr>
                <th>Server</th>
                <th>Records ({result.type})</th>
                <th className="num">Time</th>
              </tr>
            </thead>
            <tbody>
              {result.answers.map((a) => (
                <tr key={a.server}>
                  <td>
                    <span className="mono">{a.server}</span>
                    <span className="muted"> · {a.source === 'Network' ? 'this network' : 'public'}</span>
                  </td>
                  <td className="mono dns-records">{a.error ? <span className="muted">{a.error}</span> : a.records.map((r) => <div key={r}>{r}</div>)}</td>
                  <td className="num mono">{a.ms !== undefined ? `${a.ms} ms` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <DnsVerdict agreement={result.agreement} />
        </>
      ) : (
        !error && <p className="dg-hint muted">Type an IP address to find its name instead. A name that resolves differently inside the network than outside is the usual cause of &quot;works here, not there&quot;.</p>
      )}
    </section>
  );
}

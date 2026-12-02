/** The connection check: each link from this computer to the internet as a step of a chain, and the answer it adds up to. */
import { useState } from 'react';
import { AppWindow, Play, Plus, RotateCw } from 'lucide-react';
import { parseServiceTarget, verdict, type CheckStep, type Verdict } from '@shared/diagnose';
import { Copyable } from '../ui';
import { SERVICE_KEY, STEPS, idle, runCheck, useDiagnose, type StepState } from './state';
import { StatusDot } from './parts';

/** The public address line under the check: addresses with copy buttons, the provider and the reverse name. */
function PublicAddressLine() {
  const p = useDiagnose((s) => s.publicAddress);
  const checking = useDiagnose((s) => s.checking);
  if (p === undefined) return checking ? <p className="dg-public muted">Public address: asking…</p> : null;
  if (p === null || (!p.ipv4 && !p.ipv6))
    return <p className="dg-public muted">Public address: no answer from the public service, or the internet could not be reached.</p>;
  return (
    <p className="dg-public">
      <span className="muted">Public address</span>
      {p.ipv4 && <Copyable value={p.ipv4} label="public IPv4 address" mono />}
      {p.ipv6 && (
        <span>
          <span className="muted">IPv6 </span>
          <Copyable value={p.ipv6} label="public IPv6 address" mono />
        </span>
      )}
      {p.provider && (
        <span>
          <span className="muted">Provider </span>
          {p.provider}
          {p.asn ? <span className="muted"> · AS{p.asn}</span> : null}
        </span>
      )}
      {p.name && (
        <span>
          <span className="muted">Name </span>
          <span className="mono">{p.name}</span>
        </span>
      )}
    </p>
  );
}

type StepDef = (typeof STEPS)[number];

/** How the line from a step to the next one is drawn: lit once the step works, half lit while the next has not started. */
function linkClass(st: StepState, next: StepState): string {
  if (st.status !== 'ok' && st.status !== 'warn') return '';
  return next.status === 'idle' ? 'half' : 'on';
}

/** What a step shows as tested: the target it reports, or what stands in for it before it has one. */
function targetText(def: StepDef, st: StepState, service: string): string {
  const target = 'summary' in st ? st.target : undefined;
  if (st.status === 'running') return target ?? 'Testing…';
  return target ?? (def.id === 'service' ? service : '—');
}

/** One step of the chain. `next` is the state of the step after it, when there is one. */
function ChainStep({ def, st, next, culprit, service }: { def: StepDef; st: StepState; next?: StepState; culprit: boolean; service: string }) {
  const result = 'summary' in st ? st : undefined;
  return (
    <li className={`dg-step ${st.status}${culprit ? ' culprit' : ''}`}>
      {next && <span className={`dg-link ${linkClass(st, next)}`} aria-hidden />}
      <span className="dg-node">
        <def.icon className="icon" />
        <StatusDot status={st.status} />
      </span>
      <b>{def.name}</b>
      <span className="mono dg-target">{targetText(def, st, service)}</span>
      <span className="dg-summary">{result?.summary ?? ''}</span>
      {result && result.details.length > 0 && (
        <ul className="dg-details">
          {result.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The service the technician asked to check besides the chain: shown, added, changed or removed. */
function ServiceLine() {
  const checking = useDiagnose((s) => s.checking);
  const service = useDiagnose((s) => s.service);
  const set = useDiagnose((s) => s.set);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(service);
  const saveService = (text: string) => {
    const clean = text.trim();
    localStorage.setItem(SERVICE_KEY, clean);
    set({ service: clean, steps: { ...useDiagnose.getState().steps, service: idle('service') } });
    setEditing(false);
  };
  const draftValid = !draft.trim() || !!parseServiceTarget(draft);
  return (
    <div className="dg-service">
      {editing ? (
        <form
          className="dg-service-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (draftValid) saveService(draft);
          }}
        >
          <label className={`input${draftValid ? '' : ' invalid'}`} style={{ width: 340 }}>
            <AppWindow className="icon" />
            <input
              autoFocus
              aria-label="Service to check"
              placeholder="erp.example.com, 10.0.5.20:3389 or https://portal.example.com"
              value={draft}
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button type="submit" className="btn sm primary" disabled={!draftValid}>
            Save
          </button>
          <button type="button" className="btn sm ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
          {!draftValid && <span className="dg-error-inline">Use a host name, an IP address, host:port or a web address.</span>}
        </form>
      ) : service ? (
        <span className="muted">
          Also checking <span className="mono">{service}</span> ·{' '}
          <button className="link" disabled={checking} onClick={() => (setDraft(service), setEditing(true))}>
            Change
          </button>{' '}
          ·{' '}
          <button className="link" disabled={checking} onClick={() => saveService('')}>
            Remove
          </button>
        </span>
      ) : (
        <button className="link" disabled={checking} onClick={() => (setDraft(''), setEditing(true))}>
          <Plus className="icon" /> Add a service the customer relies on, such as their business system, VPN or portal
        </button>
      )}
    </div>
  );
}

/** The answer of a finished check, or where to run it from while there is none. */
function CheckAnswer({ answer, checking }: { answer?: Verdict; checking: boolean }) {
  if (!answer) return checking ? null : <p className="dg-hint muted">Run the check from the spot where the problem is reported, on the same cable or WiFi network as the affected devices.</p>;
  return (
    <div className={`dg-verdict ${answer.status}`} role="status">
      <StatusDot status={answer.status} />
      <span>
        <b>{answer.status === 'ok' ? 'All clear.' : answer.status === 'warn' ? 'Works, with warnings.' : 'Found the break.'}</b> {answer.text}
      </span>
    </div>
  );
}

/** The button that runs the check, and when it last ran. */
function RunCheck({ checking, checkedAt }: { checking: boolean; checkedAt?: number }) {
  return (
    <div className="right">
      {checkedAt && !checking && <span className="muted dg-when">Checked {new Date(checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
      <button className="btn primary" disabled={checking} onClick={() => void runCheck()}>
        {checkedAt ? <RotateCw className="icon" /> : <Play className="icon" />} {checking ? 'Checking…' : checkedAt ? 'Run again' : 'Run check'}
      </button>
    </div>
  );
}

export function CheckPanel() {
  const steps = useDiagnose((s) => s.steps);
  const checking = useDiagnose((s) => s.checking);
  const checkedAt = useDiagnose((s) => s.checkedAt);
  const service = useDiagnose((s) => s.service);
  // The service step shows once one is set, or when the last run checked one.
  const shown = STEPS.filter((s) => s.id !== 'service' || parseServiceTarget(service) || steps.service.status !== 'idle');
  const done = shown.map((s) => steps[s.id]).filter((s): s is CheckStep => 'summary' in s);
  const answer = !checking && checkedAt && done.length === shown.length ? verdict(done) : undefined;
  const failedAt = answer?.status === 'fail' ? answer.culprit : undefined;

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        Network or provider?
        <span className="sub">Tests each link from this computer to the internet, in order.</span>
        <RunCheck checking={checking} checkedAt={checkedAt} />
      </div>
      <ol className="dg-chain" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
        {shown.map((def, i) => {
          const after = shown[i + 1];
          return <ChainStep key={def.id} def={def} st={steps[def.id]} next={after ? steps[after.id] : undefined} culprit={failedAt === def.id} service={service} />;
        })}
      </ol>
      <PublicAddressLine />
      <ServiceLine />
      <CheckAnswer answer={answer} checking={checking} />
    </section>
  );
}

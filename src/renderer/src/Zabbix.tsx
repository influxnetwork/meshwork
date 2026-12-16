import { useEffect, useState } from 'react';
import { AlertTriangle, ChartNoAxesCombined, CircleAlert, RefreshCw, Server, Settings2 } from 'lucide-react';
import type { ZabbixConfigStatus } from '@shared/zabbix';
import { cleanError, useStore } from './store';
import { EmptyState, relativeTime } from './ui';

function Severity({ value }: { value: number }) {
  const label = ['Not classified', 'Information', 'Warning', 'Average', 'High', 'Disaster'][value] ?? 'Unknown';
  return <span className={`sev ${value >= 4 ? 'high' : value >= 3 ? 'medium' : 'low'}`}>{label}</span>;
}

function HostAvailability({ value, enabled }: { value: string; enabled: boolean }) {
  const state = !enabled ? 'Disabled' : value === 'available' ? 'Available' : value === 'unavailable' ? 'Unavailable' : 'Unknown';
  return <span className={`status ${state === 'Available' ? 'good' : state === 'Unavailable' ? 'critical' : 'warning'}`}>{state}</span>;
}

export function Zabbix({ onOpenSettings }: { onOpenSettings: () => void }) {
  const snapshot = useStore((state) => state.zabbixSnapshot);
  const refresh = useStore((state) => state.refreshZabbix);
  const toast = useStore((state) => state.toast);
  const [config, setConfig] = useState<ZabbixConfigStatus>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    window.api.zabbix.status().then(
      (status) => active && setConfig(status),
      (error: unknown) => active && toast('error', cleanError(error)),
    );
    return () => { active = false; };
  }, [toast]);

  const load = async () => {
    setBusy(true);
    try {
      await refresh();
    } catch (error) {
      toast('error', cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page zabbix-page">
      <header className="page-h">
        <div>
          <h1>Zabbix monitoring</h1>
          <p>Hosts, trigger states and current problems from your Zabbix server.</p>
        </div>
        <div className="right">
          <button className="btn" onClick={onOpenSettings}><Settings2 className="icon" /> Settings</button>
          <button className="btn primary" disabled={!config?.configured || !!config.locked || busy} onClick={() => void load()}>
            <RefreshCw className={`icon${busy ? ' spin' : ''}`} /> {busy ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {!config ? <div className="panel zabbix-empty">Loading Zabbix settings…</div> : !config.configured ? (
        <EmptyState icon={ChartNoAxesCombined} title="Connect a Zabbix server" action={<button className="btn primary" onClick={onOpenSettings}>Configure connection</button>}>
          Add an HTTPS API endpoint and a token in Settings. The token is protected by the operating system key store.
        </EmptyState>
      ) : config.locked ? (
        <EmptyState icon={AlertTriangle} title="Saved token is unavailable" action={<button className="btn primary" onClick={onOpenSettings}>Replace token</button>}>
          The system key store cannot decrypt the saved token on this computer. Re-enter it in Settings to restore the connection.
        </EmptyState>
      ) : !snapshot ? (
        <EmptyState icon={Server} title="No Zabbix data loaded yet" action={<button className="btn primary" disabled={busy} onClick={() => void load()}><RefreshCw className="icon" /> Load data</button>}>
          Netroom only contacts Zabbix when you request a refresh. Your network inventory remains stored locally.
        </EmptyState>
      ) : (
        <>
          <div className="zabbix-summary">
            <div className="panel zabbix-stat"><span>Hosts</span><b>{snapshot.hosts.length}</b><small>{snapshot.hosts.filter((host) => host.enabled && host.availability === 'unavailable').length} unavailable</small></div>
            <div className="panel zabbix-stat"><span>Enabled triggers</span><b>{snapshot.triggers.filter((trigger) => trigger.enabled).length}</b><small>{snapshot.triggers.filter((trigger) => trigger.active && trigger.enabled).length} active</small></div>
            <div className="panel zabbix-stat"><span>Current problems</span><b>{snapshot.problems.length}</b><small>Updated {relativeTime(snapshot.collectedAt)}</small></div>
          </div>
          <section className="panel zabbix-table-wrap" aria-labelledby="zabbix-problems-title">
            <div className="panel-h" id="zabbix-problems-title"><CircleAlert className="icon" /> Current problems <span className="sub">{snapshot.problems.length}</span></div>
            {snapshot.problems.length ? (
              <div className="table-scroll"><table className="data-table"><thead><tr><th>Problem</th><th>Severity</th><th>Host</th><th>Since</th><th>State</th></tr></thead><tbody>
                {snapshot.problems.map((problem) => {
                  const hosts = problem.hosts.map((id) => snapshot.hosts.find((host) => host.id === id)?.name ?? id).join(', ');
                  return <tr key={problem.id}><td className="clip">{problem.name}</td><td><Severity value={problem.severity} /></td><td className="clip">{hosts || '—'}</td><td>{problem.startedAt ? relativeTime(problem.startedAt) : '—'}</td><td>{problem.acknowledged ? 'Acknowledged' : 'Unacknowledged'}</td></tr>;
                })}
              </tbody></table></div>
            ) : <p className="zabbix-no-results">No current problems reported.</p>}
          </section>
          <section className="panel zabbix-table-wrap" aria-labelledby="zabbix-hosts-title">
            <div className="panel-h" id="zabbix-hosts-title"><Server className="icon" /> Monitored hosts <span className="sub">{snapshot.hosts.length}</span></div>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Name</th><th>Technical name</th><th>Address</th><th>Availability</th></tr></thead><tbody>
              {snapshot.hosts.map((host) => <tr key={host.id}><td>{host.name}</td><td className="mono">{host.host}</td><td className="mono">{host.addresses.join(', ') || '—'}</td><td><HostAvailability value={host.availability} enabled={host.enabled} /></td></tr>)}
            </tbody></table></div>
          </section>
          <section className="panel zabbix-table-wrap" aria-labelledby="zabbix-triggers-title">
            <div className="panel-h" id="zabbix-triggers-title"><AlertTriangle className="icon" /> Triggers <span className="sub">{snapshot.triggers.length}</span></div>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Trigger</th><th>Severity</th><th>Hosts</th><th>State</th></tr></thead><tbody>
              {snapshot.triggers.map((trigger) => {
                const hosts = trigger.hosts.map((id) => snapshot.hosts.find((host) => host.id === id)?.name ?? id).join(', ');
                return <tr key={trigger.id}><td className="clip">{trigger.description}</td><td><Severity value={trigger.severity} /></td><td className="clip">{hosts || '—'}</td><td>{!trigger.enabled ? 'Disabled' : trigger.active ? 'Problem' : 'OK'}</td></tr>;
              })}
            </tbody></table></div>
          </section>
          <p className="muted zabbix-footnote">Last refreshed {relativeTime(snapshot.collectedAt)} · data is fetched on demand and is not retained between app launches.</p>
        </>
      )}
    </div>
  );
}

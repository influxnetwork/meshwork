import { useEffect, useState } from 'react';
import { ChartNoAxesCombined, KeyRound, RefreshCw, Trash2 } from 'lucide-react';
import type { ZabbixConfigStatus } from '@shared/zabbix';
import { cleanError, useStore } from '../store';

interface ZabbixActionsProps {
  status?: ZabbixConfigStatus;
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
  onTest: () => void;
  onDisconnect: () => void;
}

function ZabbixActions({ status, busy, canSave, onSave, onTest, onDisconnect }: ZabbixActionsProps) {
  return (
    <div className="row zabbix-actions">
      <button className="btn primary" onClick={onSave} disabled={busy || !canSave}>
        {busy ? <RefreshCw className="icon spin" /> : <KeyRound className="icon" />} Save connection
      </button>
      <button className="btn" onClick={onTest} disabled={busy || !status?.configured || !!status.locked}>Test &amp; load</button>
      {status?.configured && <button className="btn danger" onClick={onDisconnect} disabled={busy}><Trash2 className="icon" /> Disconnect</button>}
    </div>
  );
}

export function ZabbixSettings() {
  const toast = useStore((state) => state.toast);
  const refresh = useStore((state) => state.refreshZabbix);
  const [status, setStatus] = useState<ZabbixConfigStatus>();
  const [endpoint, setEndpoint] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    window.api.zabbix.status().then(
      (result) => {
        if (!active) return;
        setStatus(result);
        setEndpoint(result.endpoint ?? '');
      },
      (error: unknown) => active && toast('error', cleanError(error)),
    );
    return () => { active = false; };
  }, [toast]);

  const save = async () => {
    setBusy(true);
    try {
      const result = await window.api.zabbix.save({ endpoint, ...(token ? { token } : {}) });
      setStatus(result);
      setEndpoint(result.endpoint ?? endpoint);
      setToken('');
      toast('success', 'Zabbix connection settings saved securely.');
    } catch (error) {
      toast('error', cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      const snapshot = await refresh();
      toast('success', `Connected to Zabbix: ${snapshot.hosts.length} hosts, ${snapshot.triggers.length} triggers, ${snapshot.problems.length} current problems.`);
    } catch (error) {
      toast('error', cleanError(error));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      setStatus(await window.api.zabbix.remove());
      setEndpoint('');
      setToken('');
      useStore.setState({ zabbixSnapshot: undefined });
      toast('success', 'Zabbix connection removed.');
    } catch (error) {
      toast('error', cleanError(error));
    } finally {
      setBusy(false);
    }
  };
  const canSave = !!endpoint.trim() && (!!token.trim() || !!status?.configured);

  return (
    <section className="settings-section" aria-labelledby="settings-zabbix">
      <h3 id="settings-zabbix"><ChartNoAxesCombined className="icon muted" /> Zabbix integration</h3>
      <p className="cred-intro">Connect to the Zabbix JSON-RPC API to read hosts, trigger states and current problems. Netroom never changes Zabbix configuration. Use HTTPS except for a Zabbix server running on this computer.</p>
      <label className="zabbix-field">
        <span>API endpoint</span>
        <input className="text-input" value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://zabbix.example.com/zabbix" autoComplete="url" />
      </label>
      <label className="zabbix-field">
        <span><KeyRound className="icon" /> API token {status?.configured && <small>Leave blank to keep the saved token.</small>}</span>
        <input className="text-input" type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder={status?.locked ? 'Saved token unavailable — enter a replacement' : 'Paste a Zabbix API token'} autoComplete="new-password" />
      </label>
      <p className="cred-intro">The token is encrypted with the operating system key store and stays in the main process. It is never returned to the renderer or written to browser storage. A server refresh runs only when you request it.</p>
      {status?.locked && <p className="cred-locked">The existing token cannot be decrypted on this computer. Save a replacement token.</p>}
      <ZabbixActions
        status={status}
        busy={busy}
        canSave={canSave}
        onSave={() => void save()}
        onTest={() => void test()}
        onDisconnect={() => void disconnect()}
      />
    </section>
  );
}

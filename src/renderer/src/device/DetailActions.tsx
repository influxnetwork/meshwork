/** What can be done to an inventory device from its drawer: SSH, its web page, remote desktop and ping. */
import { useState } from 'react';
import { Globe, MonitorUp, RadioTower, Terminal } from 'lucide-react';
import type { Asset } from '@shared/types';
import { useStore } from '../store';

const WEB_PORTS = [80, 443, 8080, 8443, 8000, 8008, 8081, 8888, 9000, 5000, 5001];

/** User names accepted for SSH: the portable POSIX set plus dots, up to 64 characters. */
const SSH_USER = /^[A-Za-z0-9._][A-Za-z0-9._-]{0,63}$/;

/** localStorage key for the last SSH user, per device or across all devices. */
function sshUserKey(assetId?: string) {
  return assetId ? `ssh-user:${assetId}` : 'ssh-user';
}

/** The SSH form of a device: whether it is open and the user typed in it, which starts as the last one used. */
export function useSshForm(assetId: string) {
  const [sshOpen, setSshOpen] = useState(false);
  const [sshUser, setSshUser] = useState('');
  const toggleSsh = () => {
    setSshUser(localStorage.getItem(sshUserKey(assetId)) ?? localStorage.getItem(sshUserKey()) ?? '');
    setSshOpen((open) => !open);
  };
  return { sshOpen, setSshOpen, sshUser, setSshUser, toggleSsh };
}

type SshState = ReturnType<typeof useSshForm>;

/** Runs an action on a device and tells its failure. */
type Run = (fn: () => Promise<unknown>) => Promise<void>;

/** The row of actions. Each is enabled when the port it needs is open. */
export function DetailActions({ asset, run, ssh, pinging, onPing }: { asset: Asset; run: Run; ssh: SshState; pinging: boolean; onPing: () => void }) {
  const has = (...ports: number[]) => asset.ports.some((p) => ports.includes(p.port));
  return (
    <div className="actions">
      <button disabled={!has(22)} title={has(22) ? 'Open an SSH session in Terminal' : 'SSH (port 22) is not open'} aria-expanded={ssh.sshOpen} onClick={ssh.toggleSsh}>
        <Terminal className="icon" />
        SSH
      </button>
      <button
        disabled={!has(...WEB_PORTS)}
        title={has(...WEB_PORTS) ? "Open the device's web page" : 'No web port is open'}
        onClick={() => void run(() => window.api.actions.web(asset.ip, has(443, 8443, 5001) && !has(80)))}
      >
        <Globe className="icon" />
        Web
      </button>
      <button
        disabled={!has(3389)}
        title={has(3389) ? 'Open a remote desktop session' : 'Remote desktop (3389) is not open'}
        onClick={() => void run(() => window.api.actions.remoteDesktop(asset.ip))}
      >
        <MonitorUp className="icon" />
        Remote
      </button>
      <button disabled={pinging} title="Send four pings" onClick={onPing}>
        <RadioTower className="icon" />
        {pinging ? 'Pinging…' : 'Ping'}
      </button>
    </div>
  );
}

/** Asks for the user of the SSH session and opens it; the user is remembered for the device and as the last one used. */
export function SshForm({ asset, run, ssh }: { asset: Asset; run: Run; ssh: SshState }) {
  const toast = useStore((s) => s.toast);
  const { sshUser, setSshUser, setSshOpen } = ssh;
  return (
    <form
      className="ssh-form"
      onSubmit={(e) => {
        e.preventDefault();
        const user = sshUser.trim();
        if (!SSH_USER.test(user)) {
          toast('error', 'Enter a valid user name (letters, digits, dot, dash or underscore).');
          return;
        }
        localStorage.setItem(sshUserKey(asset.id), user);
        localStorage.setItem(sshUserKey(), user);
        setSshOpen(false);
        void run(() => window.api.actions.ssh(asset.ip, user));
      }}
    >
      <label className="input">
        <span className="sr-only">SSH user</span>
        <input
          autoFocus
          placeholder="User, e.g. admin"
          value={sshUser}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => setSshUser(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setSshOpen(false))}
        />
      </label>
      <button className="btn primary sm" type="submit">
        Connect
      </button>
    </form>
  );
}

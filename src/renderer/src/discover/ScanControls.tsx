/** The controls of a scan: its targets, the ports to check, the start and stop, and its progress. */
import { useEffect, useState } from 'react';
import { CircleCheck, CircleDashed, CircleHelp, Loader, Play, Plus, Square } from 'lucide-react';
import type { LocalTarget, PortProfile, ScanPhase } from '@shared/types';
import { useStore } from '../store';
import { useI18n, type TranslationKey } from '../i18n';
import { AUTHORISED_KEY, AuthorisedDialog } from './AuthorisedDialog';
import { TargetEditor } from './TargetEditor';
import { splitTokens } from './targets';

const PHASES: { id: Exclude<ScanPhase, 'done'>; labelKey: TranslationKey }[] = [
  { id: 'liveness', labelKey: 'disc.phase.liveness' },
  { id: 'names', labelKey: 'disc.phase.names' },
  { id: 'ports', labelKey: 'disc.phase.ports' },
  { id: 'identify', labelKey: 'disc.phase.identify' },
  { id: 'analysis', labelKey: 'disc.phase.analysis' },
];

const PROFILES: { id: PortProfile; labelKey: TranslationKey }[] = [
  { id: 'top', labelKey: 'disc.profile.top' },
  { id: 'all', labelKey: 'disc.profile.all' },
  { id: 'custom', labelKey: 'disc.profile.custom' },
  { id: 'none', labelKey: 'disc.profile.none' },
];

const PROFILE_HINT_KEYS: Record<PortProfile, TranslationKey> = {
  top: 'disc.profileHint.top',
  all: 'disc.profileHint.all',
  custom: 'disc.profileHint.custom',
  none: 'disc.profileHint.none',
};

/** How many addresses the targets cover, or why they cannot be scanned. */
interface Count {
  n: number;
  error?: string;
}

type Scan = ReturnType<typeof useStore.getState>['scan'];

/** The networks of this computer, and the count of the addresses in the targets, worked out again whenever they change. */
function useTargets(targets: string) {
  const [local, setLocal] = useState<LocalTarget[]>([]);
  const [count, setCount] = useState<Count>({ n: 0 });

  useEffect(() => {
    void window.api.scan.localTargets().then(setLocal);
  }, []);
  useEffect(() => {
    void window.api.scan
      .parseTargets(targets)
      .then((r) =>
        setCount({
          n: r.count,
          error: r.largest
            ? `${r.largest.target} has ${r.largest.count.toLocaleString('en-US')} addresses: too many for one scan (limit 65,536). Check its prefix.`
            : r.tooLarge
              ? `Too many addresses for one scan: ${r.count.toLocaleString('en-US')} (limit 65,536).`
              : r.errors[0],
        }),
      );
  }, [targets]);
  return { local, count };
}

/** The first scan asks the technician to confirm they may scan; the answer is kept on this computer. */
function useAuthorisedStart(startScan: () => Promise<void>) {
  const [askAuthorised, setAskAuthorised] = useState(false);
  const start = async () => {
    if (localStorage.getItem(AUTHORISED_KEY) !== '1') {
      setAskAuthorised(true);
      return;
    }
    await startScan();
  };
  const confirm = () => {
    localStorage.setItem(AUTHORISED_KEY, '1');
    setAskAuthorised(false);
    void startScan();
  };
  return { askAuthorised, setAskAuthorised, start, confirm };
}

/** The phase a scan is in, as its place among the phases, and how far the whole scan is, in percent. */
function progressOf(scan: Scan): { phaseIndex: number; pct: number } {
  const p = scan.progress;
  const phaseIndex = p ? PHASES.findIndex((x) => x.id === p.phase) : -1;
  if (p?.phase === 'done') return { phaseIndex, pct: 100 };
  const pct = p && phaseIndex >= 0 ? Math.round(((phaseIndex + (p.total ? p.done / p.total : 0)) / PHASES.length) * 100) : 0;
  return { phaseIndex, pct };
}

/** The ports of the custom profile. */
function CustomPorts({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const customPorts = useStore((s) => s.settings.customPorts);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <div className="suggest">
      <span className="muted">{t('disc.ports')}</span>
      <div className="input" style={{ width: 320 }}>
        <input
          className="mono"
          value={customPorts}
          disabled={disabled}
          onChange={(e) => setSettings({ customPorts: e.target.value })}
          placeholder="22, 80, 443, 8000-8100"
          aria-label={t('disc.customPortsLabel')}
        />
      </div>
    </div>
  );
}

/** Under the targets while no scan runs: how many addresses they cover, what the port profile checks, and the networks of this computer to add. */
function TargetHints({ count, local }: { count: Count; local: LocalTarget[] }) {
  const { t } = useI18n();
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const tokens = splitTokens(settings.targets);
  const suggestions = local.filter((l) => !tokens.includes(l.cidr));
  return (
    <div className="suggest">
      {count.error ? <span style={{ color: 'var(--danger-text)' }}>{count.error}</span> : <span className="muted">{t('disc.addresses', { count: count.n.toLocaleString() })}</span>}
      <span className="profile-hint">
        <CircleHelp className="icon" />
        {t(PROFILE_HINT_KEYS[settings.portProfile])}
      </span>
      {suggestions.map((l) => (
        <button key={l.iface + l.cidr} className="chip" onClick={() => setSettings({ targets: [...tokens, l.cidr].join('; ') })}>
          <Plus className="icon" /> {l.cidr} <span className="muted">{l.iface} · {t('disc.thisComputer')}</span>
        </button>
      ))}
    </div>
  );
}

/** The state of one phase of the scan: done, running or still to come. */
function phaseState(scan: Scan, i: number, phaseIndex: number): 'done' | 'run' | 'pending' {
  const p = scan.progress;
  if (!p) return 'pending';
  if (p.phase === 'done' || i < phaseIndex) return 'done';
  return i === phaseIndex && scan.running ? 'run' : 'pending';
}

/** How far the scan is: what it is doing, the bar, and its phases. */
function ScanProgress({ scan }: { scan: Scan }) {
  const { t } = useI18n();
  const p = scan.progress;
  const { phaseIndex, pct } = progressOf(scan);
  return (
    <div style={{ padding: '4px 14px 14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 7 }}>
        <span>
          <b>{scan.running ? t('disc.scanning') : scan.summary?.status === 'cancelled' ? t('disc.statusStopped') : t('disc.statusFinished')}</b>
          {scan.running && p && phaseIndex >= 0 && (
            <span className="muted">
              {' '}
              · {t(PHASES[phaseIndex]!.labelKey).toLowerCase()} {p.done.toLocaleString()} {t('disc.of')} {p.total.toLocaleString()}
              {p.phase === 'ports' ? ` ${t('disc.checks')}` : ''}
            </span>
          )}
        </span>
        <span className="muted">{pct}%</span>
      </div>
      <div className={`progress ${scan.running ? 'running' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      <div className="phases">
        {PHASES.map((ph, i) => {
          const state = phaseState(scan, i, phaseIndex);
          const Icon = state === 'done' ? CircleCheck : state === 'run' ? Loader : CircleDashed;
          return (
            <span key={ph.id} className={`phase ${state}`}>
              <Icon className="icon" />
              {t(ph.labelKey)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function ScanControls() {
  const { t } = useI18n();
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const scan = useStore((s) => s.scan);
  const startScan = useStore((s) => s.startScan);
  const cancel = useStore((s) => s.cancelScan);
  const { askAuthorised, setAskAuthorised, start, confirm } = useAuthorisedStart(startScan);
  const { local, count } = useTargets(settings.targets);
  const canStart = !scan.running && count.n > 0 && !count.error;

  return (
    <div className="panel">
      <div className="target">
        <TargetEditor disabled={scan.running} />
        <select
          className="select"
          value={settings.portProfile}
          disabled={scan.running}
          onChange={(e) => setSettings({ portProfile: e.target.value as PortProfile })}
          aria-label={t('disc.portsToScan')}
        >
          {PROFILES.map((x) => (
            <option key={x.id} value={x.id}>
              {t(x.labelKey)}
            </option>
          ))}
        </select>
        {scan.running ? (
          <button className="btn danger" onClick={() => void cancel()}>
            <Square className="icon" /> {t('disc.stopScan')}
          </button>
        ) : (
          <button className="btn primary" disabled={!canStart} onClick={() => void start()}>
            <Play className="icon" /> {t('disc.startScan')}
          </button>
        )}
      </div>
      <AuthorisedDialog open={askAuthorised} onOpenChange={setAskAuthorised} onConfirm={confirm} />

      {settings.portProfile === 'custom' && <CustomPorts disabled={scan.running} />}

      {!scan.running && <TargetHints count={count} local={local} />}

      {(scan.running || scan.progress) && <ScanProgress scan={scan} />}
    </div>
  );
}

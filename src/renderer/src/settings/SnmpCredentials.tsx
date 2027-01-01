/** The saved SNMP credentials in Settings: the list, renaming and removing one, and saving a new one. */
import { useEffect, useRef, useState } from 'react';
import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import type { SnmpCredential } from '@shared/types';
import { cleanError, useStore } from '../store';
import { t, useI18n } from '../i18n';
import { protectionNote } from '../map/notes';

/** How many networks a credential was chosen for, in words. */
function usedBy(c: SnmpCredential): string {
  const chosen = c.networks === 0 ? t('snmp.none') : c.networks === 1 ? t('snmp.one') : t('snmp.many', { count: c.networks });
  return c.tryEverywhere ? `${chosen} · ${t('snmp.everywhere')}` : chosen;
}

interface RowProps {
  credential: SnmpCredential;
  /** Runs a change and shows the list it returns. */
  apply: (change: Promise<SnmpCredential[]>) => Promise<void>;
}

/** One credential: its name, where it is used, the switch that tries it on every network, and its removal. */
function CredentialRow({ credential: c, apply }: RowProps) {
  const { t: tr } = useI18n();
  const [name, setName] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  // Leaving the field and pressing Enter both end the renaming: only the first one stores the name.
  const storing = useRef(false);
  const rename = async () => {
    if (storing.current || name === undefined) return;
    storing.current = true;
    if (name.trim() && name.trim() !== c.label) await apply(window.api.credentials.rename(c.id, name));
    setName(undefined);
    storing.current = false;
  };
  /** Escape leaves the name as it was, without closing Settings. */
  const cancelOnEscape = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    storing.current = true;
    setName(undefined);
    storing.current = false;
  };
  return (
    <li className="opt-row cred-row">
      <div>
        {name === undefined ? (
          <b>{c.label}</b>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <label className="input">
              <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} onKeyDown={cancelOnEscape} aria-label={`New name for ${c.label}`} />
            </label>
          </form>
        )}
        <p>{usedBy(c)}</p>
        {c.locked && <p className="cred-locked">{tr('snmp.locked')}</p>}
      </div>
      <div className="cred-actions">
        <label className="cred-switch">
          <span>{tr('snmp.tryEverywhere')}</span>
          <input
            type="checkbox"
            className="switch"
            checked={c.tryEverywhere}
            onChange={(e) => void apply(window.api.credentials.setTryEverywhere(c.id, e.target.checked))}
            aria-label={`${tr('snmp.tryEverywhere')}: ${c.label}`}
          />
        </label>
        <button className="icon-btn" onClick={() => setName(c.label)} aria-label={`${tr('snmp.rename')} ${c.label}`} title={tr('snmp.rename')}>
          <Pencil className="icon" />
        </button>
        {confirming ? (
          <button className="btn sm danger" onClick={() => void apply(window.api.credentials.remove(c.id))} onBlur={() => setConfirming(false)} autoFocus>
            {tr('snmp.remove')}
          </button>
        ) : (
          <button className="icon-btn" onClick={() => setConfirming(true)} aria-label={`${tr('snmp.remove')} ${c.label}`} title={tr('snmp.remove')}>
            <Trash2 className="icon" />
          </button>
        )}
      </div>
    </li>
  );
}

/** The form that saves a new credential: its name and its community. */
function AddCredential({ onAdded }: { onAdded: () => Promise<void> }) {
  const toast = useStore((s) => s.toast);
  const [label, setLabel] = useState('');
  const [community, setCommunity] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      await window.api.credentials.add({ label, community, tryEverywhere: false });
      setLabel('');
      setCommunity('');
      await onAdded();
    } catch (err) {
      toast('error', cleanError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="cred-add"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <label className="input">
        <input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder={t('snmp.namePlaceholder')} aria-label={t('snmp.namePlaceholder')} autoComplete="off" />
      </label>
      <label className="input">
        <input type="password" value={community} onChange={(e) => setCommunity(e.target.value)} placeholder={t('snmp.communityPlaceholder')} aria-label={t('snmp.communityPlaceholder')} autoComplete="off" />
      </label>
      <button type="submit" className="btn sm primary" disabled={busy || !label.trim() || !community.trim()}>
        {t('snmp.add')}
      </button>
    </form>
  );
}

/** The store of SNMP credentials: every network that is read uses the ones chosen for it. */
export function SnmpCredentialSettings() {
  const toast = useStore((s) => s.toast);
  const platform = useStore((s) => s.info?.platform);
  const [list, setList] = useState<SnmpCredential[]>();

  useEffect(() => {
    let alive = true;
    window.api.credentials.list().then(
      (found) => alive && setList(found),
      (err: unknown) => alive && (setList([]), toast('error', cleanError(err))),
    );
    return () => {
      alive = false;
    };
  }, [toast]);

  const apply = async (change: Promise<SnmpCredential[]>) => {
    try {
      setList(await change);
    } catch (err) {
      toast('error', cleanError(err));
    }
  };
  const reload = () => apply(window.api.credentials.list());

  return (
    <section className="settings-section" aria-labelledby="settings-snmp">
      <h3 id="settings-snmp">
        <KeyRound className="icon muted" /> {t('snmp.heading')}
      </h3>
      <p className="cred-intro">
        The read-only SNMP v2c communities of the networks you work on, each under a name. On the Map, a network offers them by name, and each device is
        read with the one it answers to. {protectionNote(platform)}
      </p>
      <p className="cred-intro">
        A credential is used only on the networks it was chosen for. With <b>Try on every network</b> on, it is also sent to every other network you
        read. SNMP v2c sends the community in clear, so leave that off for a customer’s community.
      </p>
      <AddCredential onAdded={reload} />
      {list?.length ? (
        <ul className="cred-list" aria-label="Saved SNMP credentials">
          {list.map((c) => (
            <CredentialRow key={c.id} credential={c} apply={apply} />
          ))}
        </ul>
      ) : (
        <p className="cred-empty">{list ? 'No credential saved yet.' : 'Loading…'}</p>
      )}
    </section>
  );
}

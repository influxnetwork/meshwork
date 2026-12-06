/** Chooses the SNMP credentials a network is read with, among the saved ones, and saves a new one on the spot. */
import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { SnmpCredential, SnmpSettings } from '@shared/types';
import type { UnreadGear } from '@shared/unread-gear';
import { cleanError, useStore } from '../store';
import { protectionNote } from './notes';
import { silentNames } from './SnmpSection';

/** What is typed to save a new credential. */
interface Draft {
  label: string;
  community: string;
  tryEverywhere: boolean;
}

const EMPTY: Draft = { label: '', community: '', tryEverywhere: false };

/** The saved credentials, each with a box to choose it. One tried on every network is used whether chosen or not. */
function SavedCredentials({ saved, picked, toggle }: { saved: SnmpCredential[]; picked: Set<string>; toggle: (id: string) => void }) {
  if (!saved.length) return null;
  return (
    <ul className="cred-picks" aria-label="Saved credentials">
      {saved.map((c) => (
        <li key={c.id}>
          <label className="map-check">
            <input type="checkbox" checked={c.tryEverywhere || picked.has(c.id)} disabled={c.tryEverywhere} onChange={() => toggle(c.id)} />
            <span className="cred-name">{c.label}</span>
            {c.tryEverywhere && <span className="cred-note">every network</span>}
            {c.locked && (
              <span className="cred-note" title="The key store of this computer cannot read it. Remove it in Settings and save it again.">
                cannot be read here
              </span>
            )}
          </label>
        </li>
      ))}
    </ul>
  );
}

/** The fields of a new credential: the name it is listed by, its community and whether every network tries it. */
function NewCredential({ draft, change, first, error }: { draft: Draft; change: (patch: Partial<Draft>) => void; first: boolean; error: boolean }) {
  return (
    <fieldset className="cred-new">
      <legend>{first ? 'Credential' : 'Add another'}</legend>
      <label className="input">
        <input value={draft.label} onChange={(e) => change({ label: e.target.value })} placeholder="Name: the customer or the site" aria-label="Credential name" maxLength={40} autoComplete="off" />
      </label>
      <label className="input">
        <input
          type="password"
          value={draft.community}
          onChange={(e) => change({ community: e.target.value })}
          placeholder="Read-only community"
          aria-label="SNMP community string"
          aria-invalid={error}
          autoComplete="off"
          autoFocus={first}
        />
      </label>
      <label className="map-check" title="SNMP v2c sends the community in clear: leave this off for a customer's community, so it never travels another customer's network.">
        <input type="checkbox" checked={draft.tryEverywhere} onChange={(e) => change({ tryEverywhere: e.target.checked })} />
        Try on every network
      </label>
    </fieldset>
  );
}

interface ChooserProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  networkId: string;
  /** Ids of the credentials chosen for the network now. */
  chosen: string[];
  /** The devices that did not answer the credentials in use: named above the list. */
  silent: UnreadGear[];
  /** Called with the network's settings once the choice is stored. */
  onApply: (settings: SnmpSettings) => Promise<void>;
}

/**
 * The credentials of one network. Saving stores the new credential, when one was typed, replaces
 * the network's choice and hands the settings to `onApply`, which reads the network.
 */
export function SnmpChooser({ open, onOpenChange, networkId, chosen, silent, onApply }: ChooserProps) {
  const platform = useStore((s) => s.info?.platform);
  // Not known until the list arrives: nothing is offered from an earlier opening.
  const [saved, setSaved] = useState<SnmpCredential[]>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  // The choice as text: the effect below starts again when the choice changes, not each time the list is built anew.
  const chosenIds = chosen.join(' ');
  useEffect(() => {
    // What was typed is not kept once the panel closes.
    setDraft(EMPTY);
    setError(undefined);
    if (!open) return;
    setSaved(undefined);
    setPicked(new Set(chosenIds ? chosenIds.split(' ') : []));
    let alive = true;
    window.api.credentials.list().then(
      (list) => alive && setSaved(list),
      (err: unknown) => alive && (setSaved([]), setError(cleanError(err))),
    );
    return () => {
      alive = false;
    };
  }, [open, chosenIds]);

  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const typed = draft.community.trim() !== '' || draft.label.trim() !== '';
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const ids = [...picked];
      if (typed) {
        const added = await window.api.credentials.add({ ...draft, networkId });
        ids.push(added.id);
        // Saved: it is listed and chosen, and the fields are emptied, so a second attempt does not save it twice.
        setSaved((list) => [...(list ?? []), added]);
        setPicked(new Set(ids));
        setDraft(EMPTY);
      }
      await onApply(await window.api.snmp.choose(networkId, ids));
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog cred-chooser">
          <Dialog.Title asChild>
            <h2>SNMP credentials of this network</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p>Choose the read-only SNMP v2c credentials the devices of this network answer to. Each device is read with the one it answers to.</p>
          </Dialog.Description>
          {silent.length > 0 && (
            <p className="cred-silent">
              <b>Did not answer:</b> {silentNames(silent)}. Choose or add the credential they use.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {saved && (
              <>
                <SavedCredentials saved={saved} picked={picked} toggle={toggle} />
                <NewCredential draft={draft} change={(patch) => setDraft((d) => ({ ...d, ...patch }))} first={!saved.length} error={!!error} />
              </>
            )}
            <p className="map-hint">{protectionNote(platform)}</p>
            {error && (
              <p role="alert" className="cred-error">
                {error}
              </p>
            )}
            <div className="row">
              <Dialog.Close asChild>
                <button type="button" className="btn">
                  Cancel
                </button>
              </Dialog.Close>
              <button type="submit" className="btn primary" disabled={busy || !saved || (!typed && !saved.length)}>
                {busy ? 'Reading…' : 'Save and read'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

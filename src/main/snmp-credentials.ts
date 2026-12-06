/**
 * The SNMP credentials as the rest of the main process uses them: saving one encrypts its
 * community with the system key store, and a reading gets the candidates of its network with
 * their communities in clear. Communities never leave the main process.
 */
import type { SnmpCredential, SnmpSettings } from '@shared/types';
import type { Candidate } from './snmp-candidates';
import type { CredentialStore, StoredCredential } from './credential-store';

/** The part of the system key store that is used: it turns a text into one only this user can read back. */
export interface Vault {
  available(): boolean;
  encrypt(text: string): string;
  /** Throws when the text was not encrypted by this user on this computer. */
  decrypt(secret: string): string;
}

const MAX_COMMUNITY = 64;
const MAX_LABEL = 40;
/** Printable ASCII without spaces: what devices accept as a community. */
const COMMUNITY = /^[\x21-\x7e]+$/;

const LOCKED =
  'The saved SNMP credentials cannot be read by the system key store on this computer. Remove them in Settings and save them again.';

/** What is asked for when a credential is saved. `networkId`: the network it is also chosen for. */
export interface NewCredential {
  label: string;
  community: string;
  tryEverywhere: boolean;
  networkId?: string;
}

/** The community of a new credential, encrypted. Throws when the community or the name cannot be taken, or nothing can protect it. */
function protectedCommunity(entry: NewCredential, vault: Vault): string {
  const typed = entry.community.trim();
  if (!typed || typed.length > MAX_COMMUNITY || !COMMUNITY.test(typed)) {
    throw new Error('Enter the community as the devices have it: up to 64 letters, digits or symbols, without spaces.');
  }
  if (entry.label.trim().length > MAX_LABEL) throw new Error(`Give the credential a name of up to ${MAX_LABEL} characters.`);
  if (!vault.available()) throw new Error('The system key store is not available to protect the community.');
  return vault.encrypt(typed);
}

/** The community of a stored credential in clear, or undefined when the key store cannot read it. */
function clearCommunity(c: StoredCredential, vault: Vault): string | undefined {
  try {
    return vault.decrypt(c.secret);
  } catch {
    return undefined;
  }
}

/** What the credential service gives. */
export type CredentialService = ReturnType<typeof createCredentialService>;

export function createCredentialService(store: CredentialStore, vault: Vault) {
  const community = (c: StoredCredential) => clearCommunity(c, vault);
  const readable = (c: StoredCredential) => community(c) !== undefined;

  const shown = (c: StoredCredential): SnmpCredential => ({
    id: c.id,
    label: c.label,
    version: 'v2c',
    tryEverywhere: c.tryEverywhere,
    updatedAt: c.updatedAt,
    networks: store.networksUsing(c.id),
    ...(readable(c) ? {} : { locked: true as const }),
  });

  /** Every credential, without its community. */
  const list = (): SnmpCredential[] => store.list().map(shown);

  /** Whether SNMP can be read on the network, and the credentials chosen for it. */
  const settings = (networkId: string): SnmpSettings => {
    const usable = store.candidates(networkId);
    const updatedAt = usable.map((c) => c.updatedAt).sort().at(-1);
    return { configured: usable.length > 0, version: usable.length ? 'v2c' : undefined, updatedAt, chosen: store.chosen(networkId) };
  };

  /** Saves a credential and, when a network is given, chooses it for that network too. */
  const add = (entry: NewCredential): SnmpCredential => {
    const stored = store.add({ label: entry.label, version: 'v2c', secret: protectedCommunity(entry, vault), tryEverywhere: entry.tryEverywhere });
    try {
      if (entry.networkId) store.choose(entry.networkId, [...store.chosen(entry.networkId), stored.id]);
    } catch {
      // The network was removed meanwhile: nothing is left saved, so the same name can be saved again.
      store.remove(stored.id);
      throw new Error('This network is no longer in the inventory.');
    }
    return shown(stored);
  };

  const rename = (id: string, label: string): SnmpCredential[] => {
    if (label.trim().length > MAX_LABEL) throw new Error(`Give the credential a name of up to ${MAX_LABEL} characters.`);
    store.rename(id, label);
    return list();
  };

  const setTryEverywhere = (id: string, on: boolean): SnmpCredential[] => {
    store.setTryEverywhere(id, on);
    return list();
  };

  const remove = (id: string): SnmpCredential[] => {
    store.remove(id);
    return list();
  };

  /** Replaces the credentials chosen for a network. */
  const choose = (networkId: string, ids: string[]): SnmpSettings => {
    store.choose(networkId, ids);
    return settings(networkId);
  };

  /**
   * The credentials a reading of the network may use, communities in clear. One the key store
   * cannot read is left out; when it can read none of them, that is said in plain words.
   */
  const candidates = (networkId: string): Candidate[] => {
    const stored = store.candidates(networkId);
    if (!stored.length) throw new Error('Set up SNMP for this network first.');
    const usable = stored.flatMap((c) => {
      const clear = community(c);
      return clear === undefined ? [] : [{ id: c.id, community: clear }];
    });
    if (!usable.length) throw new Error(LOCKED);
    return usable;
  };

  return { list, settings, add, rename, setTryEverywhere, remove, choose, candidates };
}

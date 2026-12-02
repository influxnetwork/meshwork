import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { cleanError, useStore } from '../store';
import { protectionNote } from './notes';

/** Asks for the network's SNMP v2c read community. */
export function SnmpDialog({
  open,
  onOpenChange,
  configured,
  onSave,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  configured: boolean;
  onSave: (community: string) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const platform = useStore((s) => s.info?.platform);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setValue('');
      setError(undefined);
    }
  }, [open]);
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onSave(value);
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
        <Dialog.Content className="dialog">
          <Dialog.Title asChild>
            <h2>SNMP community</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p>
              Enter the read-only SNMP v2c community of this network's devices: routers, switches, access points or anything else that
              offers SNMP. Meshwork only reads: interfaces, neighbours (LLDP and CDP), routes, the addresses learned on each port and PoE. {protectionNote(platform)}
            </p>
          </Dialog.Description>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label className="input" style={{ marginTop: 6 }}>
              <input
                type="password"
                autoFocus
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={configured ? 'New community' : 'Community'}
                aria-label="SNMP community string"
                aria-invalid={!!error}
              />
            </label>
            {error && (
              <p role="alert" style={{ color: 'var(--danger-text)', fontSize: 12.5, margin: '8px 0 0' }}>
                {error}
              </p>
            )}
            <div className="row">
              {configured && (
                <button type="button" className="btn" style={{ marginRight: 'auto' }} onClick={() => void onRemove()}>
                  Remove
                </button>
              )}
              <Dialog.Close asChild>
                <button type="button" className="btn">
                  Cancel
                </button>
              </Dialog.Close>
              <button type="submit" className="btn primary" disabled={!value.trim() || busy}>
                {busy ? 'Reading…' : 'Save and read'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

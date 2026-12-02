import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Play } from 'lucide-react';

/** localStorage key set once the technician confirms they scan only networks they may assess. */
export const AUTHORISED_KEY = 'scan-authorised';

/** Shown before the first scan: scanning networks without permission can be against the law. */
export function AuthorisedDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void }) {
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    if (open) setAgreed(false);
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="dialog">
          <Dialog.Title asChild>
            <h2>Scan only networks you may assess</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p>
              Meshwork sends probes to every address in the range and reads network equipment. Use it only on networks and devices you own or are authorised to assess. Scanning
              without permission can be against the law where you are.
            </p>
          </Dialog.Description>
          <label className="map-check" style={{ marginTop: 12 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> I own this network or am authorised to assess it
          </label>
          <div className="row">
            <Dialog.Close asChild>
              <button className="btn">Cancel</button>
            </Dialog.Close>
            <button className="btn primary" disabled={!agreed} onClick={onConfirm}>
              <Play className="icon" /> Start scan
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Play } from 'lucide-react';
import { useI18n } from '../i18n';

/** localStorage key set once the technician confirms they scan only networks they may assess. */
export const AUTHORISED_KEY = 'scan-authorised';

/** Shown before the first scan: scanning networks without permission can be against the law. */
export function AuthorisedDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void }) {
  const { t } = useI18n();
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
            <h2>{t('disc.authTitle')}</h2>
          </Dialog.Title>
          <Dialog.Description asChild>
            <p>{t('disc.authDesc')}</p>
          </Dialog.Description>
          <label className="map-check" style={{ marginTop: 12 }}>
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {t('disc.authAgree')}
          </label>
          <div className="row">
            <Dialog.Close asChild>
              <button className="btn">{t('disc.cancel')}</button>
            </Dialog.Close>
            <button className="btn primary" disabled={!agreed} onClick={onConfirm}>
              <Play className="icon" /> {t('disc.startScan')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

import { useEffect, useState } from 'react';
import { Check, ClipboardCopy } from 'lucide-react';
import { deviceDetailsText, type DeviceDetailsInput } from '@shared/device-details';
import { useStore } from '../store';

/** "Device" heading of the drawer with a button that copies everything known about the device as text. */
export function DeviceSectionTitle({ details }: { details: () => DeviceDetailsInput }) {
  const toast = useStore((s) => s.toast);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="section-title with-action">
      <span>Device</span>
      <button
        type="button"
        className="btn ghost sm"
        title="Copy everything shown about this device as text"
        onClick={() =>
          void window.api.app
            .copyText(deviceDetailsText(details()))
            .then(() => setCopied(true))
            .catch(() => toast('error', 'Could not copy the device details.'))
        }
      >
        {copied ? <Check className="icon" /> : <ClipboardCopy className="icon" />}
        {copied ? 'Copied' : 'Copy details'}
      </button>
    </div>
  );
}

/** Inline form for manually setting a device's type, hostname, location and notes. */
import { useState } from 'react';
import { DEVICE_TYPES, type Asset, type DeviceType } from '@shared/types';
import { cleanError, useStore } from '../store';
import { useI18n } from '../i18n';
import { typeLabel } from '../ui';

export function EditAssetForm({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useStore((s) => s.toast);
  const [type, setType] = useState<DeviceType>(asset.type);
  const [hostname, setHostname] = useState(asset.hostname ?? '');
  const [location, setLocation] = useState(asset.location ?? '');
  const [notes, setNotes] = useState(asset.notes ?? '');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await window.api.inventory.updateAsset(asset.id, { type, hostname, location, notes });
      useStore.setState((s) => ({ assets: { ...s.assets, [updated.id]: updated } }));
      toast('success', t('detail.saved'));
      onDone();
    } catch (err) {
      toast('error', cleanError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel" onSubmit={(e) => void save(e)} style={{ margin: '0 0 14px', padding: 12, display: 'grid', gap: 8 }}>
      <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
        <span className="muted">{t('detail.type')}</span>
        <select className="select" value={type} onChange={(e) => setType(e.target.value as DeviceType)} aria-label={t('detail.type')}>
          {DEVICE_TYPES.map((dt) => (
            <option key={dt} value={dt}>
              {typeLabel(dt)}
            </option>
          ))}
        </select>
      </label>
      <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
        <span className="muted">{t('detail.hostname')}</span>
        <input className="input" style={{ padding: '5px 8px', height: 28 }} value={hostname} maxLength={120} onChange={(e) => setHostname(e.target.value)} />
      </label>
      <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
        <span className="muted">{t('detail.location')}</span>
        <input className="input" style={{ padding: '5px 8px', height: 28 }} value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} />
      </label>
      <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
        <span className="muted">{t('detail.notes')}</span>
        <input className="input" style={{ padding: '5px 8px', height: 28 }} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
        <button type="button" className="btn sm" onClick={onDone} disabled={busy}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn sm primary" disabled={busy}>
          {t('common.save')}
        </button>
      </div>
    </form>
  );
}

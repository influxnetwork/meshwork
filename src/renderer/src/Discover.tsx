/** The Discover page: scanning networks and watching the devices found, which are saved to the inventory. */
import { useEffect, useState } from 'react';
import type { Timing } from '@shared/types';
import { useStore } from './store';
import { useI18n, type TranslationKey } from './i18n';
import { Detail } from './device/Detail';
import { LiveResults, RecentScans, ScanNotices, ScanStats } from './discover/DiscoverParts';
import { ScanControls } from './discover/ScanControls';

const SPEED_HINT_KEYS: Record<Timing, TranslationKey> = {
  cautious: 'disc.hint.cautious',
  balanced: 'disc.hint.balanced',
  aggressive: 'disc.hint.aggressive',
};

const SPEED_LABEL_KEYS: Record<Timing, TranslationKey> = {
  cautious: 'disc.speed.cautious',
  balanced: 'disc.speed.balanced',
  aggressive: 'disc.speed.aggressive',
};

/** The heading of the page, with the speed of the scan. */
function DiscoverHeader({ running }: { running: boolean }) {
  const { t } = useI18n();
  const timing = useStore((s) => s.settings.timing);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <div className="page-h">
      <div>
        <h1>{t('disc.title')}</h1>
        <p>{t('disc.subtitle')}</p>
      </div>
      <div className="right">
        <span className="muted" style={{ fontSize: 12 }}>
          {t('disc.speed')}
        </span>
        <span className="seg" role="group" aria-label={t('disc.speedLabel')}>
          {(['cautious', 'balanced', 'aggressive'] as Timing[]).map((sp) => (
            <button key={sp} aria-pressed={timing === sp} disabled={running} title={t(SPEED_HINT_KEYS[sp])} onClick={() => setSettings({ timing: sp })}>
              {t(SPEED_LABEL_KEYS[sp])}
            </button>
          ))}
        </span>
      </div>
    </div>
  );
}

export function Discover() {
  const scan = useStore((s) => s.scan);
  const assets = useStore((s) => s.assets);
  const networks = useStore((s) => s.networks);
  const networkName = (id?: string) => networks.find((n) => n.id === id)?.name;
  const [openId, setOpenId] = useState<string>();
  const opened = openId ? assets[openId] : undefined;

  // Escape closes the device drawer.
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpenId(undefined);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId]);

  const seen = scan.seen.map((id) => assets[id]).filter((a) => a !== undefined);
  const started = scan.running || !!scan.progress;

  return (
    <>
      <div className="page fit">
        <DiscoverHeader running={scan.running} />

        <ScanControls />

        <ScanNotices scan={scan} />

        <ScanStats seen={seen} started={started} />

        <div className="cols fill" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px' }}>
          <LiveResults scan={scan} seen={seen} scanNetwork={networkName(scan.networkId)} openId={openId} setOpenId={setOpenId} />

          <RecentScans networkName={networkName} />
        </div>
      </div>
      {opened && <Detail asset={opened} className="drawer" onClose={() => setOpenId(undefined)} />}
    </>
  );
}

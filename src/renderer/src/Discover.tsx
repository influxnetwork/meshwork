/** The Discover page: scanning networks and watching the devices found, which are saved to the inventory. */
import { useEffect, useState } from 'react';
import type { Timing } from '@shared/types';
import { useStore } from './store';
import { Detail } from './device/Detail';
import { LiveResults, RecentScans, ScanNotices, ScanStats } from './discover/DiscoverParts';
import { ScanControls } from './discover/ScanControls';

/** What each scan speed trades off, shown when pointing at it. */
const SPEED_HINT: Record<Timing, string> = {
  cautious: 'Slowest and gentlest. Waits longest for each device: best over VPN or slow links, with strict firewalls, or on industrial and medical networks.',
  balanced: 'Recommended for most networks. A middle ground between speed and finding slow devices.',
  aggressive: 'Fastest. Waits less for each device: slow devices, weak WiFi or VPN links may be missed, and strict firewalls may block the scan.',
};

/** The heading of the page, with the speed of the scan. */
function DiscoverHeader({ running }: { running: boolean }) {
  const timing = useStore((s) => s.settings.timing);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <div className="page-h">
      <div>
        <h1>Discover</h1>
        <p>Scan networks you are authorised to scan. Every device found is saved to Inventory.</p>
      </div>
      <div className="right">
        <span className="muted" style={{ fontSize: 12 }}>
          Speed
        </span>
        <span className="seg" role="group" aria-label="Scan speed">
          {(['cautious', 'balanced', 'aggressive'] as Timing[]).map((t) => (
            <button key={t} aria-pressed={timing === t} disabled={running} title={SPEED_HINT[t]} onClick={() => setSettings({ timing: t })}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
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

/** The top of the WiFi page: its heading with the band, the pause and the options, and the notice about Location access. */
import { MapPin, Pause, Play, SlidersHorizontal } from 'lucide-react';
import type { WifiConnection, WifiReport } from '@shared/types';
import type { BandFilter, NetworkList } from './use-network-list';
import { SCAN_EVERY_MS } from './use-survey';

/** What the heading tells and acts on. */
interface HeaderProps {
  report?: WifiReport;
  own?: WifiConnection;
  /** Access points in the last scan. */
  inRange: number;
  paused: boolean;
  setPaused: (update: (paused: boolean) => boolean) => void;
  list: NetworkList;
  openOptions: () => void;
}

/** What the survey is doing, in one line. */
function surveyLine({ report, own, inRange, paused }: Pick<HeaderProps, 'report' | 'own' | 'inRange' | 'paused'>): string {
  if (!report) return 'Looking for networks…';
  if (!report.poweredOn) return 'Wi-Fi is turned off';
  return `${paused ? 'Paused' : `Scanning every ${SCAN_EVERY_MS / 1000} s`}${own ? ` on ${own.interface}` : ''} · ${inRange} access points nearby`;
}

export function WifiHeader({ report, own, inRange, paused, setPaused, list, openOptions }: HeaderProps) {
  const { band, setBand, counts } = list;
  return (
    <div className="page-h">
      <div>
        <h1>WiFi</h1>
        <p>{surveyLine({ report, own, inRange, paused })}</p>
      </div>
      <div className="right">
        <span className="seg" role="group" aria-label="Band">
          {(['all', '2.4', '5', '6'] as BandFilter[]).map((b) => (
            <button
              key={b}
              aria-pressed={band === b}
              onClick={() => setBand(b)}
              disabled={b !== 'all' && counts[b] === 0}
              title={b === '6' ? '6 GHz band, used by Wi-Fi 6E and Wi-Fi 7 access points. Wi-Fi 6 (802.11ax) also runs on 2.4 and 5 GHz.' : undefined}
            >
              {b === 'all' ? 'All' : `${b} GHz`}
              <span className="seg-count">{counts[b]}</span>
            </button>
          ))}
        </span>
        <button className="btn" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
          {paused ? <Play className="icon" /> : <Pause className="icon" />} {paused ? 'Resume' : 'Pause'}
        </button>
        <button className="btn" onClick={openOptions} aria-label="WiFi options" title="WiFi options">
          <SlidersHorizontal className="icon" /> Options
        </button>
      </div>
    </div>
  );
}

/** Shown while the system does not let the app read the names of networks: why, and the way to allow it. */
export function LocationNotice({ report, asking, allowLocation }: { report: WifiReport; asking: boolean; allowLocation: () => Promise<void> }) {
  return (
    <div className="panel notice" role="alert">
      <MapPin className="icon" style={{ color: 'var(--accent)' }} />
      <div style={{ flex: 1, lineHeight: 1.45 }}>
        <b>Network names need Location access.</b>{' '}
        <span className="t2">
          {report.platform === 'win32'
            ? 'Windows only lists Wi-Fi details for apps when Location is on.'
            : 'macOS only shares Wi-Fi names and access point addresses with apps that have Location access. Your location itself is not used or stored.'}
        </span>
      </div>
      {report.location === 'not-determined' ? (
        <button className="btn primary sm" disabled={asking} onClick={() => void allowLocation()}>
          {asking ? 'Waiting for your answer…' : 'Allow Location access'}
        </button>
      ) : (
        <button className="btn sm" onClick={() => void window.api.wifi.openLocationSettings()}>
          Open Location settings
        </button>
      )}
    </div>
  );
}

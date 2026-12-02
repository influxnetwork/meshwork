/** The connection of this computer: its signal, its network and its figures, and the advice of a clearer channel. */
import { ChevronRight, WifiOff } from 'lucide-react';
import type { WifiConnection } from '@shared/types';
import { channelName, type Advice } from '@shared/wifi/channels';
import { Copyable } from '../ui';
import type { WifiOptions } from '../wifi-model';
import { SignalRing } from './badges';
import { bandLabel, generationLabel, quality } from './labels';

/** The figures of the connection: channel, band, noise, rate, standard, address and vendor. */
function ConnectionStats({ own, hiddenName }: { own: WifiConnection; hiddenName: string }) {
  return (
    <dl className="cs-stats">
      <div>
        <dt>Channel</dt>
        <dd>
          {own.channel?.number ?? '—'}
          {own.channel?.width ? <span className="muted"> · {own.channel.width} MHz</span> : null}
        </dd>
      </div>
      <div>
        <dt>Band</dt>
        <dd>{bandLabel(own.channel?.band)}</dd>
      </div>
      <div>
        <dt>SNR</dt>
        <dd>{own.noise && own.rssi < 0 ? `${own.rssi - own.noise} dB` : '—'}</dd>
      </div>
      <div>
        <dt>Noise</dt>
        <dd>{own.noise ? `${own.noise} dBm` : '—'}</dd>
      </div>
      <div>
        <dt>Tx rate</dt>
        <dd>{own.txRateMbps ? `${Math.round(own.txRateMbps).toLocaleString()} Mbps` : '—'}</dd>
      </div>
      <div>
        <dt>Standard</dt>
        <dd>{generationLabel(own.generation, own.channel?.band)}</dd>
      </div>
      <div>
        <dt>BSSID</dt>
        <dd>{own.bssid ? <Copyable value={own.bssid} label="BSSID" mono /> : <span className="muted">{hiddenName}</span>}</dd>
      </div>
      <div className="cs-vendor">
        <dt>Vendor</dt>
        <dd title={own.vendor}>{own.vendor ?? '—'}</dd>
      </div>
    </dl>
  );
}

/** The advice of a clearer channel than the one the connection is on; a click opens the channel advisor. */
function ClearerChannel({ advice, onOpen }: { advice: Advice; onOpen: () => void }) {
  const blocks = advice.width > 20 && advice.band !== '2.4';
  return (
    <button className="cs-tip" onClick={onOpen} title="Open the channel advisor">
      <span className="num">{advice.best}</span>
      <span>
        {blocks ? 'Channels' : 'Channel'} {channelName(advice, advice.best)} {blocks ? 'are' : 'is'} clearer
      </span>
      <ChevronRight className="icon" />
    </button>
  );
}

/** What the strip of the connection shows. */
interface StripProps {
  own?: WifiConnection;
  options: WifiOptions;
  notes: Record<string, string>;
  hiddenName: string;
  /** The advice for the band of the connection. */
  ownAdvice?: Advice;
  openAdvisor: (advice: Advice) => void;
}

export function ConnectionStrip({ own, options, notes, hiddenName, ownAdvice, openAdvisor }: StripProps) {
  if (!own) {
    return (
      <div className="panel conn-strip">
        <div className="cs-off">
          <WifiOff className="icon" /> Not connected to Wi-Fi. Nearby networks are listed below.
        </div>
      </div>
    );
  }
  return (
    <div className="panel conn-strip">
      <SignalRing rssi={own.rssi} options={options} />
      <div className="cs-name">
        <div className="cs-title">
          <b>{own.ssid ?? hiddenName}</b>
          {own.rssi < 0 && <span className={`quality ${quality(own.rssi).tone}`}>{quality(own.rssi).label}</span>}
        </div>
        <span className="muted">
          {own.security ?? 'Security not reported'}
          {own.bssid && notes[own.bssid] ? ` · ${notes[own.bssid]}` : ''}
        </span>
      </div>
      <ConnectionStats own={own} hiddenName={hiddenName} />
      {ownAdvice?.current && ownAdvice.current !== ownAdvice.best && <ClearerChannel advice={ownAdvice} onOpen={() => openAdvisor(ownAdvice)} />}
    </div>
  );
}

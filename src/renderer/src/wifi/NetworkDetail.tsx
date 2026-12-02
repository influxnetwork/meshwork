import { useEffect, useState } from 'react';
import { Wifi as WifiIcon, X } from 'lucide-react';
import type { WifiConnection } from '@shared/types';
import { isDfs } from '@shared/wifi/channels';
import { Copyable } from '../ui';
import { ago, modeLabel, signalPercent, type SeenNetwork, type WifiOptions } from '../wifi-model';
import { bandLabel, generationLabel, quality } from './labels';
import { SignalHistory } from './SignalHistory';

export function NetworkDetail({
  n,
  own,
  options,
  note,
  onNote,
  hiddenName,
  now,
  onClose,
}: {
  n: SeenNetwork;
  own?: WifiConnection;
  options: WifiOptions;
  note: string;
  onNote: (text: string) => void;
  hiddenName: string;
  now: number;
  onClose: () => void;
}) {
  const mine = !!own?.bssid && n.bssid === own.bssid;

  return (
    <aside className="detail drawer" aria-label="Access point details">
      <div className="insp-head">
        <div className="ap-tile">
          <WifiIcon className="icon" />
        </div>
        <div style={{ minWidth: 0 }}>
          <h3>{n.ssid ?? hiddenName}</h3>
          <p className="mono muted">{n.bssid ?? 'Address hidden'}</p>
          <p style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {mine && <span className="chip connected">Connected</span>}
            <span className={`quality ${quality(n.rssi).tone}`}>{quality(n.rssi).label}</span>
          </p>
        </div>
        <button className="icon-btn insp-close" aria-label="Close access point details" onClick={onClose}>
          <X className="icon" />
        </button>
      </div>
      <div className="insp-body">
        <div className="section-title">Note</div>
        <NoteBox n={n} note={note} onNote={onNote} />

        <div className="section-title">Signal · last 10 min</div>
        {n.samples.length > 1 ? (
          <SignalHistory points={n.samples} label={`Signal of ${n.ssid ?? 'this access point'} over the last 10 minutes`} width={328} height={170} />
        ) : (
          <p className="muted" style={{ fontSize: 12.5 }}>
            The history fills in with each scan.
          </p>
        )}

        <div className="section-title">Access point</div>
        <ApFacts n={n} options={options} hiddenName={hiddenName} now={now} />
      </div>
    </aside>
  );
}

/** The channel of an access point, with its band, its width and whether it needs radar detection. */
function ChannelRow({ n }: { n: SeenNetwork }) {
  return (
    <>
      <dt>Channel</dt>
      <dd>
        {n.channel?.number ?? '—'}
        <span className="muted">
          {' '}
          · {bandLabel(n.channel?.band)}
          {n.channel?.width ? ` · ${n.channel.width} MHz` : ''}
          {n.channel && isDfs(n.channel.number, n.channel.band ?? '5') ? ' · DFS' : ''}
        </span>
      </dd>
    </>
  );
}

/** Everything read about an access point. */
function ApFacts({ n, options, hiddenName, now }: { n: SeenNetwork; options: WifiOptions; hiddenName: string; now: number }) {
  return (
    <dl className="kv">
      <dt>Network</dt>
      <dd>{n.ssid ? <Copyable value={n.ssid} label="network name" /> : <span className="muted">{hiddenName}</span>}</dd>
      <dt>BSSID</dt>
      <dd>{n.bssid ? <Copyable value={n.bssid} label="BSSID" mono /> : <span className="muted">Hidden</span>}</dd>
      <dt>Vendor</dt>
      <dd>{n.vendor ?? <span className="muted">Unknown</span>}</dd>
      <dt>Signal</dt>
      <dd>
        {n.rssi} dBm <span className="muted">· {signalPercent(n.rssi, options)}%</span>
      </dd>
      <dt>Noise</dt>
      <dd>{n.noise ? `${n.noise} dBm · SNR ${n.rssi - n.noise} dB` : <span className="muted">Not reported</span>}</dd>
      <ChannelRow n={n} />
      <dt>Security</dt>
      <dd>{n.security.length ? n.security.join(', ') : <span className="muted">Not reported</span>}</dd>
      <dt>Mode</dt>
      <dd>{n.phy.length ? `802.11${modeLabel(n.phy)}` : <span className="muted">Not reported</span>}</dd>
      <dt>Standard</dt>
      <dd>{generationLabel(n.generation, n.channel?.band)}</dd>
      <dt>First seen</dt>
      <dd>{new Date(n.firstSeen).toLocaleTimeString()}</dd>
      <dt>Last seen</dt>
      <dd>
        {new Date(n.lastSeen).toLocaleTimeString()} <span className="muted">· {ago(n.lastSeen, now)}</span>
      </dd>
    </dl>
  );
}

/** The note on an access point: saved when the box is left or Enter is pressed. It needs the address of the access point. */
function NoteBox({ n, note, onNote }: { n: SeenNetwork; note: string; onNote: (text: string) => void }) {
  const [draft, setDraft] = useState(note);
  useEffect(() => setDraft(note), [n.key, note]);
  const save = () => draft.trim() !== note && onNote(draft.trim());
  if (!n.bssid) {
    return (
      <p className="muted" style={{ fontSize: 12.5 }}>
        Notes need the access point address, which appears once Location access is allowed.
      </p>
    );
  }
  return (
    <textarea
      className="note-input"
      rows={2}
      value={draft}
      maxLength={200}
      placeholder="Add a note, e.g. where this access point is"
      aria-label="Note for this access point"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          save();
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
    />
  );
}

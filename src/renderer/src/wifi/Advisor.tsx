/** The channel advisor: the clearest channel of a band, and how crowded each channel worth moving to is. */
import type { WifiConnection } from '@shared/types';
import { channelName, describe, maxScore, type Advice } from '@shared/wifi/channels';

/** The headline of the advice: the channel to consider, or that the clearest one is the one in use. */
function headline(advice: Advice): string {
  const blocks = advice.width > 20 && advice.band !== '2.4';
  if (advice.current && advice.current !== advice.best) return `Consider ${blocks ? 'channels' : 'channel'} ${channelName(advice, advice.best)}`;
  return `${blocks ? 'Channels' : 'Channel'} ${channelName(advice, advice.best)} ${blocks ? 'are' : 'is'} the clearest`;
}

const barClass = (advice: Advice, channel: number, best: string, current: string) => (channel === advice.best ? best : channel === advice.current ? current : '');

/** One bar per channel, as tall as the airtime other networks use on it, on a logarithmic scale. */
function AdviceBars({ advice }: { advice: Advice }) {
  return (
    <div className="advice-bars">
      <div className="cong" style={{ gridTemplateColumns: `repeat(${advice.rows.length}, 1fr)` }}>
        {advice.rows.map((r) => (
          <div
            key={r.channel}
            className={barClass(advice, r.channel, 'best-bar', 'current-bar')}
            style={{ height: `${10 + (Math.log10(1 + r.score) / Math.log10(1 + maxScore(advice))) * 90}%` }}
            title={`Channel ${r.label}: ${r.count} ${r.count === 1 ? 'network' : 'networks'}${r.strongest ? `, strongest ${r.strongest} dBm` : ''}`}
          />
        ))}
      </div>
      <div className="cong-labels" style={{ gridTemplateColumns: `repeat(${advice.rows.length}, 1fr)` }}>
        {advice.rows.map((r) => (
          <span key={r.channel} className={barClass(advice, r.channel, 'best', 'current')}>
            {r.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Advisor({ advice, own }: { advice: Advice; own?: WifiConnection }) {
  return (
    <div className="advice">
      <div className="advice-text">
        <div className="best">
          <div className="num">{advice.best}</div>
          <div>
            <b>{headline(advice)}</b>
            <div className="muted" style={{ fontSize: 12 }}>
              {describe(advice)}
            </div>
          </div>
        </div>
        <p className="advice-note">
          {advice.current ? (
            <>
              You are on channel <b>{own?.channel?.number}</b>
              {advice.width > 20 ? ` (${channelName(advice, advice.current)}, ${advice.width} MHz)` : ''}.{' '}
            </>
          ) : null}
          Change the channel in your router or access point settings.
        </p>
      </div>
      <AdviceBars advice={advice} />
    </div>
  );
}

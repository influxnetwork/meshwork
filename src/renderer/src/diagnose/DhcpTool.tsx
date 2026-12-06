/** The DHCP servers test: every server that offers an address on this network, and where each is plugged in when the switches can tell. */
import { useMemo, useState } from 'react';
import { MapPin, Play } from 'lucide-react';
import type { DhcpCheckResult, DhcpOfferResult } from '@shared/diagnose';
import type { Asset } from '@shared/types';
import { cleanError, useStore } from '../store';
import { displayName } from '../ui';
import { LocateNote, ServerPort } from './DhcpParts';

const lease = (s?: number) => (s === undefined ? '—' : s >= 86400 ? `${Math.round(s / 86400)} d` : s >= 3600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 60)} min`);

/** Map node of a located server: its inventory entry, or the address the switches learned. */
function mapNode(assets: Record<string, Asset>, o: DhcpOfferResult): { networkId: string; id: string } | undefined {
  const loc = o.location;
  if (!loc?.where) return undefined;
  const mac = loc.mac?.toLowerCase();
  const mine = Object.values(assets).filter((a) => a.networkId === loc.networkId);
  const asset = (mac ? mine.find((a) => a.mac?.toLowerCase() === mac) : undefined) ?? (loc.nodeId ? mine.find((a) => a.ip === o.server) : undefined);
  const id = asset?.id ?? loc.nodeId ?? (mac ? `mac:${mac}` : undefined);
  return id ? { networkId: loc.networkId, id } : undefined;
}

/** The device a server is: one of the inventory, else its maker, else what is known of why it cannot be told. */
function ServerDevice({ o, known }: { o: DhcpOfferResult; known?: Asset }) {
  const mac = o.mac ?? o.location?.mac;
  return (
    <td>
              {known ? (
                displayName(known)
              ) : o.vendor ? (
                o.vendor
              ) : o.otherSubnet ? (
                <span className="muted" title="Its address is outside this computer's subnet, so its MAC address cannot be read from here.">
                  Different subnet
                </span>
              ) : (
                <span className="muted">Unknown</span>
              )}
      {mac && <div className="mono muted">{mac}</div>}
    </td>
  );
}

/** One server that answered. `known` is the device of the inventory at its address or at its relay's; `located` adds the column of the switch port. */
function OfferRow({ o, known, located }: { o: DhcpOfferResult; known?: Asset; located: boolean }) {
  const assets = useStore((s) => s.assets);
  const showOnMap = useStore((s) => s.showOnMap);
  const node = mapNode(assets, o);
  return (
    <tr>
      <td className="mono">
        {o.server}
        {o.from !== o.server && <div className="muted">via relay {o.from}</div>}
      </td>
      <ServerDevice o={o} known={known} />
      <td className="mono">{o.offered}</td>
      <td className="mono">{o.router ?? '—'}</td>
      <td className="mono">{o.dns.length ? o.dns.join(', ') : '—'}</td>
      <td className="num">{lease(o.leaseSeconds)}</td>
      {located && (
        <td>
          <ServerPort offer={o} />
          {node && (
            <button className="btn sm dg-map-btn" onClick={() => showOnMap(node.networkId, node.id)}>
              <MapPin className="icon" /> Show on map
            </button>
          )}
        </td>
      )}
    </tr>
  );
}

/** What the number of servers that answered means. */
function ServersVerdict({ n, listenedMs }: { n: number; listenedMs: number }) {
  return (
    <div className={`dg-verdict ${n === 1 ? 'ok' : n === 0 ? 'fail' : 'warn'}`} role="status">
      <span className={`dg-dot ${n === 1 ? 'ok' : n === 0 ? 'fail' : 'warn'}`} />
      <span>
        {n === 1 ? (
          <>
            <b>One DHCP server.</b> No rogue DHCP answered on this VLAN.
          </>
        ) : n === 0 ? (
          <>
            <b>No DHCP server answered</b> in {listenedMs / 1000} seconds. Devices that join this network will not get an address unless they are set by hand.
          </>
        ) : (
          <>
            <b>{n} DHCP servers answered: possible rogue DHCP.</b> Only one should answer. Compare the gateway and DNS each one offers to tell which is unauthorized; it is often a home router or a device plugged in by mistake. Unplug it or turn its DHCP off.
          </>
        )}
      </span>
    </div>
  );
}

/** What a test that ran found: the servers, the answer, and what to do next. */
function Servers({ result }: { result: DhcpCheckResult }) {
  const platform = useStore((s) => s.info?.platform);
  const assets = useStore((s) => s.assets);
  const byIp = useMemo(() => new Map(Object.values(assets).map((a) => [a.ip, a])), [assets]);
  const n = result.offers.length;
  const located = result.offers.some((o) => o.location);
  return (
    <>
      {n > 0 && (
        <table className="data-table">
          <thead>
            <tr>
              <th>Server</th>
              <th>Device</th>
              <th>Offers</th>
              <th>Gateway</th>
              <th>DNS</th>
              <th className="num">Lease</th>
              {located && <th>Switch port</th>}
            </tr>
          </thead>
          <tbody>
            {result.offers.map((o) => (
              <OfferRow key={o.server} o={o} known={byIp.get(o.server) ?? byIp.get(o.from)} located={located} />
            ))}
          </tbody>
        </table>
      )}
      {result.mode === 'relay' && (
        <p className="dg-hint muted">
          Found in relay mode, because this computer&apos;s DHCP client holds the usual port. Home routers that ignore relayed requests may not appear.
        </p>
      )}
      <ServersVerdict n={n} listenedMs={result.listenedMs} />
      {n === 0 && platform === 'win32' && (
        <p className="dg-hint muted">
          If Windows asked whether Meshwork may use networks and the answer was Cancel, the replies are blocked. Allow Meshwork in Windows Security → Firewall &amp; network protection → Allow an app through firewall, then run the test again.
        </p>
      )}
      {n > 1 && <LocateNote locate={result.locate} />}
    </>
  );
}

export function DhcpTool() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DhcpCheckResult>();

  const run = async () => {
    setBusy(true);
    try {
      const r = await window.api.diagnose.dhcp();
      setResult(r);
      // The switches were read again: reload the inventory, which shows what the reading tells, so "Show on map" finds the device.
      if (r.locate) await useStore.getState().load();
    } catch (err) {
      setResult({ offers: [], listenedMs: 0, mode: 'direct', error: cleanError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel dg-panel">
      <div className="panel-h">
        DHCP servers <span className="beta-tag" title="Beta: results may change between versions.">Beta</span>
        <span className="sub">Rogue DHCP detection: sends a DHCP Discover on this VLAN, lists every server that answers with an offer, and never takes a lease.</span>
        <div className="right">
          <button className="btn primary" disabled={busy} onClick={() => void run()}>
            <Play className="icon" /> {busy ? 'Listening…' : result ? 'Run again' : 'Find servers'}
          </button>
        </div>
      </div>
      {result?.error && <p className="dg-error" style={{ marginTop: 12 }}>{result.error}</p>}
      {result && !result.error ? (
        <Servers result={result} />
      ) : (
        !result && (
          <p className="dg-hint muted">
            Explains devices that get an odd address or lose internet at random. Run it on the network being diagnosed; it listens for five seconds. When the network has been scanned and its managed switches are set up with SNMP in Map, it also shows which switch port an extra server is plugged into.
          </p>
        )
      )}
    </section>
  );
}

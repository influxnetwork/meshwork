/** Where a DHCP server was found on the managed switches, and what to do when that could not be told. */
import type { DhcpCheckResult, DhcpOfferResult } from '@shared/diagnose';
import { useStore } from '../store';

/** Where a server was found on the managed switches. */
export function ServerPort({ offer }: { offer: DhcpOfferResult }) {
  const loc = offer.location;
  if (!loc) return <span className="muted">—</span>;
  if (!loc.mac && !loc.where) {
    return loc.unknownCount ? (
      <span className="muted" title="Its MAC address could not be read, and several unknown devices are on the switches, so Meshwork does not guess which one it is.">
        Not pinned down: {loc.unknownCount} unknown devices
      </span>
    ) : (
      <span className="muted" title="Its MAC address could not be read, and no unknown device was seen on the switches.">
        Not seen on the switches
      </span>
    );
  }
  const w = loc.where;
  if (!w) return <span className="muted">Not seen on the managed switches</span>;
  return (
    <div>
      <b>{w.switchName ?? w.switchIp}</b> · <span className="mono">{w.port}</span>
      {w.portAlias && <span className="muted"> ({w.portAlias})</span>}
      {w.gatewayPort && <div className="muted">This port leads to the gateway: the server is plugged into the gateway itself or a switch next to it</div>}
      {w.unmanaged && <div className="muted">Behind an unmanaged switch on this port</div>}
      {w.beyond && <div className="muted">Past this port, behind a switch without SNMP</div>}
      {loc.confidence === 'announced' && <div className="muted">It announced itself on this port (LLDP or CDP)</div>}
      {loc.confidence === 'likely' && <div className="muted">Most likely: the only new device on the switches</div>}
      {loc.confidence === 'recorded' && <div className="muted">Identified by the MAC address an earlier scan found at its address</div>}
    </div>
  );
}

/**
 * What the technician can do to learn where each server is plugged in: scan the network, then let
 * Meshwork read the switches over SNMP. Shown when more than one server answered.
 */
export function LocateNote({ locate }: { locate: DhcpCheckResult['locate'] }) {
  const setView = useStore((s) => s.setView);
  if (!locate || locate.status === 'done') return null;
  const steps =
    locate.status === 'no-scan' ? (
      <>
        <li>
          Scan this network in <b>Discover</b>, so Meshwork knows its devices.
        </li>
        <li>
          In <b>Map</b>, choose <b>Set up SNMP community…</b> and enter the read-only community configured on the switches.
        </li>
        <li>Run this test again.</li>
      </>
    ) : locate.status === 'no-snmp' ? (
      <>
        <li>
          In <b>Map</b>, choose <b>Set up SNMP community…</b> and enter the read-only community configured on the switches.
        </li>
        <li>Run this test again.</li>
      </>
    ) : null;
  return (
    <div className="dg-locate">
      {steps ? (
        <>
          <p>
            <b>Find which switch port each server is plugged into.</b> Meshwork can ask the network&apos;s managed switches where each server is connected. To do that:
          </p>
          <ol>{steps}</ol>
          <p className="muted">Without managed switches, the list above still shows every server; you will need to trace its cable by hand.</p>
          <button className="btn sm" onClick={() => setView(locate.status === 'no-scan' ? 'discover' : 'map')}>
            {locate.status === 'no-scan' ? 'Open Discover' : 'Open Map'}
          </button>
        </>
      ) : locate.status === 'no-table' ? (
        <>
          <p>
            <b>The servers could not be placed on a port.</b> {locate.gear?.join(', ') || 'The network gear'} answered over SNMP, but does not share which device is
            plugged into which port (its MAC address table).
          </p>
          <p className="muted">
            Port location needs a managed switch that shares that table over SNMP; most managed switches do. Routers and firewalls with built-in ports often do not.
            Until then, trace each server&apos;s cable by hand.
          </p>
        </>
      ) : (
        <p className="muted">
          {locate.status === 'no-answer'
            ? 'No switch answered with the SNMP community saved for this network, so the servers could not be placed on a port. Check the community in Map, and that SNMP is turned on in the switches.'
            : `The switches could not be read, so the servers could not be placed on a port: ${locate.error ?? 'unknown error'}`}
        </p>
      )}
    </div>
  );
}

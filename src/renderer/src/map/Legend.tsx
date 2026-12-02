/** The legend of the map, floating over the canvas: only the kinds of link the map has are explained. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MapEdge, Topology } from '../map-model';
import type { Sections } from './SidePanel';

export function Legend({ sections, toggleSection, topo, vlanColor, redundantShown }: Sections & { topo: Topology; vlanColor: (id: number) => string; redundantShown: MapEdge[] }) {
  return (
    <div className={`map-legend-float${sections.legend ? ' open' : ''}`}>
      <button
        className="map-legend-h"
        aria-expanded={!!sections.legend}
        aria-controls="map-legend-body"
        onClick={() => toggleSection('legend')}
        title={
          topo.confirmed
            ? 'Devices sit on the switch port where their address was learned. Devices no switch has seen stay with the gateway.'
            : 'Links are drawn from what each device is. Read the network devices over SNMP to draw the real cabling and ports.'
        }
      >
        {sections.legend ? <ChevronLeft className="icon" /> : <ChevronRight className="icon" />}
        <span>Legend</span>
      </button>
      {sections.legend && (
        <div className="map-legend" id="map-legend-body">
          <span title="A cable a switch reported">
            <i className="line" /> Switch link
          </span>
          <span title="Powered over Ethernet">
            <i className="line poe" /> PoE
          </span>
          {topo.vlans?.some((v) => v.id !== 1) && (
            <>
              <span title="A port in one VLAN, drawn in that VLAN's colour">
                <i className="line vlan" style={{ borderTopColor: vlanColor(topo.vlans.find((v) => v.id !== 1)?.id ?? 1) }} /> VLAN
              </span>
              <span title="A port carrying several VLANs">
                <i className="line trunk" /> Trunk
              </span>
              <span title="Untagged (U) and tagged (T) VLANs on the port">
                <code className="map-legend-tag">U1 T10</code> Untagged / tagged
              </span>
            </>
          )}
          <span title="A link drawn from what each device is, not reported by a switch">
            <i className="line inferred" /> Assumed
          </span>
          {[...topo.edges, ...(topo.peers ?? [])].some((e) => e.tunnel) ? (
            <span title="A link that runs over a tunnel between two routers">
              <i className="line tunnel" /> Tunnel
            </span>
          ) : null}
          {redundantShown.length ? (
            <span title="A link that closes a ring">
              <i className="line redundant" /> Redundant
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

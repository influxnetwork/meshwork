/** The VLAN section of the side panel: the VLANs of the network, each with its ports and devices; picking one shows it on the map. */
import type { Dispatch, SetStateAction } from 'react';
import type { GearSnapshot } from '@shared/types';
import { isPhysicalPort, type ConnectionRow, type Topology } from '../map-model';
import { MapSection } from './MapSection';
import type { Sections } from './SidePanel';

/** What the VLAN section shows and acts on. */
interface VlanProps extends Sections {
  topo: Topology;
  vlanFilter?: number;
  setVlanFilter: Dispatch<SetStateAction<number | undefined>>;
  gear: GearSnapshot | null;
  connections: ConnectionRow[];
  vlanColor: (id: number) => string;
}

export function VlanSection({ sections, toggleSection, topo, vlanFilter, setVlanFilter, gear, connections, vlanColor }: VlanProps) {
  return (
    <>
      {topo.vlans?.length ? (
        <MapSection id="vlans" title="VLANs" count={topo.vlans.length} open={sections} onToggle={toggleSection}>
          <ul className="vlan-list" aria-label="VLANs">
            <li>
              <button className={`vlan-row${vlanFilter === undefined ? ' active' : ''}`} onClick={() => setVlanFilter(undefined)}>
                <i className="vlan-swatch all" />
                <span className="vlan-text">
                  <b>All VLANs</b>
                </span>
              </button>
            </li>
            {topo.vlans.map((v) => {
              const ports = (gear?.devices ?? []).reduce(
                (n, d) => n + d.interfaces.filter((i) => isPhysicalPort(i.name) && (i.pvid === v.id || i.tagged?.includes(v.id))).length,
                0,
              );
              // Counted over every device, not only those drawn in the current view.
              const devices = connections.filter((r) => r.vlan === v.id).length;
              return (
                <li key={v.id}>
                  <button
                    className={`vlan-row${vlanFilter === v.id ? ' active' : ''}`}
                    aria-pressed={vlanFilter === v.id}
                    title={vlanFilter === v.id ? 'Show every VLAN' : `Show only VLAN ${v.id} on the map`}
                    onClick={() => setVlanFilter((f) => (f === v.id ? undefined : v.id))}
                  >
                    <i className="vlan-swatch" style={{ background: vlanColor(v.id) }} />
                    <span className="vlan-text">
                      <b>
                        VLAN {v.id}
                        {v.name && <span className="vlan-name"> · {v.name}</span>}
                      </b>
                      <span>
                        {ports} {ports === 1 ? 'port' : 'ports'} · {devices} {devices === 1 ? 'device' : 'devices'}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </MapSection>
      ) : null}
    </>
  );
}

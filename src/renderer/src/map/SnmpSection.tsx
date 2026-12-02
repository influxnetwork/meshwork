/** The SNMP section of the side panel: the community, the reading and the devices read. */
import { RefreshCw } from 'lucide-react';
import type { GearSnapshot, SnmpSettings } from '@shared/types';
import { DeviceTile, relativeTime } from '../ui';
import { gearRole, isPhysicalPort, type Topology } from '../map-model';
import { MapSection } from './MapSection';
import type { ViewPrefs } from './prefs';
import type { Sections } from './SidePanel';

/** What the SNMP section shows and acts on. */
interface SnmpProps extends Sections {
  gear: GearSnapshot | null;
  snmp: SnmpSettings;
  readGear: () => Promise<void>;
  reading: boolean;
  setSetupOpen: (open: boolean) => void;
  prefs: ViewPrefs;
  updatePrefs: (patch: Partial<ViewPrefs>) => void;
  /** Node that draws a device read over SNMP. */
  gearNodeId: (ip: string) => string | undefined;
  topo: Topology;
  /** The node the map was last centred on. */
  focused?: string;
  focusNode: (id: string) => void;
}

export function SnmpSection({ sections, toggleSection, gear, snmp, readGear, reading, setSetupOpen, prefs, updatePrefs, gearNodeId, topo, focused, focusNode }: SnmpProps) {
  return (
    <MapSection
      id="snmp"
      title="SNMP community"
      count={gear?.devices.length || undefined}
      open={sections}
      onToggle={toggleSection}
    >
      {snmp.configured ? (
        <>
          <p className="map-hint" style={{ marginTop: 0 }}>
            {gear ? (gear.devices.length ? `Read ${relativeTime(gear.collectedAt)}` : 'No device answered this community.') : 'Not read yet.'}
          </p>
          <div className="map-row">
            <button className="btn sm primary" onClick={() => void readGear()} disabled={reading}>
              <RefreshCw className={`icon${reading ? ' spin' : ''}`} /> {reading ? 'Reading…' : gear ? 'Read again' : 'Read devices'}
            </button>
            <button className="btn sm" onClick={() => setSetupOpen(true)}>
              Change…
            </button>
          </div>
          {gear?.devices.length ? (
            <>
              <label className="map-check">
                <input type="checkbox" checked={prefs.live} onChange={(e) => updatePrefs({ live: e.target.checked })} /> Live traffic on links
              </label>
              <ul className="gear-list" aria-label="Devices read over SNMP">
                {gear.devices.map((d) => {
                  const nodeId = gearNodeId(d.ip);
                  const ports = d.interfaces.filter((i) => isPhysicalPort(i.name));
                  const up = ports.filter((i) => i.up).length;
                  const role = gearRole(d, !!nodeId && topo.nodes.find((n) => n.id === nodeId)?.kind === 'gateway');
                  return (
                    <li key={d.ip}>
                      <button
                        className={`gear-row${focused === nodeId ? ' active' : ''}`}
                        onClick={() => nodeId && focusNode(nodeId)}
                        disabled={!nodeId}
                        title={d.sysDescr ? `${d.sysDescr}\nShow on the map` : 'Show on the map'}
                      >
                        <DeviceTile type={role.startsWith('Switch') ? 'switch' : 'router'} size="sm" as={d.forwarding ? 'routing' : undefined} />
                        <span className="gear-text">
                          <b>{d.sysName ?? d.ip}</b>
                          <span>
                            {d.ip} · {role}
                          </span>
                          <span>
                            {ports.length ? `${up}/${ports.length} ports up` : `${d.interfaces.filter((i) => i.up).length} interfaces up`}
                            {d.poe?.usedW !== undefined ? ` · ${d.poe.usedW}${d.poe.budgetW ? `/${d.poe.budgetW}` : ''} W PoE` : ''}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <>
          <p className="map-hint" style={{ marginTop: 0 }}>
            Read the devices that answer SNMP (routers, switches, access points…) to draw the real links, ports and PoE.
          </p>
          <div className="map-row">
            <button className="btn sm primary" onClick={() => setSetupOpen(true)}>
              Set up SNMP community…
            </button>
          </div>
        </>
      )}
    </MapSection>
  );
}

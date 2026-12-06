/** The SNMP section of the side panel: the reading, the devices read and the way to the network's credentials. */
import { RefreshCw } from 'lucide-react';
import type { GearSnapshot, SnmpSettings } from '@shared/types';
import { DeviceTile, relativeTime } from '../ui';
import { unreadGear, type UnreadGear } from '@shared/unread-gear';
import { gearRole, gearTile, isPhysicalPort, type Topology } from '../map-model';
import { MapSection } from './MapSection';
import type { ViewPrefs } from './prefs';
import type { Sections } from './SidePanel';

/** What the SNMP section shows and acts on. */
interface SnmpProps extends Sections {
  gear: GearSnapshot | null;
  snmp: SnmpSettings;
  /** The devices that were asked and did not answer. */
  silent: UnreadGear[];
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

/** The network equipment at the addresses `asked` that gave no answer although the read devices heard it. */
export function silentGear(gear: GearSnapshot | null, asked: ReadonlySet<string>): UnreadGear[] {
  return gear ? unreadGear(gear.devices, asked) : [];
}

/** The names of the devices that gave no answer, or the address of one that announced no name. */
export const silentNames = (silent: UnreadGear[]): string => silent.map((d) => d.name ?? d.ip).join(', ');

export function SnmpSection({ sections, toggleSection, gear, snmp, silent, readGear, reading, setSetupOpen, prefs, updatePrefs, gearNodeId, topo, focused, focusNode }: SnmpProps) {
  return (
    <MapSection
      id="snmp"
      title="SNMP"
      count={gear?.devices.length || undefined}
      open={sections}
      onToggle={toggleSection}
    >
      {snmp.configured ? (
        <>
          <p className="map-hint" style={{ marginTop: 0 }}>
            {gear ? (gear.devices.length ? `Read ${relativeTime(gear.collectedAt)}` : 'No device answered the credentials of this network.') : 'Not read yet.'}
          </p>
          {silent.length > 0 && (
            <p className="map-hint cred-unanswered" role="status" title={`${silentNames(silent)}. They may answer another credential.`}>
              {silent.length === 1 ? '1 device did not answer.' : `${silent.length} devices did not answer.`}
            </p>
          )}
          <div className="map-row">
            <button className="btn sm primary" onClick={() => void readGear()} disabled={reading}>
              <RefreshCw className={`icon${reading ? ' spin' : ''}`} /> {reading ? 'Reading…' : gear ? 'Read again' : 'Read devices'}
            </button>
            <button className="btn sm" onClick={() => setSetupOpen(true)}>
              Credentials…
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
                        <DeviceTile type={gearTile(role)} size="sm" as={d.forwarding ? 'routing' : undefined} />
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
              Set up SNMP…
            </button>
          </div>
        </>
      )}
    </MapSection>
  );
}

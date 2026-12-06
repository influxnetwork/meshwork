import { Fragment } from 'react';
import { parseDeviceModel } from '@shared/model';
import type { DeviceType } from '@shared/types';
import type { SharedGateway } from '../map-model';
import { Copyable } from '../ui';

/** "read over SNMP" or "announced over LLDP / CDP": where the facts about a device came from. */
export function gearVia(source: GearFacts['source']): string {
  return source === 'snmp' ? 'read over SNMP' : `announced over ${source.toUpperCase()}`;
}

/** What a device says about itself over SNMP, LLDP or CDP, shown in the drawer when the map knows it. */
export interface GearFacts {
  name?: string;
  /** Type the map gives the device (a switch read over SNMP, an access point that announced itself). */
  type?: DeviceType;
  description?: string;
  /** The identity (sysObjectID) the device gave over SNMP. */
  identity?: string;
  source: 'snmp' | 'lldp' | 'cdp';
  /** Gateway addresses the device shares with other routers and holds. */
  gateways?: SharedGateway[];
}

/** Model, firmware, announced name and full description from SNMP, LLDP or CDP. */
export function GearRows({ gear }: { gear: GearFacts }) {
  const { model, firmware } = parseDeviceModel(gear.description);
  const via = gearVia(gear.source);
  return (
    <>
      {gear.description !== undefined && (
        <>
          <dt>Model</dt>
          <dd>{model ? <Copyable value={model} label="model" /> : <span className="muted">Not reported</span>}</dd>
        </>
      )}
      {firmware && (
        <>
          <dt>Firmware</dt>
          <dd>
            <Copyable value={firmware} label="firmware" mono />
          </dd>
        </>
      )}
      {gear.name && (
        <>
          <dt>Device name</dt>
          <dd>
            <Copyable value={gear.name} label="device name" /> <span className="muted">· {via}</span>
          </dd>
        </>
      )}
      {gear.gateways?.map((g) => (
        <Fragment key={g.ip}>
          <dt>Shared gateway</dt>
          <dd title={g.active ? 'The last reading shows this device answering for the address.' : 'Which of the routers answers for the address was not read.'}>
            <Copyable value={g.ip} label="gateway address" mono />{' '}
            <span className="muted">
              · {g.protocol}
              {g.vlan !== undefined ? ` · VLAN ${g.vlan}` : ''} · {g.network}
              {g.active ? ' · active' : ''}
            </span>
          </dd>
        </Fragment>
      ))}
      {gear.description && (
        <>
          <dt>Description</dt>
          <dd className="gear-descr" title={gear.description}>
            {gear.description}
          </dd>
        </>
      )}
    </>
  );
}

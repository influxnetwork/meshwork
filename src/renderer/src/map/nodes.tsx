/** The nodes of the map canvas: a device card, a device inside a group, a way out of the network and a group of devices. */
import { createPortal } from 'react-dom';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertTriangle, ArrowUpFromLine, ChevronDown, ChevronRight, Globe, MapPin, Network as NetworkIcon, Search, Wifi, Zap } from 'lucide-react';
import type { Asset, DeviceType } from '@shared/types';
import { RouterIcon } from '../icons';
import { DeviceTile, displayName } from '../ui';
import { gatewayLine, type SharedGateway } from '../map-model';
import { FLOW_MIN_BPS } from './constants';
import { formatRate } from './format';
import { AnchoredTip, GatewaysTip, useTipAt } from './tips';
import type { DeviceData, ExitData, GroupData } from './types';

const hidden = { opacity: 0 };

/** Marks the computer the map is drawn from. */
function YouBadge() {
  return (
    <span className="map-you" title="You are here: this is the computer running Netroom. The map is drawn from what it can reach.">
      <MapPin className="icon" aria-hidden /> You are here
    </span>
  );
}

/** The dot on a device that has risks. */
function RiskDot({ asset }: { asset?: Asset }) {
  return asset?.risks.length ? <span className="map-risk" title={`${asset.risks.length} ${asset.risks.length === 1 ? 'risk' : 'risks'}`} /> : null;
}

function MonitorBadge({ data }: { data: DeviceData }) {
  const monitored = data.zabbix;
  if (!monitored) return null;
  if (monitored.unavailable) return <span className="map-monitor down" title="Zabbix reports this host as unavailable">Down</span>;
  if (monitored.problems) return <span className="map-monitor problem" title={`${monitored.problems} current Zabbix ${monitored.problems === 1 ? 'problem' : 'problems'}`}>!{monitored.problems}</span>;
  return null;
}

/** The line under the name of a card: its address and vendor, as the view asks. */
function cardSub(data: DeviceData): string {
  const a = data.asset;
  return [data.showIp ? (a?.ip ?? data.ip) : undefined, data.showVendor && a?.vendor && a.vendor !== 'Private address' ? a.vendor : undefined].filter(Boolean).join(' · ');
}

const unnamed = (data: DeviceData) => (data.gateway || data.gateways?.length ? 'Gateway' : 'Unknown device');

/** The name on a card. Names announced over SNMP or LLDP win over a bare address. */
function cardName(data: DeviceData): string {
  const a = data.asset;
  const known = a ? displayName(a) : undefined;
  const announced = (data.managed || data.announced) && data.label;
  return announced || a?.hostname || (known && known !== a?.ip ? known : (data.label ?? known ?? unnamed(data)));
}

/** The type of the device on a card. A type the device announced over LLDP beats the scan's guess. */
function cardType(data: DeviceData): DeviceType | undefined {
  const a = data.asset;
  return (data.announced || data.typeRead) && data.deviceType && data.deviceType !== 'unknown' ? data.deviceType : a?.type && a.type !== 'unknown' ? a.type : data.deviceType;
}

const cardClasses = (data: DeviceData, selected?: boolean) =>
  `map-node device${data.gateway ? ' gateway' : ''}${data.routes?.length ? ' routes' : ''}${data.gateways?.length ? ' shared' : ''}${data.self ? ' self' : ''}${selected ? ' selected' : ''}`;

/** The mark of a loop on the card of its switch; the loop is told while the pointer or the keyboard is on the mark. */
function LoopMark({ loop }: { loop: string }) {
  const [loopTipAt, loopProps] = useTipAt<HTMLSpanElement>();
  return (
    <>
      <span className="map-loop-mark" role="note" aria-label={loop} {...loopProps}>
        <AlertTriangle className="icon" aria-hidden /> Loop
      </span>
      {loopTipAt
        ? createPortal(
            <AnchoredTip at={loopTipAt} title="Loop on this switch">
              <span className="map-port-tip-text">{loop.replace(/^Loop: /, '')}</span>
            </AnchoredTip>,
            document.body,
          )
        : null}
    </>
  );
}

/** The picture on a card: a network, the type of the device, or a router when the type is not known. */
function CardGlyph({ data, type }: { data: DeviceData; type?: DeviceType }) {
  if (data.network) {
    return (
      <div className="map-glyph net">
        <NetworkIcon className="icon" />
      </div>
    );
  }
  if (type) return <DeviceTile type={type} size="sm" as={data.segment ? 'segment' : data.routes?.length ? 'routing' : undefined} />;
  return (
    <div className="map-glyph">
      <RouterIcon className="icon" />
    </div>
  );
}

/** The VLANs a router routes, each a button that shows that VLAN on the map. */
function RouteButtons({ data }: { data: DeviceData }) {
  if (!data.routes?.length) return null;
  return (
    <div className="map-routes" aria-label="VLANs this router routes">
      <span>VLAN</span>
      {data.routes.map((r) => (
        <button
          key={r.vlan}
          className={`map-route nodrag${data.shownVlan === r.vlan ? ' on' : ''}`}
          style={{ '--vlan': r.color } as React.CSSProperties}
          title={`VLAN ${r.vlan} · ${r.network} on ${r.port}. Show this VLAN on the map.`}
          aria-pressed={data.shownVlan === r.vlan}
          onClick={(e) => {
            e.stopPropagation();
            data.onVlan?.(r.vlan);
          }}
        >
          {r.vlan}
        </button>
      ))}
    </div>
  );
}

/** The line of gateway addresses a router shares; it shows their detail while the pointer or the keyboard is on it. */
function SharedGateways({ gateways }: { gateways: SharedGateway[] }) {
  const [sharedAt, sharedProps] = useTipAt<HTMLSpanElement>();
  return (
    <>
      <span className="map-shared" {...sharedProps}>
        {gatewayLine(gateways)}
      </span>
      {sharedAt ? createPortal(<GatewaysTip at={sharedAt} gateways={gateways} />, document.body) : null}
    </>
  );
}

export function DeviceNode({ data, selected }: NodeProps<Node<DeviceData>>) {
  const sub = cardSub(data);
  const name = cardName(data);
  return (
    <div className={cardClasses(data, selected)} title={data.detail}>
      <Handle type="target" position={Position.Top} style={hidden} isConnectable={false} />
      {data.managed && <span className="map-managed">SNMP</span>}
      {data.loop && <LoopMark loop={data.loop} />}
      {data.self && <YouBadge />}
      <CardGlyph data={data} type={cardType(data)} />
      <div className="map-text">
        <b title={name}>{name}</b>
        {sub && sub !== name && <span title={sub}>{sub}</span>}
        <RouteButtons data={data} />
        {data.gateways?.length ? <SharedGateways gateways={data.gateways} /> : null}
      </div>
      <RiskDot asset={data.asset} />
      <MonitorBadge data={data} />
      <Handle type="source" position={Position.Bottom} style={hidden} isConnectable={false} />
    </div>
  );
}

/** Shown on devices behind an access point, where live traffic cannot pulse. */
const WIRELESS_NOTE = 'Connected through this access point, usually over Wi-Fi. Switches only measure the access point’s port, so this device’s own traffic is not shown.';

/** The line under the name of a device in a group. Addresses a switch learned that are not in the inventory show their manufacturer and MAC. */
function memberSub(data: DeviceData): string {
  const a = data.asset;
  return a ? [data.showIp ? a.ip : undefined, data.showVendor && a.vendor && a.vendor !== 'Private address' ? a.vendor : undefined].filter(Boolean).join(' · ') : (data.detail ?? '');
}

const memberName = (data: DeviceData, a?: Asset) => (data.announced && data.label) || a?.hostname || (a ? displayName(a) : (data.label ?? 'Unknown device'));

/** The type of a device in a group. Announced over LLDP, or a virtual machine by its network card: that beats the scan's guess. */
function memberType(data: DeviceData): DeviceType {
  const a = data.asset;
  const firm = (data.announced || data.deviceType === 'vm') && data.deviceType && data.deviceType !== 'unknown';
  return firm ? (data.deviceType as DeviceType) : a?.type && a.type !== 'unknown' ? a.type : (data.deviceType ?? 'unknown');
}

/** The switch port a device was learned on, with its PoE, its VLAN and, in its hover text, its traffic. */
function PortBadge({ data }: { data: DeviceData }) {
  const rate = data.rate ?? 0;
  const active = rate >= FLOW_MIN_BPS;
  return (
    <span
      className={`map-port-badge${data.poe ? ' poe' : ''}${active ? ' active' : ''}`}
      title={`Switch port ${data.port}${data.poeWatts ? ` · ${data.poeWatts} W PoE` : data.poe ? ' · PoE' : ''}${active ? ` · ${formatRate(rate)}` : ''}`}
    >
      {data.poe && <Zap className="icon" />}
      {data.port}
      {data.poeWatts ? ` · ${data.poeWatts} W` : ''}
      {data.vlan ? <span className="map-vlan-tag" style={{ color: data.vlanColor }}> · V{data.vlan}</span> : null}
    </span>
  );
}

/** A device inside a group container: a compact card. */
export function MemberNode({ data, selected }: NodeProps<Node<DeviceData>>) {
  const a = data.asset;
  const sub = memberSub(data);
  const name = memberName(data, a);
  return (
    <div className={`map-member${selected ? ' selected' : ''}${a ? '' : ' learned'}${data.self ? ' self' : ''}`} title={a ? undefined : 'Seen by a switch; not in the inventory yet'}>
      {data.self && <YouBadge />}
      <DeviceTile type={memberType(data)} size="sm" />
      <div className="map-text">
        <b title={name}>{name}</b>
        {sub && sub !== name && <span title={sub}>{sub}</span>}
      </div>
      {data.port && <PortBadge data={data} />}
      {!data.port && data.wireless && (
        <span className="map-port-badge wireless" title={WIRELESS_NOTE} aria-label={WIRELESS_NOTE}>
          <Wifi className="icon" />
        </span>
      )}
      <RiskDot asset={a} />
      <MonitorBadge data={data} />
    </div>
  );
}

/** A way out of the network: the internet, or the next hop that was not read ("Upstream"). */
export function InternetNode({ data }: NodeProps<Node<ExitData>>) {
  const upstream = !!data.label;
  return (
    <div className={`map-node internet${upstream ? ' upstream' : ''}`} title={data.detail}>
      <div className="map-glyph">{upstream ? <ArrowUpFromLine className="icon" /> : <Globe className="icon" />}</div>
      <div className="map-text">
        <b>{data.label ?? 'Internet'}</b>
        {data.via && <span title={`Next hop of the default route: ${data.via}`}>via {data.via}</span>}
      </div>
      {data.scan && (
        <button
          className="map-exit-scan nodrag"
          disabled={data.scan.busy}
          title={`${data.via} was not scanned. Scan ${data.scan.cidr} to find out what it is.`}
          aria-label={`Scan ${data.scan.cidr}`}
          onClick={(e) => {
            e.stopPropagation();
            data.scan?.run();
          }}
        >
          <Search className="icon" aria-hidden />
        </button>
      )}
      <Handle type="source" position={Position.Bottom} style={hidden} isConnectable={false} />
    </div>
  );
}

export function GroupNode({ data }: NodeProps<Node<GroupData>>) {
  return (
    <div className={`map-node group${data.collapsed ? ' collapsed' : ''}`}>
      <Handle type="target" position={Position.Top} style={hidden} isConnectable={false} />
      {/* The header moves the whole container; the chevron shows or hides its devices. */}
      <div className="map-group-head" title="Drag to move this group">
        <button
          className="map-group-toggle nodrag"
          onClick={data.onToggle}
          aria-expanded={!data.collapsed}
          aria-label={`${data.collapsed ? 'Show' : 'Hide'} ${data.label}`}
          title={data.collapsed ? 'Show these devices' : 'Hide these devices'}
        >
          {data.collapsed ? <ChevronRight className="icon" /> : <ChevronDown className="icon" />}
        </button>
        <span className="map-group-label">{data.label}</span>
        <span className="map-count">{data.count}</span>
      </div>
      <Handle type="source" position={Position.Bottom} style={hidden} isConnectable={false} />
    </div>
  );
}

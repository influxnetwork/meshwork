/** The map of one network's inventory: assumed from device roles when no managed device was read, else drawn stage by stage from what the managed devices report. */
import { withSharedAddresses } from '../../shared-address';
import { asScanned } from '../../told-by-reading';
import type { Asset, DeviceType, GearDevice, GearSnapshot, Network } from '../../types';
import { inCidr } from '../../net/ipv4';
import { byIp } from '../addresses';
import { bankSiblings } from './bank';
import { markSelf } from './self';
import { INFRASTRUCTURE, INFRA_ORDER } from '../classify';
import { findGateway, gatewayFromGear } from '../gateway';
import { type MapNode, type Topology, INTERNET_ID, GATEWAY_ID, type TopologyOptions } from '../types';
import { mergeBundles } from './bundles';
import { completeCableEnds } from './cable-ends';
import { newCabling } from './cables';
import { Builder, assetMember, type Draft } from './draft';
import { placeEndDevices } from './end-devices';
import { extraLinks } from './extra-links';
import { holderOfAddress, assemble } from './finalise';
import { gearIndex } from './gear-index';
import { drawManagedNodes } from './managed-nodes';
import { drawNeighbours } from './neighbours';
import { drawRoutedNetworks } from './routed-networks';
import { drawSegmentsAbove } from './segments-above';
import { joinSilentSwitches } from './silent-switches';
import { type GearInput, indexSources } from './sources';
import { walkTrees } from './tree-walk';
import { besideRouter, placeUnseen } from './unseen';
import { drawWaysOut } from './ways-out';

export function buildTopology(
  network: Pick<Network, 'gatewayMac' | 'gatewayIp'> & Partial<Pick<Network, 'cidr'>>,
  listed: Asset[],
  options: TopologyOptions,
  gear?: GearSnapshot | null,
): Topology {
  // The map reads the devices' own words from the reading itself: it starts from what the scan found.
  const assets = listed.map(asScanned);
  const b = new Builder(options);
  b.node({ id: INTERNET_ID, kind: 'internet' });
  const devices = gear?.devices.length ? listingSharedAddresses(gear.devices, assets) : undefined;
  // A scan of a remote network does not know its gateway; managed devices do.
  if (!network.gatewayIp && devices) network = { ...network, gatewayIp: gatewayFromGear(devices, network.cidr) };
  const gateway = findGateway(network, assets);
  const gatewayNode = gateway?.id ?? GATEWAY_ID;
  b.node(gateway ? { id: gateway.id, kind: 'gateway', assetId: gateway.id } : { id: GATEWAY_ID, kind: 'gateway', ip: network.gatewayIp });
  b.link({ source: INTERNET_ID, target: gatewayNode, inferred: true });

  const rest = assets.filter((a) => a.id !== gateway?.id);
  const typeOf = typeReader(assets);
  if (devices) {
    const drawn = withGear(b, { devices, network, gateway, gatewayNode, rest });
    // This computer, like any device on the network a router's way out passes, goes beside that
    // router; elsewhere it is held by the router of its network.
    const holderOf = (ip: string) => drawn.besideOf(ip) ?? drawn.holderOf(ip);
    return bankSiblings(markSelf(drawn.topology, assets, options.self, holderOf), typeOf, options.collapsed);
  }

  drawAssumed(b, rest, gatewayNode);
  const inNetwork = (ip: string) => (network.cidr ?? '').split(',').some((c) => inCidr(ip, c.trim()));
  return bankSiblings(markSelf({ nodes: b.nodes, edges: b.edges, confirmed: false }, assets, options.self, (ip) => (inNetwork(ip) ? gatewayNode : undefined)), typeOf, options.collapsed);
}

/**
 * The managed devices with every address several routers share listed by one of them before
 * anything is drawn: it is then one more address of that router, like the ones a router reports
 * itself.
 */
function listingSharedAddresses(devices: GearDevice[], assets: Asset[]): GearDevice[] {
  const macs = new Map<string, string>();
  for (const d of devices) for (const e of d.arp ?? []) if (!macs.has(e.ip)) macs.set(e.ip, e.mac.toLowerCase());
  for (const a of assets) if (a.mac) macs.set(a.ip, a.mac.toLowerCase());
  return withSharedAddresses(devices, macs);
}

/** What kind of device a node is: what it announced or was read to be, else what the scan made of it. */
function typeReader(assets: Asset[]): (n: MapNode) => DeviceType {
  const assetById = new Map(assets.map((a) => [a.id, a]));
  return (n) => {
    const a = n.assetId ? assetById.get(n.assetId) : undefined;
    return (n.announced || n.typeRead) && n.deviceType && n.deviceType !== 'unknown' ? n.deviceType : a && a.type !== 'unknown' ? a.type : (n.deviceType ?? 'unknown');
  };
}

/** With no managed device read, links are assumed from device roles: network gear under the gateway, every other device grouped under it. */
function drawAssumed(b: Builder, rest: Asset[], gatewayNode: string): void {
  const gearAssets = rest
    .filter((a) => INFRASTRUCTURE.includes(a.type))
    .sort((x, y) => (INFRA_ORDER[x.type] ?? 9) - (INFRA_ORDER[y.type] ?? 9) || byIp(x, y));
  for (const a of gearAssets) {
    b.node({ id: a.id, kind: 'device', assetId: a.id });
    b.link({ source: gatewayNode, target: a.id, inferred: true });
  }
  b.groups(
    gatewayNode,
    rest.filter((a) => !INFRASTRUCTURE.includes(a.type)).map((a) => assetMember(a)),
    true,
    false,
  );
}

/**
 * The map of a network with managed devices: the cables between network gear as the devices
 * announced or learned them, and every other device on the port where a switch learned it.
 * Each stage reads what the earlier ones found and draws into the same draft, in this order.
 */
function withGear(b: Builder, input: GearInput): { topology: Topology; holderOf: (ip: string) => string | undefined; besideOf: (ip: string) => string | undefined } {
  const sources = indexSources(input);
  const draft: Draft = { b, placed: new Set(), cabling: newCabling(), gearPorts: new Set() };
  const gear = gearIndex(sources, drawManagedNodes(sources, draft));
  const ways = drawWaysOut(gear, draft);
  const heard = drawNeighbours({ ...gear, ...ways }, draft);
  const known = { ...gear, ...ways, ...heard };
  completeCableEnds(known, draft);
  const inferredBehind = joinSilentSwitches(known, draft);
  if (inferredBehind.size) {
    known.behind = new Map([...known.behind, ...inferredBehind]);
  }
  const netNodes = drawRoutedNetworks(known, draft);
  mergeBundles(known, draft.cabling);
  const tree = walkTrees(known, draft);
  const extra = extraLinks({ ...known, ...tree, netNodes }, draft.cabling);
  placeEndDevices(known, draft);
  const besideOf = (ip: string) => besideRouter(known, b, ip);
  placeUnseen({ ...known, besideOf }, draft);
  drawSegmentsAbove(known, b);
  const topology = assemble({ ...known, ...extra, redundant: [...extra.redundant, ...heard.loopLinks] }, b);
  return { topology, holderOf: (ip) => holderOfAddress(known, b, ip), besideOf };
}

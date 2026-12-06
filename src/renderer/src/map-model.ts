/**
 * Network map model: turns one network's inventory into a tree (internet → gateway → network
 * gear → devices) and lays it out top-down. Without switch data, links are assumed from device
 * roles. With a reading of the network's managed switches (LLDP neighbours, learned MAC addresses,
 * PoE), links follow the real ports and each device is placed on the port where it was learned.
 */
export { type MapNodeKind, type Category, type RoutedVlan, type SharedGateway, type MapNode, type MapEdge, type Topology, INTERNET_ID, GATEWAY_ID, type TopologyOptions, SELF_ID } from '@shared/topology/types';
export { ipKey, cidrOf, isPrivateIp, isPrivateMac } from '@shared/topology/addresses';
export { CATEGORIES, categoryOf, groupId, gearRole, gearTile, neighbourType } from '@shared/topology/classify';
export { isPhysicalPort, shortPort, summarizePorts } from '@shared/topology/ports';
export { vlanOfInterface, vlanLabel } from '@shared/topology/vlan';
export { gatewayLine, findGateway, gatewayFromGear } from '@shared/topology/gateway';
export { type NodeFacts, type ConnectionRow, connectionRows, CONNECTION_COLUMNS, connectionCells } from '@shared/topology/connections';
export { type MapSearchEntry, searchMap } from '@shared/topology/search';
export { BANK_MIN, bankSiblings } from '@shared/topology/build/bank';
export { type Side, type Box, type Attachment, facingSide } from '@shared/topology/routing/geometry';
export { attachLinks } from '@shared/topology/routing/attach';
export { type Size, NODE_SIZE, ROUTES_ROW, GATEWAY_ROW, MEMBER_SIZE, GROUP_HEADER, WRAP_MIN, type Positions, type Layout, memberColumns, layoutTree } from '@shared/topology/layout/tree';
export { type Point, type LabelSize, type CableLabels, placeCableLabels } from '@shared/topology/labels/place';
export { buildTopology } from '@shared/topology/build/build-topology';

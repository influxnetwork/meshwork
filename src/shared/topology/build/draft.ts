/** What the stages of the map builder draw into: the nodes and links so far, the cables between gear, and which devices already have a place. */
import type { Asset, DeviceType } from '../../types';
import { ipKey } from '../addresses';
import { CATEGORIES, categoryOf, groupId } from '../classify';
import { summarizePorts } from '../ports';
import { type MapNode, type MapEdge, type TopologyOptions } from '../types';
import type { Cabling } from './cables';

export class Builder {
  nodes: MapNode[] = [];
  edges: MapEdge[] = [];
  private ids = new Set<string>();

  constructor(private options: TopologyOptions) {}

  node(n: MapNode) {
    if (this.ids.has(n.id)) return;
    this.ids.add(n.id);
    this.nodes.push(n);
  }

  has(id: string) {
    return this.ids.has(id);
  }

  link(e: Omit<MapEdge, 'id'>) {
    this.edges.push({ id: `${e.source}->${e.target}`, ...e });
  }

  /** Removes the links that leave `source`. */
  unlink(source: string) {
    this.edges = this.edges.filter((e) => e.source !== source);
  }

  /** Adds `members` under `parent` as category groups (containers). */
  groups(parent: string, members: Member[], inferred: boolean, scoped: boolean | string) {
    if (!this.options.clients || !members.length) return;
    for (const c of CATEGORIES) {
      const list = members
        .filter((m) => categoryOf(m.type) === c.id)
        .sort((x, y) => ipKey(x.ip ?? '') - ipKey(y.ip ?? '') || x.id.localeCompare(y.id));
      if (!list.length) continue;
      const id = groupId(c.id, typeof scoped === 'string' ? scoped : scoped ? parent : undefined);
      const collapsed = this.options.collapsed.has(id);
      this.node({ id, kind: 'group', category: c.id, count: list.length, collapsed });
      // The cable to a group on a switch names the switch ports its devices are on.
      const ports = list.map((m) => m.node.port).filter((x): x is string => !!x);
      const measured = list.map((m) => m.node.traffic).filter((t): t is { ip: string; ifIndex: number } => !!t);
      this.link({
        source: parent,
        target: id,
        inferred,
        sourcePort: ports.length ? summarizePorts(ports, 2) : undefined,
        sourcePortsAll: ports.length > 2 ? summarizePorts(ports, Infinity) : undefined,
        trafficPorts: measured.length ? measured : undefined,
      });
      if (collapsed) continue;
      for (const m of list) this.node({ id: m.id, kind: 'device', category: c.id, parent: id, ...m.node });
    }
  }
}

/** A device to place in a group: an inventory asset, or an address a switch learned. */
export interface Member {
  id: string;
  type: DeviceType;
  ip?: string;
  node: Partial<MapNode>;
}

export const assetMember = (a: Asset, extra: Partial<MapNode> = {}): Member => ({ id: a.id, type: a.type, ip: a.ip, node: { assetId: a.id, ...extra } });

/** What the stages draw into: the map so far, and which inventory devices have a place on it. */
export interface Draft {
  b: Builder;
  /** Ids of the inventory devices already drawn, or known not to be devices. */
  placed: Set<string>;
  cabling: Cabling;
  /** "ip|ifIndex" of the ports that lead to other gear. */
  gearPorts: Set<string>;
}

/** This computer on the map, when the scan did not find it. */
import type { Asset } from '../../types';
import { type Topology, SELF_ID } from '../types';

/**
 * Marks this computer on the map: its own card when the scan found it and it is drawn; otherwise a
 * card of its own under the node that holds its network (`holderOf`), as an assumed link. Nothing
 * is added when no node holds any of its addresses.
 */
export function markSelf(t: Topology, assets: Asset[], self: string[] | undefined, holderOf: (ip: string) => string | undefined): Topology {
  if (!self?.length) return t;
  const mine = assets.find((a) => self.includes(a.ip));
  const card = mine && t.nodes.find((n) => n.assetId === mine.id);
  if (card) {
    card.self = true;
    return t;
  }
  for (const ip of self) {
    const holder = holderOf(ip);
    if (!holder || !t.nodes.some((n) => n.id === holder)) continue;
    t.nodes.push({ id: SELF_ID, kind: 'device', label: 'This computer', ip, deviceType: 'laptop', self: true, assetId: mine?.id });
    t.edges.push({ id: `${holder}->${SELF_ID}`, source: holder, target: SELF_ID, inferred: true });
    return t;
  }
  return t;
}

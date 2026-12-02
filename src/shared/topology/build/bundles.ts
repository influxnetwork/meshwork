/** Map builder stage: the cables of a link bundle merged into one. */
import type { GearInterface } from '../../types';
import { shortPort } from '../ports';
import type { Cable, CableEnd, Cabling } from './cables';
import type { GearIndex } from './gear-index';

/** The bundle interface that a node's port belongs to, or is. */
type BundleOf = (node: string, i?: GearInterface) => GearInterface | undefined;

/**
 * Merges the cables of each link bundle into one cable on the bundle interface, keeping the ports
 * for its label. The cables of a link bundle are one link: cables between the same two devices
 * whose port at either end belongs to the same bundle, or is the bundle itself, become one cable
 * on the bundle interface, which is where spanning tree and traffic are read.
 */
export function mergeBundles(known: Pick<GearIndex, 'iface' | 'gearOf'>, cabling: Cabling): void {
  const { cables, between } = cabling;
  const bundleOf: BundleOf = (node, i) => bundleInterface(known, node, i);
  const merged = new Set<Cable>();
  for (const [pair, list] of between) {
    for (const group of groupByBundle(list, bundleOf)) {
      const kept = group[0] as Cable;
      const ends = [kept.a, kept.b].map((node) => bundleEnd(group, node, bundleOf));
      const cablesIn = Math.max(...ends.map((e) => e.members?.length ?? 0), 1);
      // A lone cable on a lone member port stays the cable it is.
      if (group.length < 2 && cablesIn < 2) continue;
      kept.ends.set(kept.a, ends[0] as CableEnd);
      kept.ends.set(kept.b, ends[1] as CableEnd);
      kept.bundled = cablesIn;
      for (const c of group.slice(1)) merged.add(c);
      between.set(pair, (between.get(pair) ?? []).filter((c) => c === kept || !group.includes(c)));
    }
  }
  if (merged.size) for (const [k, v] of cables) if (merged.has(v)) cables.delete(k);
}

/** The bundle interface a port belongs to, the port itself when it is one, else nothing. */
function bundleInterface(known: Pick<GearIndex, 'iface' | 'gearOf'>, node: string, i?: GearInterface): GearInterface | undefined {
  const d = known.gearOf.get(node);
  if (!d || !i) return undefined;
  if (i.memberOf !== undefined) return known.iface(d, i.memberOf);
  return d.interfaces.some((x) => x.memberOf === i.ifIndex) ? i : undefined;
}

/**
 * The cables between two devices that are on a bundle, by bundle. Cables go together when they
 * share the bundle at one end and name no other bundle at the other.
 */
function groupByBundle(list: Cable[], bundleOf: BundleOf): Cable[][] {
  const groups: { at: [number | undefined, number | undefined]; cables: Cable[] }[] = [];
  for (const c of list) {
    const at = [c.a, c.b].map((n) => bundleOf(n, c.ends.get(n)?.iface)?.ifIndex) as [number | undefined, number | undefined];
    if (at[0] === undefined && at[1] === undefined) continue;
    const agrees = (g: (typeof groups)[number], k: 0 | 1) => at[k] === undefined || g.at[k] === undefined || g.at[k] === at[k];
    const group = groups.find((g) => agrees(g, 0) && agrees(g, 1) && ((at[0] !== undefined && g.at[0] === at[0]) || (at[1] !== undefined && g.at[1] === at[1])));
    if (group) {
      group.cables.push(c);
      group.at = [group.at[0] ?? at[0], group.at[1] ?? at[1]];
    } else groups.push({ at, cables: [c] });
  }
  return groups.map((g) => g.cables);
}

/** One end of the cable a bundle becomes: the bundle interface as its port, and the ports of its cables as members. */
function bundleEnd(group: Cable[], node: string, bundleOf: BundleOf): CableEnd {
  const all = group.map((c) => c.ends.get(node)).filter((e) => !!e);
  const whole = all.map((e) => bundleOf(node, e.iface)).find((x) => !!x);
  const members = [...new Set(all.filter((e) => e.iface?.memberOf !== undefined || (!whole && e.port)).map((e) => shortPort(e.iface?.name ?? e.port ?? '')))].filter(Boolean).sort();
  const first = all[0] ?? {};
  return { ...first, port: whole?.name ?? first.port, iface: whole ?? first.iface, ip: all.find((e) => e.ip)?.ip, routes: all.find((e) => e.routes)?.routes, members: members.length ? members : undefined };
}

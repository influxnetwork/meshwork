/** Search over what a map shows: by name, address, vendor or port. */

/** A device on the map as the search box sees it. */
export interface MapSearchEntry {
  id: string;
  name: string;
  ip?: string;
  mac?: string;
  vendor?: string;
  /** Where it is plugged in, e.g. "Gi1/0/12". */
  port?: string;
}

/** What was typed, ready to compare: trimmed and in lower case, and as hex digits when it can be part of a MAC address. */
interface Query {
  q: string;
  qHex: string;
  /** True for text made only of hex digits and MAC separators, long enough to be part of an address. */
  macLike: boolean;
}

/** The hex digits of a text, in lower case. */
const hexOnly = (s: string) => s.toLowerCase().replace(/[^0-9a-f]/g, '');

/**
 * Devices matching a typed name, IP address, MAC address (any separator: aa:bb, aa-bb, aabb.cc) or
 * vendor. Exact address matches come first, then those starting with the text, then the rest.
 */
export function searchMap(entries: MapSearchEntry[], query: string, limit = 8): MapSearchEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const qHex = hexOnly(q);
  const typed: Query = { q, qHex, macLike: qHex.length >= 4 && /^[0-9a-f:.\-\s]+$/.test(q) };
  return entries
    .map((e) => ({ e, s: score(e, typed) }))
    .filter((x) => x.s >= 0)
    .sort((x, y) => x.s - y.s || x.e.name.localeCompare(y.e.name))
    .slice(0, limit)
    .map((x) => x.e);
}

/**
 * How well a device matches, lowest first: 0 an address that is the text, 1 an address starting
 * with it, 2 a name starting with it, 3 an address containing it, 4 a name or vendor containing
 * it or a port that is it; -1 when nothing matches.
 */
function score(e: MapSearchEntry, typed: Query): number {
  const address = addressScore(e, typed);
  if (address === 0 || address === 1) return address;
  if (e.name.toLowerCase().startsWith(typed.q)) return 2;
  if (address === 3) return 3;
  return matchesText(e, typed.q) ? 4 : -1;
}

/** How well the addresses of a device match: 0 exactly, 1 from their start, 3 somewhere inside, -1 not at all. */
function addressScore(e: MapSearchEntry, typed: Query): number {
  const { q, qHex, macLike } = typed;
  const mac = e.mac ? hexOnly(e.mac) : '';
  const ip = e.ip ?? '';
  if (ip === q || (macLike && mac === qHex)) return 0;
  if (ip.startsWith(q) || (macLike && mac.startsWith(qHex))) return 1;
  if (ip.includes(q) || (macLike && mac.includes(qHex))) return 3;
  return -1;
}

/** True when the name or the vendor of a device contains the text, or its port is the text. */
function matchesText(e: MapSearchEntry, q: string): boolean {
  return e.name.toLowerCase().includes(q) || !!e.vendor?.toLowerCase().includes(q) || e.port?.toLowerCase() === q;
}

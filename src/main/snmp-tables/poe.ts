/** Power over Ethernet: the ports delivering power, the watts of each when published, and the power budget. */
import { OID } from './oids';
import type { Ports } from './ports';
import { column, num, suffix } from './values';
import type { GearWalks } from './walks';

/** Marks the ports that deliver power and returns the budget and the power in use, in watts. */
export function readPoe(w: GearWalks, { byIndex, bridge, bridgePorts }: Ports): { budget?: number; used?: number } {
  const poePortToIf = (port: number) => (byIndex.has(port) ? port : (bridge.get(port) ?? bridge.get(bridgePorts[port - 1] ?? -1)));
  for (const [k, v] of column(w.pethPortDetection, OID.pethPortDetection)) {
    const iface = byIndex.get(poePortToIf(Number(k.split('.').at(-1))) ?? -1);
    if (iface) iface.poe = num(v) === 3;
  }
  for (const vb of w.poePortMilliwatts) {
    const idx = suffix(vb.oid, OID.poePortMilliwattsSb) ?? suffix(vb.oid, OID.poePortMilliwattsCisco);
    const mw = num(vb.value);
    const iface = idx ? byIndex.get(poePortToIf(idx.at(-1) ?? -1) ?? -1) : undefined;
    if (iface && mw && mw > 0) {
      iface.poeWatts = Math.round(mw / 100) / 10;
      iface.poe = true;
    }
  }
  const main = column(w.pethMain, OID.pethMain);
  return { budget: num(main.get('2.1')), used: num(main.get('4.1')) };
}

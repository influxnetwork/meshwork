/** VLANs as the map names them: the one an interface name carries and the label of a port's VLANs. */

/** VLAN number of a router subinterface or VLAN interface named like "igc1.60", "eth0.100", "vlan20" or "Vl20". */
export function vlanOfInterface(name?: string): number | undefined {
  const m = name ? /(?:\.|^vl(?:an)?\s?)(\d{1,4})$/i.exec(name) : null;
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 4094 ? n : undefined;
}

/** True for the name of a VLAN interface of a switch that routes, like "vlan20" or "Vl20". */
export const isVlanInterface = (name?: string) => /^vl(an)?\s?\d+$/i.test(name ?? '');

/**
 * Cable label for the VLANs a port carries, in switch notation: "U10" for an access port,
 * "U1 T10,20,99" for a trunk (untagged, then tagged). Runs of three or more tagged VLANs become a
 * range ("T10-13"). A port only on the default VLAN 1 gets no label.
 */
export function vlanLabel(vlan?: { pvid?: number; tagged?: number[] }): string | undefined {
  const tagged = [...new Set(vlan?.tagged ?? [])].filter((v) => v !== vlan?.pvid).sort((a, b) => a - b);
  if (!tagged.length) return vlan?.pvid !== undefined && vlan.pvid !== 1 ? `U${vlan.pvid}` : undefined;
  const parts: string[] = [];
  for (let i = 0; i < tagged.length; ) {
    let j = i;
    while (j + 1 < tagged.length && tagged[j + 1] === tagged[j]! + 1) j++;
    if (j - i >= 2) parts.push(`${tagged[i]}-${tagged[j]}`);
    else parts.push(...tagged.slice(i, j + 1).map(String));
    i = j + 1;
  }
  return [vlan?.pvid !== undefined ? `U${vlan.pvid}` : undefined, `T${parts.join(',')}`].filter(Boolean).join(' ');
}

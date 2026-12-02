/** Names of interfaces: which are physical ports or tunnels, their short form, and a list of them in few words. */

const PHYSICAL_PORT = /^(gi|fa|te|xe|ge|et|eth|port|mvneta|igc|igb|em|ix|en|lan|wan)[\w/.-]*\d$|^(Port|GigabitEthernet|FastEthernet|TenGigabitEthernet)\s?[\d/]+$|^\d+\/\d+\/\d+$/i;

/**
 * True for a physical port name: the usual prefixes ("gi24", "igc0", "Ethernet0/3"), and
 * member/slot/port numbers ("1/1/28"). VLAN subinterfaces ("igc0.10", "Gi0/0.20") are not ports.
 */
export function isPhysicalPort(name: string): boolean {
  return PHYSICAL_PORT.test(name) && !/\.\d+$/.test(name);
}

/** Interface names of VPN and other tunnels. */
export const TUNNEL = /^(tun|tu\d|tap|wg|ovpn|ipsec|enc|gif|gre|tailscale|zt|ppp|l2tp)/i;

/** Usual short forms of long interface names ("gigabitEthernet 1/0/43" → "Gi1/0/43"). */
const PORT_SHORT: [RegExp, string][] = [
  [/\bhundredgig(?:abit)?e(?:thernet)?\s*/gi, 'Hu'],
  [/\bfortygig(?:abit)?e(?:thernet)?\s*/gi, 'Fo'],
  [/\btwentyfivegig(?:abit)?e(?:thernet)?\s*/gi, 'Twe'],
  [/\bten-?gig(?:abit)?e(?:thernet)?\s*/gi, 'Te'],
  [/\bgigabit-?ethernet\s*/gi, 'Gi'],
  [/\bfast-?ethernet\s*/gi, 'Fa'],
  [/\bport-?channel\s*/gi, 'Po'],
  [/\bethernet\s*(?=\d)/gi, 'Eth'],
];

export function shortPort(name: string): string {
  return PORT_SHORT.reduce((s, [re, short]) => s.replace(re, short), name);
}

/** Splits a port name into its text and trailing number, e.g. "gi15" → ["gi", 15]. */
function portParts(name: string): [string, number] | undefined {
  const m = /^(.*?)(\d+)$/.exec(name);
  return m ? [m[1] as string, Number(m[2])] : undefined;
}

/**
 * A short list of port names: consecutive ports joined into ranges ("gi13–gi15"), in natural
 * order, and anything beyond the first few counted ("+3").
 */
export function summarizePorts(names: string[], max = 4): string {
  const unique = [...new Set(names)].sort((a, b) => {
    const pa = portParts(a);
    const pb = portParts(b);
    if (pa && pb && pa[0] === pb[0]) return pa[1] - pb[1];
    return a.localeCompare(b);
  });
  const parts: string[] = [];
  for (let i = 0; i < unique.length; i++) {
    const start = unique[i] as string;
    let end = start;
    const sp = portParts(start);
    while (sp && i + 1 < unique.length) {
      const np = portParts(unique[i + 1] as string);
      const ep = portParts(end);
      if (!np || !ep || np[0] !== sp[0] || np[1] !== ep[1] + 1) break;
      end = unique[++i] as string;
    }
    parts.push(end === start ? start : `${start}–${end}`);
  }
  return parts.length > max ? `${parts.slice(0, max).join(', ')} +${parts.length - max}` : parts.join(', ');
}

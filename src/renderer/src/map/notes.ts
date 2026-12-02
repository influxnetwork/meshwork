/** Sentences that tell where a fact shown on the map came from. */
import type { MapNode } from '../map-model';

/** Where the facts about a map device came from: SNMP for managed gear, else the protocol it announced itself over. */
export function gearSource(n: MapNode): 'snmp' | 'lldp' | 'cdp' {
  return n.managed ? 'snmp' : n.announcedVia === 'CDP' ? 'cdp' : 'lldp';
}

/** Where Meshwork learned about a device that is not in the inventory. */
export function nodeNote(n: MapNode): string {
  if (n.kind === 'gateway') return "The network's gateway, taken from this computer's settings or the switches. Scan this network in Discover to add it to the inventory.";
  if (n.id.startsWith('segment:above:')) return 'The switch below heard other devices on the port that leads to the device above. A port is one cable, so something that does not answer SNMP joins them: an unmanaged switch or a hub.';
  if (n.id.startsWith('segment:')) return 'Several devices were learned on one switch port with no managed device behind it: an unmanaged switch, a hub or an access point that does not answer SNMP.';
  if (n.managed) return 'Read over SNMP. Scan this network in Discover to add it to the inventory.';
  if (n.id.startsWith('lldp:')) return `It announced itself to a switch over ${n.announcedVia ?? 'LLDP'} but did not answer the scan. Scan this network in Discover to add it to the inventory.`;
  if (n.id.startsWith('mac:')) return 'A switch learned its MAC address on this port, but it did not answer the scan: it may be off, asleep, firewalled or on another subnet.';
  return 'Drawn from what the switches report. Scan this network in Discover to add it to the inventory.';
}

/** How the community is protected at rest, in the terms of each operating system. */
export function protectionNote(platform?: string): string {
  if (platform === 'darwin') return 'The community is stored encrypted with your Mac’s Keychain.';
  if (platform === 'win32') return 'The community is stored encrypted with Windows data protection, tied to your user account.';
  return 'The community is stored encrypted with your system’s keyring.';
}

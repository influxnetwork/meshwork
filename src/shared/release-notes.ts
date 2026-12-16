/** What changed in each version, newest first. Shown once after the app updates to that version. */
export interface ReleaseNote {
  version: string;
  notes: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.5.25',
    notes: [
      'Netroom adds an orange light and dark theme, plus a network map that shows switch-port and radio-link states and marks unavailable nodes.',
      'Zabbix integration reads hosts, triggers and current problems on request. API tokens are encrypted with the operating system key store and stay in the main process.',
      'SNMP credentials are saved once, under a name, in Settings, and each network is read with the ones chosen for it on the Map. A network whose equipment answers to different communities is read in one go: each device is asked with the one it answered to before, or with all the chosen ones at once. The Map says how many devices did not answer and names them. The community each network already had becomes a credential named after it.',
      'A device read over SNMP is typed by what it says it is, from definitions of devices kept as data, one file per maker: firewalls, access points, switches, printers, cameras, telephones, storage, UPS units, room video devices and displays. An access point or a firewall is no longer drawn as a router or a switch, and a UPS has a type and a Power group of its own. Copy details gives the identity and the description a device gave, the two values a new definition needs.',
      'Network Inventory, the drawer of a device, the CSV export and the report show the type, the system and the name a device tells of itself, read over SNMP or announced to a switch over LLDP or CDP, instead of what the scan alone guessed. After a reading, a read device also gets its MAC address from what it says of itself or what a neighbour announced, when no router table gave it.',
      'A loop on one switch is drawn on the map: a further cable from each of the joined ports to the device heard on them, or to a node for what joins them, marked on the port spanning tree blocks and said to be unblocked when none is. The warning names the blocked port, and its text wraps instead of running across the screen.',
      'Devices behind an access point that answers SNMP but gives no table of learned addresses are drawn behind it, as reached over Wi-Fi, instead of under the gateway or off the map.',
      'Neighbours of switches that write capabilities out as words are typed correctly: a telephone is no longer taken for an access point. The list of all networks scrolls only up and down.',
    ],
  },
  {
    version: '0.5.24',
    notes: [
      'On Windows, the installer and the app are signed by Influx Network LLC, so Windows names a verified publisher when it asks for permission. From this version on, the app on Windows installs an update only when it carries that signature.',
    ],
  },
  {
    version: '0.5.23',
    notes: [
      'Switch port (Beta), a new tool in Diagnose for macOS and Windows: plug the computer’s wired port into a wall socket and it tells which switch and port the cable reaches, with its VLAN, voice VLAN, model, management address and the power on offer. It listens for the LLDP and CDP announcements of the switch, needs administrator rights, and says when other equipment sits in between.',
      'Networks that were not scanned say how many devices the routers already see in them, and those are listed first. When a scan adds devices to the network shown, its switches and routers are read again without asking, so the switches of a management network scanned from that list are drawn on the map at once.',
      'Fit shows the whole drawing, however large the network is.',
      'Devices heard on the port a switch hangs from, together with the device above, are drawn on an unmanaged switch between the two. Two switches that only hear each other through the device between them are no longer joined by a cable.',
      'A gateway that gives no default route is drawn with its way out when it holds a single private network nobody else is on. A link-local address (169.254.0.0/16) on a device that routes is no longer drawn as a network behind it.',
    ],
  },
  {
    version: '0.5.22',
    notes: [
      'Redundant gateways: a router that holds a gateway address it shares with others (HSRP, VRRP, GLBP) says so on its card, with the address, the protocol and whether it answers for it. The shared address is no longer drawn as a device of its own.',
      'Link bundles are drawn as one link, named with the ports it is made of, instead of one redundant link per cable. Switches cabled to two cores stand under both, their cables no longer run over each other, and the label in the middle of a cable stays on its cable.',
      'Switches that announce no neighbours are placed from the addresses they learned, in a row or behind an access switch with two uplinks, instead of all hanging from the gateway. A cable only one end of which heard the other is drawn once. A Wi-Fi extender that rewrites the addresses behind it is drawn under the access point it repeats.',
      'A router that answers on several addresses is one device. Devices on the network a router leaves through are drawn beside it, and a switch heard on that port is drawn above it, where it really is.',
      'More switches are read in full: one that gives no answer at all for the tables it lacks no longer loses its neighbours, VLANs and PoE; one that answers only single requests is read row by row; neighbours announced without a port, or with their address written as text, are placed correctly.',
      'Network equipment has icons of its own: router, switch, switch that routes between its networks, firewall and access point. A switch with a loop says so on its card.',
      'The VLANs of a trunk are shown again beside its port name on the cable; they had gone missing in 0.5.21.',
      'Scanning a routed network again no longer stops with an error when several addresses share a MAC address. A scan pings once more the addresses that stayed silent beside one that answered. When one target makes a scan too large, the message names it.',
    ],
  },
  {
    version: '0.5.21',
    notes: [
      'Cisco neighbours: devices announced over CDP are drawn alongside those announced over LLDP, with their name, address, platform and type. A link whose two ends disagree on native VLAN or duplex raises a warning on the map and a finding in the report.',
      'VLAN labels on cables use switch notation: U10 for an access port, U1 T10,20,99 for a trunk. Cisco switches that publish VLANs only in their own tables now show them, and two cables between the same switches are drawn separately.',
      'The map follows each router’s default route to find the ways out. A network with several sites draws each router with its own internet, side by side and joined by their link or tunnel; a site that leaves through another hangs from it. A firewall or modem that is not managed heads the map when the scan found it, and is named as the upstream next hop when it did not.',
      'A router’s VLAN subinterfaces are shown on their cable and as VLAN chips on the router, instead of as separate networks. Devices with no known switch port stay with the router of their network, and choosing a VLAN highlights the router, cables and devices that belong to it.',
      'Networks the routers hold that were not scanned are listed beside the map with a Scan button, which adds what is found to the same network. The computer running Netroom is marked “You are here”.',
      'The map legend floats over the canvas, and live traffic no longer pauses on ports whose counters refresh at different times.',
      'Deleting a network while a scan was saving devices to it no longer stops the app with an error: the network cannot be deleted until the scan ends.',
    ],
  },
  {
    version: '0.5.20',
    notes: [
      'Loops on the map: a second cable between switches is drawn as a redundant link, dotted, with what spanning tree does on it and which port it blocks. A ring with no blocked port raises a warning.',
      'Managed networks draw more accurately: a router or switch with several addresses appears once, the gateway of a remote network is found more reliably, and more switches report their VLANs, their ports (including names like 1/1/28) and the devices they talk to.',
      'Devices announced over LLDP get their type, such as switch, access point, phone or router, even when their description is not recognised. IP desk phones are recognised as phones.',
      'Live traffic no longer drops to zero between refreshes on switches that update their counters slowly, and a device that stops answering stops showing traffic.',
      'A scan can be removed from Recent scans, keeping its devices and networks. A device counts as new only in the scan that first found it.',
    ],
  },
  {
    version: '0.5.19',
    notes: [
      'Scans now ask devices what they are: services they announce on the network, camera and media discovery, web page titles, certificates and SSH greetings. Many devices that showed as Unknown now get their type, often with the model they report.',
      'A device’s details list the evidence behind its type, and Copy details includes it.',
      'Device types come from fingerprint rules version 2. Every device keeps at least the confidence it had before, and a device that answers badly can no longer slow down or stop a scan.',
    ],
  },
  {
    version: '0.5.18',
    notes: [
      'Diagnose shows the public IPv4 and IPv6 addresses of the network and its internet provider when you run “Network or provider?”, ready to copy. The site visit report includes them.',
      'On the map, devices behind an access point carry a Wi-Fi mark that explains why their own traffic is not shown.',
      'Device types now come from a set of fingerprint rules that Netroom can grow over time. Results are the same as before, and Copy details shows which rules version classified each device.',
    ],
  },
  {
    version: '0.5.17',
    notes: [
      'Stop ends a scan at once, even in the middle of a full port scan.',
      'Scanning all ports is up to three times faster: each device gets a wait that fits how fast it answers, and a device behind a firewall no longer holds up the others.',
      'The progress bar moves with every port checked, and choosing all ports tells you how long it can take.',
    ],
  },
  {
    version: '0.5.16',
    notes: [
      'Smoother map: moving and zooming stay fluid on large maps, and over remote desktop Netroom switches to a lighter drawing mode.',
      'Live traffic reaches groups: the cable to a group moves while a device inside it is busy, and that device’s port badge pulses.',
      'Virtualization hosts: a server running virtual machines (Proxmox, VMware, Hyper-V, KVM and others) shows on its switch port with its virtual machines grouped under it, instead of as an unmanaged segment.',
      'Copy details in a device’s drawer copies everything Netroom knows about it as text, ready for a ticket or your notes.',
      'Fast scans ask again for devices left without a MAC address, and a scan that cannot read MAC addresses no longer splits a network in two or drops the ones already known.',
    ],
  },
  {
    version: '0.5.15',
    notes: [
      'Device details show the type a device announces about itself, and HPE access points are no longer taken for printers.',
      'UniFi gateways and consoles, and other network gear that answers DNS, are recognised as gateways instead of access points.',
      'The “what changed” notice fits the window when it covers several versions.',
    ],
  },
  {
    version: '0.5.14',
    notes: [
      'Map labels no longer cover each other: a port name slides along its cable, or beside it, to stay clear of other cables’ labels.',
      'VLAN counts include every device on the network, also in the infrastructure view, and device names inside groups have more room.',
      'Before the first scan, Netroom asks you to confirm you own the network or are authorised to assess it.',
    ],
  },
  {
    version: '0.5.13',
    notes: [
      'Clearer maps: three or more devices of the same kind on one switch (access points, for example) share one card, and each still shows its port, PoE and VLAN. Long rows of devices split into two staggered rows.',
      'Every device on the map opens its details, including devices only a switch has seen, with where it is plugged in: switch port, VLAN, PoE and the path to the gateway.',
      'Device details show the model and firmware that switches and access points report, and the name they announce.',
      'Links stay solid while live traffic runs, so they are no longer mistaken for assumed links, and port labels stay closer to their device.',
    ],
  },
  {
    version: '0.5.12',
    notes: [
      'Site visit report: export a PDF from Map with your own logo and company name, findings with what to do, the network map, connectivity checks, the device inventory and a sign-off page. Every section is optional.',
      'DHCP servers (beta): when a second server answers, Netroom tells you which switch port it is plugged into and shows it on the map, using the switches read over SNMP.',
      'Map warns about network loops: a switch that hears itself on two ports, with the ports to unplug.',
      'Live ping shows each echo’s time and value when you point at the chart, and Stop now keeps the chart as it is.',
    ],
  },
  {
    version: '0.5.11',
    notes: [
      'New Diagnose module: find out whether a problem is the local network, DNS, the provider or one service, and trace the route to any host.',
      'Diagnose quick tests: live ping, port test, DNS lookup compared with a public server, path MTU and a check for extra DHCP servers.',
      'Modules follow the order of a site visit: Discover, Network Inventory, Map, Diagnose, WiFi (Cmd/Ctrl+1 to 5).',
      'Settings are organised in tabs, and Discover explains what each scan speed trades off.',
    ],
  },
  {
    version: '0.5.10',
    notes: [
      'Exported device lists keep the order shown on screen; exporting from the menu sorts them by IP address.',
      'Maps leave more room under busy switches and routers, so every link runs in its own lane, and the outermost links leave from the sides.',
    ],
  },
  {
    version: '0.5.9',
    notes: ['Updates install in the background: Restart to update reopens Netroom on the new version, with no installer screens.'],
  },
  {
    version: '0.5.8',
    notes: ['After each update, Netroom now shows what changed in the new version.'],
  },
  {
    version: '0.5.7',
    notes: [
      'Netroom checks for new versions and can install them for you. Choose how in Settings → Updates.',
      'The Windows installer shows the licence agreement.',
    ],
  },
];

/** Compares dotted version numbers part by part: negative when a is older, positive when newer. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  const pb = b.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * Notes for the versions after `from` up to and including `to`, newest first. Without `from`
 * (the previous version is unknown) only the notes for `to` are returned.
 */
export function notesSince(from: string | undefined, to: string, all: ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
  return all
    .filter((n) => compareVersions(n.version, to) <= 0 && (from ? compareVersions(n.version, from) > 0 : n.version === to))
    .sort((a, b) => compareVersions(b.version, a.version));
}

# Architecture

How the code is laid out, what each part is for, and where to look when something is wrong. The
rules that keep it this way are checked by `pnpm lint` and `pnpm boundaries`; they are listed in
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Processes and layers

The app runs as three processes that talk only through typed messages.

```
 renderer (React UI)  ──  window.api (preload bridge)  ──  main process  ──  scanner process
        │                                                      │                  │
        └──────────────── src/shared (pure) ───────────────────┴──── src/node ────┘
```

| Folder | Runs in | May import |
|---|---|---|
| `src/shared` | every process | nothing but itself: no Electron, Node or React |
| `src/node` | main and scanner | Node and `src/shared` |
| `src/scanner` | the scanner (a utility process) | `src/node`, `src/shared` |
| `src/main` | the Electron main process | Electron, Node, `src/node`, `src/shared` |
| `src/preload` | the bridge | Electron, `src/shared` |
| `src/renderer` | the window | React, `src/shared`; the system only through `window.api` |

The main process starts the scanner as a process and exchanges events with it; neither imports the
other. Secrets (SNMP communities) stay in the main process, encrypted with the system key store.
Everything the renderer sends is checked in `src/main/ipc/validate.ts` and in each handler before
it is used.

## What each part is for

### `src/shared`: logic with no process in it

| Path | Purpose |
|---|---|
| `types/` | The data the processes exchange, by subject (devices, scans, gear read over SNMP, Wi-Fi…) |
| `ipc/` | The channel names and the shape of the bridge, defined once |
| `net/ipv4.ts` | IPv4 addresses as numbers and as members of networks |
| `topology/` | The map of a network, from the inventory and the SNMP readings (see below) |
| `fingerprint/` | What a device is, from the evidence a scan collected and from what it gives over SNMP; the rules are data in `rules/`, the definitions of devices read over SNMP are data in `definitions/` (one file per maker), read by `catalogue/` |
| `risks.ts` | The risks a device shows from its open ports and its type |
| `gear.ts`, `loops.ts`, `link-mismatch.ts`, `unscanned.ts`, `read-after-scan.ts`, `default-routes.ts`, `rogue.ts` | What is read off the managed devices: one device counted once, loops, links whose ends disagree, networks not scanned, whether a scan left devices to read, ways out, where an address is plugged in |
| `told-by-reading.ts` | The type, system and name the inventory shows for a device, from what it gives over SNMP or announces to a switch, beside what the scan found |
| `wifi/channels.ts` | Wi-Fi channels: the ones a network occupies and how crowded each is |
| `switch-port.ts`, `switch-port/` | Which switch and port a cable reaches: reading LLDP and CDP frames out of a capture, the listening session and the answer |
| `diagnose.ts`, `report.ts`, `device-details.ts`, `model.ts`, `csv.ts` | The wording and the documents made from results |

`topology/` is the largest part:

- `build/` draws the map. `build-topology.ts` runs the stages in order; each stage is one module
  (managed devices, ways out, neighbours heard over LLDP and CDP, cables, routed networks, link
  bundles, the walk into trees, end devices on the ports that learned them, devices no switch
  saw…). A stage takes what it reads as a typed argument and draws into the draft.
- `layout/tree.ts` places the nodes; `routing/` attaches links to the sides of the cards and keeps
  cables apart; `labels/place.ts` places the labels of a cable.
- `connections.ts` and `search.ts` answer where a device is plugged in and which devices match a
  text.

### `src/node`: reaching the system

Probes (ping, TCP, ARP and IPv6 neighbour tables, name lookups), scan targets, port lists, this
computer's interfaces and gateways, the vendor list, and the helpers of the sandboxed build.

### `src/scanner`: the scan

`engine.ts` runs one module per phase from `phases/`: the network a scan belongs to, which
addresses have a device, names, open ports, what each device says it is, classification and
risks. `discovery.ts` and `identify.ts` hold the network-wide queries and the per-device
questions; `worker.ts` is the entry of the process.

### `src/main`: the main process

| Path | Purpose |
|---|---|
| `index.ts` | The window, the menu and the start of everything else |
| `ipc.ts`, `ipc/` | Every handler behind `window.api`, grouped by what it serves |
| `inventory.ts`, `inventory-migrations.ts`, `inventory-rows.ts` | The database of networks, devices, scans and readings; the steps of its schema; its rows |
| `scanner-host.ts` | Starts the scanner process and stores what it finds |
| `snmp.ts`, `snmp-service.ts` | Reading managed devices; the reading of a network and the traffic on its ports |
| `credential-store.ts`, `snmp-credentials.ts`, `snmp-candidates.ts` | The saved SNMP credentials: their storage, the ones chosen for a network, and which to ask each device with |
| `snmp-parse.ts`, `snmp-tables/` | Decoding what was read, one module per table |
| `diagnose.ts`, `diagnose-tools.ts`, `dhcp.ts`, `dhcp-locate.ts` | The steps of the connection check; the ping, port, DNS, MTU and trace tools; DHCP servers and the switch ports they are on |
| `switch-port.ts` | Listening for a switch's announcements on the wired port, behind the system's password prompt |
| `wifi.ts`, `wifi-format.ts`, `vendors.ts`, `vendor-format.ts` | The Wi-Fi survey and the vendor list, each with its parser beside it |
| `updates.ts`, `report.ts`, `licences.ts`, `local-network.ts`, `app-info.ts` | Updates, the PDF report, licence texts, the local network permission, the version |

### `src/renderer/src`: the window

One file per page (`Discover.tsx`, `Inventory.tsx`, `MapView.tsx`, `Diagnose.tsx`, `Wifi.tsx`)
with its parts in a folder of the same name; `device/` is the drawer of one device, used by three
pages. Inside a folder, hooks are named `use-*.ts`, pure functions have plain names, and each
component has its file. `store.ts` holds what the pages share, with its types, its actions and
what each scan event changes in `store-*.ts`; `ui.tsx` holds the small shared components.

## Where to look

| The problem | Start in |
|---|---|
| A device is drawn in the wrong place on the map | `src/shared/topology/build/`: the stage named after what is wrong (`end-devices`, `neighbours`, `tree-walk`, `unseen`…) |
| A link is missing, doubled or of the wrong kind | `build/cables.ts`, `cable-ends.ts`, `bundles.ts`, `extra-links.ts` |
| Cards overlap or a cable crosses a card | `topology/layout/tree.ts`, `topology/routing/` |
| A label covers another | `topology/labels/place.ts`; on screen, `renderer/src/map/LinkEdge.tsx` |
| The map is right but looks wrong | `renderer/src/map/` (`nodes.tsx`, `flow-nodes.ts`, `flow-edges.ts`) |
| A switch reports something the app reads wrongly | `src/main/snmp-tables/`: the module of that table |
| A device is not found, or found late | `src/scanner/phases/liveness.ts`, `src/node/probes.ts` |
| A device has the wrong type | `src/shared/fingerprint/rules/`, then `fingerprint/engine.ts` |
| A device read over SNMP has the wrong type, or is not recognised | its maker's file in `src/shared/fingerprint/definitions/`, then `fingerprint/catalogue/` |
| The inventory shows a type or a name other than the one a device gives | `src/shared/told-by-reading.ts` |
| A port is reported open or closed wrongly | `src/scanner/phases/port-scan.ts` |
| Something the window asks for fails | The handler in `src/main/ipc/`, then the module it calls |
| A number or a sentence is wrong | The page part in `renderer/src/<page>/`, or the wording modules of `src/shared` |

## How a change is shown to be safe

- The maintainers keep the automated tests, outside this repository. They cover `src/shared`,
  the parsers and the decoders; the map has one group of them per behaviour, each describing a
  network in the terms a technician would use, with recorded maps that must not change unless
  the change is meant. Others drive the built app: a scan, the inventory, the settings.
- `pnpm typecheck`, `pnpm lint` and `pnpm boundaries` must pass, with no exception: there is none.

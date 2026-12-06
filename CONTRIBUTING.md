# Contributing to Meshwork

Thank you for helping. Meshwork is a tool for on-site network work, so the most valuable
contributions come from real equipment.

## Reporting a device or switch Meshwork gets wrong

Open an issue and include:

- what Meshwork showed and what the device actually is (make, model, firmware);
- the output of **Copy details** from the device's drawer (remove anything private first:
  names, serial numbers, public addresses);
- for map problems, the switch model and firmware, and which ports are involved.

## Adding a device definition

A device read over SNMP gives an identity (`sysObjectID`) and a description (`sysDescr`). The
definitions in `src/shared/fingerprint/definitions/` say which devices and systems those belong
to. They are data: one JSON file per maker, no code. **Copy details** in the drawer of a device
read over SNMP gives both values, as `Identity over SNMP` and `Description over SNMP`. To add a
device:

1. Find the maker's number in the IANA registry of enterprise numbers. An identity is
   `1.3.6.1.4.1`, then that number, then the maker's own numbers.
2. Open the maker's file, named after the maker in lower case with hyphens (`tp-link.json`). For a
   new maker, create the file with `maker` and `enterprise`, and add one line for it to
   `definitions/index.ts`, in alphabetical order. A system that runs on any hardware has a file
   with no `enterprise`: its definitions have no `identity` and each needs `description.has`.
3. Add a definition:

   ```json
   {
     "id": "access-point",
     "name": "an Example access point",
     "identity": ["7.1"],
     "description": { "has": ["\\baccess point\\b"], "lacks": ["controller"] },
     "type": "ap",
     "system": "ExampleOS",
     "status": "documented",
     "sources": ["IANA enterprise numbers", "EXAMPLE-PRODUCTS-MIB"],
     "examples": [{ "identity": "1.3.6.1.4.1.64512.7.1.4", "description": "Example Access Point 300", "type": "ap", "system": "ExampleOS" }],
     "notClaimed": [{ "identity": "1.3.6.1.4.1.64512.7.1.9", "description": "Example Wireless Controller" }]
   }
   ```

   - `id` is lower-case words joined by hyphens, unique in the file. `name` is shown in the reason
     for the type, after "identified over SNMP as", so it starts with an article.
   - `identity` lists the numbers that follow the maker's number; leave it out when every device
     of the maker is of this kind. `description` holds regular expressions, case ignored: all of
     `has` must be found and none of `lacks`. Keep them short and simple: at most 200 characters,
     no leading `@`, no repeated group that itself repeats. Only the first 512 characters of a
     description are looked at.
   - Give a `type`, a `system` (the name of what the device runs), or both.
   - Many makers use the same numbers for switches, access points and routers. When the numbers
     do not tell the kind, tell it by the description, and when neither does, give only the
     `system`: a wrong type is worse than none.
   - `status` is `confirmed` when you read the values from a device yourself, `documented` when
     they come from the maker's documentation. `sources` says where each fact comes from.
   - `examples` are readings the definition must recognise, each with the `type`, the `system` or
     both it expects. `notClaimed` are readings of other devices, of the same maker above all, it
     must leave alone; a definition that looks at the description needs at least one whose
     identity it accepts, to show that the description is what tells the device apart. Keep the
     model and firmware text as the device gives it and invent host names, serial numbers and
     addresses.
   - No other field is accepted: a misspelt one is reported.
4. Run `pnpm definitions`. It checks every file and every example against all the definitions
   together, so it also shows when a new definition takes a device another one describes.

When two definitions fit a device, one confirmed on a device wins over a documented one. Among
those of one status the winner is the one that fixes more numbers of the identity (the shortest
it lists counts), then the one with more patterns the description must have, then more it must
lack, then the maker's name and the place in the file. The type and the system are settled
separately, so one definition may give the type and another the system.

## Pull requests

1. Open an issue first for anything larger than a small fix, so the approach can be agreed.
2. Keep changes focused; do not reformat code you are not changing.
3. Say how you tried the change. The automated tests are kept by the maintainers, who run them
   on every pull request; they are not part of this repository. Any data in code, comments or
   examples must be invented: private ranges (`10.0.0.0/8`,
   `192.168.0.0/16`) for local networks, documentation ranges (`192.0.2.0/24`,
   `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`) for public addresses, and made-up MAC
   addresses. Never use captures from a real network.
4. Run `pnpm typecheck`, `pnpm lint`, `pnpm boundaries` and `pnpm definitions` before opening the
   pull request.
5. User-facing changes need a line in `src/shared/release-notes.ts` for the next version.

Code comments describe what the code does and why: inputs, outputs, edge cases and non-obvious
decisions.

## Code standards

The rules below are checked by `pnpm lint` and `pnpm boundaries`. Every rule is an error.

| Rule | Limit |
|---|---|
| File length | 400 lines of code |
| Function length | 60 lines; 150 for a React component |
| Complexity of a function | 15 |
| Nesting depth | 4 |
| Parameters of a function | 4; beyond that, one options object |

- **One responsibility per module.** A module that needs "and" to be described is two modules.
- **Layers.** `src/shared` is pure: it imports nothing from Electron, Node, React or any process
  folder. The renderer reaches the system only through the bridge the preload script exposes. The
  main process and the scanner process import nothing from each other; what both need for
  reaching the system is in `src/node`. No two modules import each other. What each folder is
  for is in [docs/architecture.md](docs/architecture.md).
- **A parser lives beside its I/O module, never inside it**, so it can be tested without the
  network or the file system.
- **No code is over a limit.** `eslint-suppressions.json`, the list of exceptions to the limits, is
  empty and stays empty: a change that would need an entry needs a smaller function instead. The layer rules have no exceptions either.
- **A change to what the map draws comes with a description of the network it is for**, in the
  terms a technician would use.

## Contributor Licence Agreement

Before a pull request can be merged, its author agrees to the project's Contributor Licence
Agreement; you will be asked to do so on your first pull request. The agreement lets Influx Network LLC distribute
your contribution under the GPL and through app stores whose terms are not compatible with the
GPL. You keep the copyright of your work.

## Licence

By contributing, you agree that your contribution is licensed under the GNU General Public
License v3.0, the licence of this project.

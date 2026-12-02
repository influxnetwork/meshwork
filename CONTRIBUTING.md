# Contributing to Meshwork

Thank you for helping. Meshwork is a tool for on-site network work, so the most valuable
contributions come from real equipment.

## Reporting a device or switch Meshwork gets wrong

Open an issue and include:

- what Meshwork showed and what the device actually is (make, model, firmware);
- the output of **Copy details** from the device's drawer (remove anything private first:
  names, serial numbers, public addresses);
- for map problems, the switch model and firmware, and which ports are involved.

## Pull requests

1. Open an issue first for anything larger than a small fix, so the approach can be agreed.
2. Keep changes focused; do not reformat code you are not changing.
3. Say how you tried the change. The automated tests are kept by the maintainers, who run them
   on every pull request; they are not part of this repository. Any data in code, comments or
   examples must be invented: private ranges (`10.0.0.0/8`,
   `192.168.0.0/16`) for local networks, documentation ranges (`192.0.2.0/24`,
   `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`) for public addresses, and made-up MAC
   addresses. Never use captures from a real network.
4. Run `pnpm typecheck`, `pnpm lint` and `pnpm boundaries` before opening the pull request.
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

## What changes

<!-- One or two sentences, in terms of what the user or the technician sees. -->

## Checklist

- [ ] The change is in the module it belongs to (see `docs/architecture.md`); no module had to import one it must not.
- [ ] How the change was tried is described above. A map that draws differently is meant to, and the difference is described.
- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm boundaries` pass.
- [ ] No entry was added to `eslint-suppressions.json` and no limit was raised.
- [ ] Any example data is invented (private or documentation address ranges, made-up MAC addresses).
- [ ] A user-facing change has its line in `src/shared/release-notes.ts`.

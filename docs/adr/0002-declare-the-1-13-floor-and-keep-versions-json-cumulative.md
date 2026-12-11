# ADR-0002: declare the 1.13 floor and keep versions.json cumulative

- **Status:** accepted
- **Deciders:** epher maintainers
- **Date:** 2026-12-11

## Context

The directory's automated review of 0.9.36 (commit d8589c0, scanned
2026-12-11) failed exactly one check: `obsidianmd/no-unsupported-api`, an
error, against `src/main.ts`. The plugin overrides `PluginSettingTab`'s
`getSettingDefinitions`, `getControlValue` and `setControlValue`, the
settings-search surface, all `@since 1.13.0`, shipped by PR #16, while
`manifest.json` declares `minAppVersion` 1.4.0, the value the first
release chose and every release has kept.

The overrides are safe at runtime on an older app: an app that does not
know the hooks never calls them, and the tab keeps drawing the row by
hand. That argument convinces no scanner, because the check is static
policy: what the manifest declares is what the review enforces, and an
error blocks publication where the recorded warnings (the renderer's
`prefer-create-el`, see "Lint deviations" in docs/developing.md) never
have. 0.9.35 scanned complete without the settings-search code; the
first release carrying it failed.

Two ways out were weighed. Dropping settings search to keep the 1.4.0
floor un-ships a feature built for this listing days ago, to hold a
compatibility line behind which almost nobody sits. Raising the floor
costs that line instead, and raises the question of what an app below
1.13.0 is then offered, which is where `versions.json` comes in: the
directory walks a client below the floor back through that file to the
newest release whose floor it meets. The committed shape until now has
been exactly one entry, rewritten by every train (train-apply refused
accumulated entries), so the walk-back has no history to read and a
pre-1.13 client would be offered nothing at all. tests/versions.test.ts
already describes the file as cumulative (only the current version's
mapping must agree), so the single-entry shape was a tooling choice, not
a contract.

## Decision

- `minAppVersion` rises to 1.13.0, effective with the next train. The
  floor changes in the train's pull request, by the tested script and in
  the same write as the version bump, so manifest, mapping and the prose
  that repeats them cannot disagree:

  ```sh
  node scripts/train-apply.mjs --versions --version <train> --min-app-version 1.13.0
  ```

  The same pull request updates the three places that repeat the old
  floor in prose: docs/developing.md ("Requirements" and the
  release-assets table) and docs/manual-vault-checklist.md. The flag is
  for the one train that moves a floor; later trains omit it.
- `versions.json` becomes cumulative. A train upserts the train
  version's mapping and keeps earlier entries; `bumpVersionFiles`
  refuses an entry newer than the train version (a mapping for a
  release that has not happened) and a key that is not a version. The
  one-entry guard is gone. Existing entries stand as committed: no
  history is backfilled.
- The `prefer-create-el` warnings stay as they are: deliberate
  (ADR-0100's renderer independence), recorded, and non-blocking.

## Consequences

- Until the next train's release lands and scans clean, the directory
  keeps flagging 0.9.36. The fix is deliberately not a standalone
  release: a plugin-only version would spend a patch escape to re-scan
  a build the next train replaces anyway.
- An Obsidian app below 1.13.0 stops receiving updates. Through the
  accumulated mapping it keeps 0.9.36, the last release whose floor it
  meets. That release is also the one the directory currently flags,
  which is accepted: a stale-but-working plugin beats no plugin.
- The next train must pass `--min-app-version 1.13.0`, or its pull
  request carries the version bump alone and the release re-scans with
  the same error. The floor and the version move together, visibly, in
  the train's diff.
- "Lint deviations" in docs/developing.md now separates warnings from
  errors. Future scanner errors get the same treatment as this one:
  cleared at the source or at the manifest, never waived.

# Contributing to obsidian-epher

Thank you for considering a contribution. This plugin vendors the
[epher](https://epher.org) engine: `main.js` embeds a WebAssembly build of
it, so a few commands are specific to this repository.

See [`docs/developing.md`](./docs/developing.md) for the engine pin, the
rendering contract and the layout.

## Setup

You need Node 22 or newer and [pnpm](https://pnpm.io). Dependencies are
locked with `pnpm-lock.yaml`; install from the frozen lockfile:

```
pnpm install --frozen-lockfile
```

## Commands

| command | what it does |
| --- | --- |
| `pnpm build` | build `main.js` (vendored engine + plugin code) |
| `pnpm typecheck` | type-check with `tsc --noEmit` |
| `pnpm test` | run the vitest suite |
| `pnpm check:vendor` | verify the vendored engine matches the pinned epher release |
| `pnpm verify` | `check:vendor`, `typecheck` and `test` in one command, as CI runs them |
| `pnpm vendor` | re-vendor the engine from an epher release (maintainers) |
| `pnpm train:check` | what the release train would decide about the latest engine release |
| `pnpm train:apply` | the train's own edits: `--versions --version x.y.z`, then `--docs` |
| `pnpm package` | build and package the release assets |

The release assets are exactly `main.js`, `manifest.json` and `styles.css`;
releases are cut by maintainers through the manual release workflow.

## Engine updates

A new epher release is normally picked up by the train: an hourly workflow
re-vendors the engine, bumps the plugin onto that train and opens a pull
request for review. See [Release train](./docs/developing.md#release-train) for
what runs when, the credential and variable it needs, and what to do when a
leg fails.

The manual path stays available. The vendored engine is pinned:
`scripts/versions.mjs` records which plugin versions each engine release
supports. After an epher release, re-vendor (`pnpm vendor`), confirm
`pnpm check:vendor` passes, and bump the plugin version so the pin stays
true.

## Before you open a PR

- Work against `main`.
- `pnpm typecheck && pnpm test` green.
- If you touched the vendored engine or its fixtures, `pnpm check:vendor`
  green as well.
- Keep release assets unchanged unless your change is a release: no
  hand-edited `main.js`.

## License

By contributing you agree that your contributions are licensed under the
[MIT license](LICENSE).

# epher for Obsidian

Add math code blocks to your notes. Evaluate math code blocks and graphs inside your notes.

An Obsidian community plugin that turns every `epher` fenced code block
into a live result, in place, in Reading view: the source in a two-column
grid, the value beside each statement, graphs under the statement that
produced them, and diagnostics on the statement that caused them. Every
fence in a note compiles into one script, so a definition in one fence
serves every later fence.

Evaluation happens inside Obsidian. There is no network call, no process,
and no per-platform binary: the engine is a WebAssembly build of epher,
inlined into `main.js` as gzip and base64, so the plugin works offline on
desktop and mobile (`isDesktopOnly: false`).

## Status

Pre-release. The engine, renderer and vendoring are landed; the Obsidian
adapter (code block processor, per-note registry, settings, caps) is the
next ticket. The plugin is sideloaded or installed with BRAT for now; a
community directory submission is a separate, later decision.

## Engine pin

The plugin mirrors the epher train version. This tree pins engine
**0.9.33** and records one sha256 per vendored file in
[`vendor/manifest.json`](vendor/manifest.json):

| file | sha256 |
| --- | --- |
| `epher_hosted_bg.wasm` | `417e44f92b9b452411ec1506cb807aa83fceb9d413aaba29e5db124adfcce6c7` |
| `epher_hosted.js` | `538cb9b53abf67b61f92fe94d38ceb0270fc69fb8258a455f58f7f71408a0dd8` |
| `epher_hosted.d.ts` | `45b4c9828f753484011f4f4a0b46561053574d1bb3b39172294563b263a733e5` |
| `epher_hosted_bg.wasm.d.ts` | `a685899cdd91cfb1cafe2015742d6aded37e720400d146258030fd56efd96318` |
| `package.json` | `89c47db7851f89caec72da4f215ebc21cf1e294aeef3b45d2583562d846ab035` |
| `epher.prism.js` | `f63722798747cfd1d44045e97109bd1642c59ec2deaa5eab0a94b17ff19cc5ff` |

The artifact comes from the epher repository's `crates/hosted/pkg`, built by
`scripts/build-hosted-wasm.sh`; the Prism grammar is
`clients/shared/epher.prism.js`; the fixture pairs under
`vendor/fixtures/` are the ones the Rust analysis tests pin. The architecture
is ADR-0100 in the epher repository.

## Commands

Node 22 and pnpm are required.

```sh
pnpm install          # dependencies from the committed lockfile
pnpm check:vendor     # recompute every sha256, fail on drift
pnpm test             # vitest: renderer (jsdom), engine, inline decode
pnpm typecheck        # tsc --noEmit, strict
pnpm build            # write main.js with the engine inlined
```

The build runs offline and never invokes Rust. It gzips and base64s the
vendored wasm, bundles `src/main.ts` with esbuild (CommonJS, browser, target
ES2020, `obsidian` external), validates `manifest.json` against the
directory's rules, and fails unless `main.js` is over 1 MB and carries no
wasm fetch. It also loads the finished bundle with the Obsidian API stubbed
and analyzes one fence, so a broken inline step fails the build rather than
the vault.

### Updating the engine

```sh
# in the epher checkout, build the hosted artifact at the new train version
scripts/build-hosted-wasm.sh

# here, with the plugin's manifest.json and package.json on that same version
pnpm vendor --from ../epher
```

`pnpm vendor` refuses a checkout whose `VERSION`, hosted crate version or
`engine_version()` differs from this plugin's manifest, stages the files,
writes the sorted manifest with no timestamps, and replaces `vendor/`. It
also prints every sha256. `pnpm check:vendor` fails when any file, hash,
engine version or fixture pair drifts.

## What ships

A release tag equals `manifest.json`'s version, with no `v` prefix, and the
release assets are exactly the three files Obsidian installs:

| file | what it is |
| --- | --- |
| `main.js` | the bundle, with the gzipped engine inlined |
| `manifest.json` | id `epher`, version, `minAppVersion` 1.4.0 |
| `styles.css` | the grid, values, diagnostics, graphs and expand control |

`versions.json` maps the plugin version to its minimum Obsidian version.

## Rendering contract

`renderBlock({ source, entry, doc, highlight })` returns one `.epher-block`
holding a `.epher-grid` with `role="table"`. Each source line is a
`.epher-row` (`role="row"`) with a `.epher-source` cell and a `.epher-value`
cell; the value cell's accessible name is the full label. A diagnostic is a
`.epher-diagnostic` row after its line with `epher-severity-error`,
`epher-severity-warning`, `epher-severity-information` or
`epher-severity-hint`; a graph is an `.epher-graph` row after its anchor
line, holding the SVG documents the engine produced. A value label over 80
characters is cut behind a `.epher-expand` button whose `aria-expanded`
toggles the full text. An entry of `null` (or an empty source) renders source
rows only.

## Layout

```text
src/render.ts        the pure renderer: source + analysis entry -> DOM
src/engine.ts        the vendored wasm and glue behind createEngine()
src/inline.ts        gzip + base64 decode with DecompressionStream
src/main.ts          plugin entry point (the Obsidian adapter is #360)
scripts/vendor.mjs   copy the artifact in, version-checked, write the manifest
scripts/check-vendor.mjs  recompute every sha256
scripts/build.mjs    inline the wasm and bundle main.js
vendor/              engine, glue, grammar and fixtures, all hash-pinned
tests/               renderer and engine suites over the fixture payloads
```

`src/render.ts` imports nothing from Obsidian: it takes a `Document` and a
highlight function, so its contract is tested in jsdom against the engine's
own payloads. Tests import the vendored Prism grammar and `prismjs`; the
Obsidian API is never loaded in CI. The vault checklist (install with BRAT,
both themes, a phone, edit a fence and watch its siblings, trip a cap and a
trap) lands with the adapter ticket, because Obsidian cannot run in CI.

## License

MIT, the same as epher. See [LICENSE](LICENSE).

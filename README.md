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

Release one renders in Reading view. The markdown post processor, the
per-note registry, the settings tab, the caps, the trap recovery and the
BRAT-ready package are in this tree; Live Preview is release two. The
plugin is sideloaded or installed with BRAT for now; a community
directory submission is a separate, later decision.

## Requirements

Obsidian 1.4.0 or newer, on desktop or mobile. The plugin decodes its
inlined engine with `DecompressionStream`, so an iPhone or iPad needs iOS
16.4 or newer, the first WebKit with that API.

## Install

### BRAT

BRAT installs a plugin straight from a GitHub release, which is how a
pre-release gets tried in a real vault:

1. Install and enable the **BRAT** community plugin.
2. In BRAT, choose **Add a beta plugin** and enter `upyesp/obsidian-epher`.
3. Pick the latest release. BRAT downloads the release's `main.js`,
   `manifest.json` and `styles.css` into the vault's plugin folder.
4. Enable **epher** under Settings > Community plugins.

BRAT needs a release whose tag equals `manifest.json`'s version, with no
`v` prefix. Once one exists, the repository name above is all BRAT needs.

### Manual

Copy the three installed files into the vault:

```text
<vault>/.obsidian/plugins/epher/main.js
<vault>/.obsidian/plugins/epher/manifest.json
<vault>/.obsidian/plugins/epher/styles.css
```

Take them from a release, or from `dist/` after `pnpm package`, then
enable **epher** under Settings > Community plugins. No other file is
installed, and nothing is written into the vault's notes.

## Use

````text
```epher
width = 6 * 7
height = width / 2
width * height
```
````

Every statement's value appears beside it; a `graph` statement puts its
SVG under its own line; a diagnostic appears under the statement that
caused it. Every fence in a note shares one script, so a definition can
live in one fence and be used in a later one. Fences in other languages
are untouched.

The plugin's settings tab has one switch, **Automatic evaluation**. Off
shows each epher block's source only; on re-analyzes the open notes and
renders their values again.

Two caps keep a runaway note from freezing Obsidian. A note may hold at
most 200 statements and 128 KB of UTF-8 across its epher fences. Over a
cap nothing is analyzed: every epher block in that note shows its source
and a line naming the cap.

A wasm trap (for example a runaway recursion) costs one line, not the
plugin. The note's cached analysis is dropped, the engine instance is
recreated from a fresh wasm instance, every epher block in that note shows
"Evaluation failed; it retries when you edit the note", and the rest of the
vault keeps rendering. Editing the note retries.

Editing a note re-reads and re-analyzes it after 200 ms, then re-renders
every epher block in that file, so changing a definition refreshes its
siblings. The note's analysis is cached by its text, so ten fences in one
note cost one analysis.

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

The version mirror rule: the plugin version follows the epher train
version, so a bug report maps to an engine build without guessing. A
plugin-only fix may take the next patch digit after the train, at most two
escapes per train; the next train resyncs the plugin to the train's
version. `pnpm vendor` refuses a checkout whose version differs from this
manifest, so a mirror is checked, not remembered.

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
pnpm typecheck        # tsc --noEmit, strict
pnpm test             # vitest: renderer (jsdom), fences, caps, matcher, engine
pnpm build            # write main.js with the engine inlined
pnpm package          # build, then write dist/ with exactly the three files
```

The build runs offline and never invokes Rust. It gzips and base64s the
vendored wasm, wraps the vendored wasm-bindgen glue in a `createGlue()`
factory (the glue's `initSync` is a singleton, so a fresh namespace is what
lets a trap be recovered from), bundles `src/main.ts` with esbuild
(CommonJS, browser, target ES2020, `obsidian` external), validates
`manifest.json` against the directory's rules, and fails unless `main.js` is
over 1 MB and carries no wasm fetch. It also loads the finished bundle with
the Obsidian API stubbed, analyzes one fence, traps a runaway recursion and
recovers with a new engine, so a broken inline step or an unrecoverable trap
fails the build rather than the vault.

`pnpm package` runs that build, clears `dist/`, copies `main.js`,
`manifest.json` and `styles.css` into it, and fails if the directory holds
anything else. `dist/` is gitignored; the release attaches exactly it.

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
| `styles.css` | the grid, values, diagnostics, graphs, expand control and cap line |

`.github/workflows/release.yml` runs on a pushed tag: it refuses a tag that
is not the manifest version or that carries a `v`, installs from the frozen
lockfile, tests, packages, and publishes a GitHub release with exactly the
three files. `versions.json` maps the plugin version to its minimum
Obsidian version.

## Rendering contract

`renderBlock({ source, entry, doc, highlight, message })` returns one
`.epher-block` holding a `.epher-grid` with `role="table"`. Each source line
is a `.epher-row` (`role="row"`) with a `.epher-source` cell and a
`.epher-value` cell; the value cell's accessible name is the full label. A
diagnostic is a `.epher-diagnostic` row after its line with
`epher-severity-error`, `epher-severity-warning`,
`epher-severity-information` or `epher-severity-hint`; a graph is an
`.epher-graph` row after its anchor line, holding the SVG documents the
engine produced. A value label over 80 characters is cut behind an
`.epher-expand` button whose `aria-expanded` toggles the full text. An
entry of `null` (or an empty source) renders source rows only. A
`message` adds one `.epher-block-message` line above the grid: a cap's
notice, or a trap's error.

A graph's SVG carries its own `<style>` (`.curve`, `.grid`, `.axis`, ...).
Inserted as is, those rules would become document-wide, so the renderer
prefixes every selector with a class unique to that SVG's root
(`.epher-svg-<hash> .curve`). The graph's palette and typography stay as
the engine drew them, and no other element in the vault is restyled.

`src/render.ts` imports nothing from Obsidian: it takes a `Document` and a
highlight function, so its contract is tested in jsdom against the engine's
own payloads. Tests import the vendored Prism grammar and `prismjs`; the
Obsidian API is never loaded in CI.

## Manual verification

Obsidian cannot run in CI, so the behaviours that need a real vault are
checked by hand: [docs/manual-vault-checklist.md](docs/manual-vault-checklist.md)
covers BRAT and manual installs, Reading view, both themes, a phone or
tablet, a definition across two fences, a sibling re-render after an edit,
a cap, a trap, and an uninstall that leaves the notes untouched.

## Layout

```text
src/main.ts          the Obsidian adapter: post processor, registry, settings
src/fences.ts        the fence scanner and the statement and byte caps
src/match.ts         match a rendered fence to its payload entry by content
src/render.ts        the pure renderer: source + analysis entry -> DOM
src/engine.ts        the vendored wasm and glue behind createEngine()
src/inline.ts        gzip + base64 decode with DecompressionStream
scripts/vendor.mjs   copy the artifact in, version-checked, write the manifest
scripts/check-vendor.mjs  recompute every sha256
scripts/build.mjs    inline the wasm, build the glue factory and bundle main.js
scripts/glue-factory.mjs  wrap the vendored glue in a fresh-instance factory
scripts/package.mjs  assemble dist/ with exactly the three installed files
vendor/              engine, glue, grammar and fixtures, all hash-pinned
tests/               renderer, fences, caps, matcher and engine suites
docs/                the manual vault checklist
```

## License

MIT, the same as epher. See [LICENSE](LICENSE).

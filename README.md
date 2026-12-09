# epher for Obsidian

Add math code blocks to your notes. Evaluate math code blocks and graphs inside your notes.

An Obsidian community plugin that turns every `epher` fence into a live
result, in place, in Reading view and Live Preview: the source in a
two-column table, the value beside each statement, graphs under the
statement that produced them, and diagnostics on the statement that
caused them. Every fence in a note compiles into one script, so a
definition in one fence serves every later fence.

Evaluation happens inside Obsidian. There is no network call, no process,
and no per-platform binary: the engine is a WebAssembly build of epher,
inlined into `main.js` as gzip and base64, so the plugin works offline on
desktop and mobile (`isDesktopOnly: false`).

## Status

Release two renders in both Reading view and Live Preview: with the
cursor outside a fence the plugin's grid is shown, and with the cursor
inside the fence, Obsidian's own editable source. The code block
processor, the per-note registry, the editor-text read, click-to-edit,
the settings tab, the caps, the trap recovery and the BRAT-ready package
are in this tree.

The plugin is **0.9.34** on engine **0.9.33**. Live Preview is a
plugin-only change, so this is the first of the two allowed patch
escapes; the next epher train resyncs the pair. The plugin is sideloaded
or installed with BRAT for now; a community directory submission is a
separate, later decision.

## Requirements

Obsidian 1.4.0 or newer, on desktop or mobile. The plugin decodes its
inlined engine with fflate's synchronous gunzip and initializes it with
WebAssembly, so it asks the platform for no newer API: an iPhone or iPad
on any iOS Obsidian supports can start the engine.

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

In Live Preview the same grid renders while the cursor is outside a
fence. Moving the cursor into the fence shows Obsidian's own source,
editable; leaving it brings the grid back. Clicking a rendered grid puts
the cursor at the fence's first content line, so the mode switch is
discoverable. The fence is evaluated from the editor's current text, so
an unsaved edit is reflected as soon as the block re-renders. Plain
source mode keeps showing the fence as text.

A fence inside a callout, or any other blockquote, stays source-only in
both Live Preview and Reading view. The engine projects only top-level
fences, so a quoted fence has no payload entry to render. This is a
pre-existing engine limitation, not a Live Preview regression; release
two documents it and does not change Projection.

The plugin's settings tab has one switch, **Automatic evaluation**. Off
shows each epher fence's source only; on re-analyzes the open notes and
renders their values again.

Two caps keep a runaway note from freezing Obsidian. The engine owns the
rule: a note may project at most 200 statements and 128 KB of UTF-8
across its epher fences, and the engine itself is the gate. Over a cap
nothing is evaluated: the payload carries `capped` with the counts and
the limits, and every fence in that note shows its source plus a line
naming the cap and what the note projected.

A wasm trap (for example a runaway recursion) costs one line, not the
plugin. The note's cached analysis is dropped, the engine instance is
recreated from a fresh wasm instance, and the rest of the vault keeps
rendering. A wasm trap carries no fence location, so the plugin cannot
say which fence caused it: the note's first fence shows "Evaluation
failed; it retries when you edit the note", every other fence keeps its
source, and editing the note retries.

Editing a note re-reads and re-analyzes it after 200 ms, then re-renders
every epher fence in that file, so changing a definition refreshes its
siblings. The note's analysis is cached by its text, so ten fences in one
note cost one analysis. Two byte-identical fences keep their own payload
entries: the plugin matches each rendered section's line to the engine's
`startLine`, accepting the line only when the entry's content also
agrees with the rendered source, and otherwise falls back to matching
the fence's content. A section range can cover more than one block, so
the content check keeps a line start from pairing a fence with a
different fence's entry. Callout and blockquote fences are skipped
before matching, because the engine projects only top-level fences. A
mode switch can leave the old rendering connected but hidden in the same
pane; only the visible record for a fence competes for its entry.

## Engine pin

The plugin mirrors the epher train version. This tree pins plugin
**0.9.34** on engine **0.9.33**, the first patch escape: Live Preview is
a plugin-only change, so the pair takes one escape instead of waiting
for a new train. `package.json`, `manifest.json`, `versions.json` and
this README agree on that pair, the engine's wasm is unchanged, and the
next train resyncs the pair. The engine records one sha256 per vendored
file in [`vendor/manifest.json`](vendor/manifest.json):

| file | sha256 |
| --- | --- |
| `epher_hosted_bg.wasm` | `e549638cfb511ea394da78fd07059c04040ca2ecba6bca536bbed27665954ef7` |
| `epher_hosted.js` | `346abed3ff0fd2d9dfac339d85504021651f67ab719718fe9b4c643a1a333c17` |
| `epher_hosted.d.ts` | `95ddf0b11ac393f4f0e0fa2e2b4f61f95694a7ee9a1bb41b6c0177e15fb08367` |
| `epher_hosted_bg.wasm.d.ts` | `a685899cdd91cfb1cafe2015742d6aded37e720400d146258030fd56efd96318` |
| `package.json` | `89c47db7851f89caec72da4f215ebc21cf1e294aeef3b45d2583562d846ab035` |
| `epher.prism.js` | `f63722798747cfd1d44045e97109bd1642c59ec2deaa5eab0a94b17ff19cc5ff` |

The version rule: the plugin version is the engine version or the next
two patch digits on the same major.minor, so engine 0.9.33 accepts plugin
0.9.33, 0.9.34 and 0.9.35, and refuses 0.9.36 or a different train. A
plugin-only fix may use an escape; the next train resyncs the pair. This
tree is the first escape, plugin 0.9.34 on engine 0.9.33. `pnpm vendor`
and `pnpm check:vendor` both apply the rule, so a mirror is checked, not
remembered.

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
pnpm typecheck        # tsc --noEmit over src/, tests/ and vitest.config.mts
pnpm test             # vitest: renderer, caps, matcher, engine, decode, versions, manifest
pnpm build            # write main.js with the engine inlined
pnpm package          # build, then write dist/ with exactly the three files
```

`pnpm typecheck` covers `src/`, `tests/` and `vitest.config.mts`, as
`tsconfig.json` lists them. The `scripts/*.mjs` files are plain ESM
JavaScript and are not type-checked.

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

# here, with the plugin's manifest.json and package.json on that train's
# version, or up to two patches past it
pnpm vendor --from ../epher
```

`pnpm vendor` refuses a checkout whose engine differs from the plugin's
version by more than the two allowed patch escapes, stages the files,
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
| `styles.css` | the table, values, diagnostics, graphs, expand control and cap line |

`.github/workflows/release.yml` is dispatched by hand from `main`: it
refuses any other ref, reads the version from `manifest.json`, refuses a
version that already has a tag or release, installs from the frozen
lockfile, checks the vendor hashes, type-checks, tests, packages, then
creates the tag at that commit and publishes a GitHub release with exactly
the three files. `versions.json` maps the plugin version to its minimum
Obsidian version.

## Rendering contract

`renderBlock({ source, entry, doc, highlight, message, idPrefix })`
returns one `.epher-block` holding a `.epher-grid` `<table>` with a
visually hidden `<caption>` naming it. Each source line is a
`<tr class="epher-row">` with a `<td class="epher-source">` and a
`<td class="epher-value">` whose `aria-labelledby` names the source cell:
the host passes a per-fence `idPrefix`, and without one the source's hash
is the prefix. A value label over 80 characters is cut behind an
`.epher-expand` button whose `aria-expanded` toggles the full text. The
button stops its own `mousedown` and `click`, so expanding a value
cannot also enter edit mode. A diagnostic is a
`<tr class="epher-diagnostic">` with a `colspan="2"` message cell after
its line, carrying `epher-severity-error`,
`epher-severity-warning`, `epher-severity-information` or
`epher-severity-hint`; a graph is a `<tr class="epher-graph">` with a
`colspan="2"` cell after its anchor line, holding the SVG documents the
engine produced. An entry of `null` (or an empty source) renders source
rows only. A `message` adds one `.epher-block-message` line above the
table: a cap's notice on every fence, or a trap's error once, above the
note's first fence.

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
checked outside CI: by hand, or by an automation pass against a
throwaway vault. [docs/manual-vault-checklist.md](docs/manual-vault-checklist.md)
covers BRAT and manual installs, Reading view as the release-one
regression, Live Preview (grid outside the cursor, source inside,
click-to-edit, an unsaved edit, a definition and a dependent fence, two
panes, both themes, a phone or tablet, a cap, a trap, the expand
control, a stable scroll position and a callout fence that stays
source-only), and an uninstall that leaves the notes untouched. The
release-two automation pass and its remaining gaps are recorded in
[docs/release-two-automation.md](docs/release-two-automation.md).

## Layout

```text
src/main.ts          the Obsidian adapter: code block processor, editor text,
                     click-to-edit, registry, settings
src/caps.ts          the engine's capped payload as the line a fence shows
src/match.ts         line-and-content matching per pane
src/render.ts        the pure renderer: source + analysis entry -> DOM
src/engine.ts        the vendored wasm and glue behind createEngine()
src/inline.ts        base64 + fflate gunzip decode
scripts/vendor.mjs   copy the artifact in, version-checked, write the manifest
scripts/versions.mjs the engine/plugin patch-escape rule
scripts/manifest.mjs the directory's manifest rules, tested by the build
scripts/cli.mjs      the scripts' shared fail() and isFile()
scripts/check-vendor.mjs  recompute every sha256
scripts/build.mjs    inline the wasm, build the glue factory and bundle main.js
scripts/glue-factory.mjs  wrap the vendored glue in a fresh-instance factory
scripts/package.mjs  assemble dist/ with exactly the three installed files
vendor/              engine, glue, grammar and fixtures, all hash-pinned
tests/               renderer, caps, matcher, engine, decode, version and manifest suites
docs/                the manual vault checklist
```

## License

MIT, the same as epher. See [LICENSE](LICENSE).

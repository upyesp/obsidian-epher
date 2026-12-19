# Developing obsidian-epher

Notes for working on the plugin itself. The repository `README.md` is the
user-facing listing copy (the community directory excerpts it onto the
listing page), so the build steps, the engine pin and the rendering contract
live here instead. The commands are also summarised in
[CONTRIBUTING.md](CONTRIBUTING.md); this file carries the detail behind them.

## Status

Release one renders in Reading view. The markdown post processor, the per-note
registry, the settings tab, the caps, the trap recovery and the release
package are in this tree; Live Preview is release two (PR #2). Two install paths
exist and their order mattered: a GitHub release (BRAT or a manual copy, both
below) works on its own, and the community plugins directory (epic #3, ticket
#9) carries the plugin since 2026-12-10. README.md names both; see
[Release ordering](#release-ordering) for what had to happen first.

## Release ordering

README.md is the listing body, so every claim in it has to be backed by a
published release and by the directory. When this copy was written neither
existed, and the ordering below is what kept the copy true instead of softening
it to match the newest release. All three steps happened, in this order:

1. PR #2 (Live Preview) merged and 0.9.34 released, tracked as
   upyesp/epher#367.
2. The first listing submitted and published (#9), so the directory installs
   the current version and every later one by itself.
3. The mobile pass (#6) followed publication: 0.9.35 on Android with Obsidian
   1.15.1, every check green, and the mobile claim raised from "built for" to
   "works offline on" with it.

The rule that outlives the list: a claim ships when a release and the directory
back it, and a tree whose `manifest.json` is below the version its README
describes owes the reader a different Install section. That is a change to the
copy, not a change to the release workflow.

## Requirements

Obsidian 1.13.0 or newer, on desktop or mobile. The plugin decodes its inlined
engine with fflate's synchronous gunzip and initializes it with WebAssembly, so
it asks the platform for no newer API: an iPhone or iPad on any iOS Obsidian
supports can start the engine.

Building needs Node 22 (as `engines` and CI pin it) and pnpm 12.15.0 (as
`packageManager` pins it).

## Install a trial build

### BRAT

BRAT installs a plugin straight from a GitHub release, which is how a
pre-release gets tried in a real vault:

1. Install and enable the **BRAT** community plugin.
2. In BRAT, choose **Add a beta plugin** and enter `upyesp/obsidian-epher`.
3. Pick the latest release. BRAT downloads the release's `main.js`,
   `manifest.json` and `styles.css` into the vault's plugin folder.
4. Enable **epher** under Settings > Community plugins.

BRAT needs a release whose tag equals `manifest.json`'s version, with no `v`
prefix. Once one exists, the repository name above is all BRAT needs.

### Manual

Copy the three installed files into the vault:

```text
<vault>/.obsidian/plugins/epher/main.js
<vault>/.obsidian/plugins/epher/manifest.json
<vault>/.obsidian/plugins/epher/styles.css
```

Take them from a release, or from `dist/` after `pnpm package`, then enable
**epher** under Settings > Community plugins. No other file is installed, and
nothing is written into the vault's notes.

## Behaviour notes

Two caps keep a runaway note from freezing Obsidian. The engine owns the rule:
a note may project at most 200 statements and 128 KB of UTF-8 across its
`epher` fences, and the engine itself is the gate. Over a cap nothing is
evaluated: the payload carries `capped` with the counts and the limits, and
every fence in that note shows its source plus a line naming the cap and what
the note projected.

A wasm trap (for example a runaway recursion) costs one line, not the plugin.
The note's cached analysis is dropped, the engine instance is recreated from a
fresh wasm instance, and the rest of the vault keeps rendering. A wasm trap
carries no fence location, so the plugin cannot say which fence caused it: the
note's first fence shows "Evaluation failed; it retries when you edit the
note", every other fence keeps its source, and editing the note retries.

Editing a note re-reads and re-analyzes it after 200 ms, then re-renders every
`epher` fence in that file, so changing a definition refreshes its siblings.
The note's analysis is cached by its text, so ten fences in one note cost one
analysis. Two byte-identical fences keep their own payload entries: the plugin
matches each rendered section's line to the engine's `startLine`, and only
falls back to matching the fence's content when Obsidian gives no section for
a fence.

The settings tab has one switch, **Automatic evaluation**. Off shows each
`epher` fence's source only; on re-analyzes the open notes and renders their
values again.

## Engine pin

The plugin mirrors the epher train version. This tree pins engine **0.9.39**
and records one sha256 per vendored file in
[`vendor/manifest.json`](../vendor/manifest.json):

| file | sha256 |
| --- | --- |
| `epher_hosted_bg.wasm` | `883611cb118416b2f89a01a5ea3c3d78cd36eb9fafded76bd33f4e1121a9e527` |
| `epher_hosted.js` | `346abed3ff0fd2d9dfac339d85504021651f67ab719718fe9b4c643a1a333c17` |
| `epher_hosted.d.ts` | `95ddf0b11ac393f4f0e0fa2e2b4f61f95694a7ee9a1bb41b6c0177e15fb08367` |
| `epher_hosted_bg.wasm.d.ts` | `a685899cdd91cfb1cafe2015742d6aded37e720400d146258030fd56efd96318` |
| `package.json` | `89c47db7851f89caec72da4f215ebc21cf1e294aeef3b45d2583562d846ab035` |
| `epher.prism.js` | `2586fcdb52fa5752a492240f12f9de52c6b3d8e8ef0542196d3229606a110662` |

The version rule: the plugin version is the engine version or one of the
next two patch digits on the same major.minor: two escapes, and a third
patch or another train is refused. A plugin-only fix may use an escape; the
next train resyncs the pair. `pnpm vendor` and `pnpm check:vendor` both
apply the rule, so a mirror is checked, not remembered. (No version number
appears in this paragraph on purpose: the release train rewrites the pin
above it, and prose that repeats a version goes stale on every release.)

The artifact comes from the epher repository's `crates/hosted/pkg`, built by
`scripts/build-hosted-wasm.sh`; the Prism grammar is
`clients/shared/epher.prism.js`; the fixture pairs under `vendor/fixtures/`
are the ones the Rust analysis tests pin. The architecture is ADR-0100 in the
epher repository.

## Commands

```sh
pnpm install --frozen-lockfile  # dependencies from the committed lockfile
pnpm verify           # check:vendor, typecheck and test in one command, as CI runs them
pnpm check:vendor     # recompute every sha256, fail on drift
pnpm typecheck        # tsc --noEmit over src/, tests/ and vitest.config.mts
pnpm test             # vitest: renderer, caps, matcher, engine, inline decode,
                      # versions, manifest, README as listing copy, prose (ADR-0081),
                      # icons, shared CLI helpers, and the train's planner and rewrites
pnpm build            # write main.js with the engine inlined
pnpm train:check      # what the release train would decide about the latest engine release
node scripts/train-apply.mjs --versions --version x.y.z  # the train's version bump
node scripts/train-apply.mjs --docs                      # the train's Engine pin rewrite
pnpm package          # build, then write dist/ with exactly the three files
```

`pnpm typecheck` covers `src/`, `tests/` and `vitest.config.mts`, as
`tsconfig.json` lists them. The `scripts/*.mjs` files are plain ESM JavaScript
and are not type-checked.

The build runs offline and never invokes Rust. It gzips and base64s the
vendored wasm, wraps the vendored wasm-bindgen glue in a `createGlue()` factory
(the glue's `initSync` is a singleton, so a fresh namespace is what lets a trap
be recovered from), bundles `src/main.ts` with esbuild (CommonJS, browser,
target ES2020, `obsidian` external), validates `manifest.json` against the
directory's rules, and fails unless `main.js` is over 1 MB and carries no wasm
fetch. It also loads the finished bundle with the Obsidian API stubbed,
analyzes one fence, traps a runaway recursion and recovers with a new engine,
so a broken inline step or an unrecoverable trap fails the build rather than
the vault.

`pnpm package` runs that build, clears `dist/`, copies `main.js`,
`manifest.json` and `styles.css` into it, and fails if the directory holds
anything else. `dist/` is gitignored; the release attaches exactly it.

`pnpm check:vendor` (via `scripts/vendor-lib.mjs`) recomputes every sha256 in
`vendor/manifest.json` and enforces the patch-escape rule. `.github/workflows/ci.yml`
runs `pnpm verify` (that check, the type-check and the tests) and then `pnpm
build` on every push to `main` and every pull request; runners use Node 22.

### Updating the engine

The hourly train does this for you and opens a pull request (see
[Release train](#release-train) below); this is the manual path, and the one
to use when a train leg fails.

```sh
# in the epher checkout, build the hosted artifact at the new train version
scripts/build-hosted-wasm.sh

# here, with the plugin's manifest.json and package.json on that train's
# version, or up to two patches past it
pnpm vendor --from ../epher
```

`pnpm vendor` refuses a checkout whose engine differs from the plugin's version
by more than the two allowed patch escapes, stages the files, writes the sorted
manifest with no timestamps, and replaces `vendor/`. It also prints every
sha256. `pnpm check:vendor` fails when any file, hash, engine version or
fixture pair drifts.

## Release train

When the [epher](https://github.com/upyesp/epher) engine publishes a release,
this repository re-vendors it and moves the plugin onto that train. Nothing in
the engine repository knows about the plugin: `.github/workflows/train.yml`
polls the public release API instead of asking the engine to call home. The
commands behind it are `pnpm train:check` and `node
scripts/train-apply.mjs`; their decisions and rewrites are unit-tested in
`tests/train.test.ts` and `tests/train-apply.test.ts`.

### What runs when

| trigger | what happens |
| --- | --- |
| `schedule`, hourly at :17 | `detect` decides; if the answer is `vendor`, the same run builds, opens the pull request and, when `TRAIN_AUTO_MERGE` is on, watches its CI and merges it |
| `workflow_dispatch` | the same, with `dry_run` (decide and stop) and `force` (re-vendor an engine version that is already vendored) |
| `push` to `main` changing `manifest.json` | `release` either dispatches `release.yml` or prints the command a maintainer should run |

The decision, from `scripts/train.mjs`:

- **skip**: the engine release is the vendored one, the version it would
  publish already has a tag or release, or the plugin already sits ahead of
  the engine release (the state after a review-fix release spent an escape).
  The last case names both ways forward: wait for an engine release that
  reaches the plugin's version, or vendor by hand and keep the version.
- **vendor**: the engine release is new, so re-vendor it and move the plugin
  to the engine's version (a train resyncs the pair; a patch escape is spent,
  not carried forward: ADR-0100).
- **refuse**: the engine release has no bare `x.y.z` version, or the committed
  pair is outside ADR-0100's version rule. A refusal fails the run on purpose:
  it needs a person, not another hour.

A train opens one pull request, `Train: re-vendor engine x.y.z`, against
`main`. When `TRAIN_AUTO_MERGE` is on (ADR-0003), the same run watches
`ci.yml` on the pull request's head commit and merges it when green, so
an engine release reaches a plugin release with no person in the path.
What replaces a reviewer's read of the diff is the evidence CI already
collects: the rewrites are unit-tested, every vendored file is pinned by
the sha256 manifest `pnpm check:vendor` verifies, and the release leg
re-asserts the directory contract after publishing. A red run leaves the
pull request open for a maintainer and names the failure; unsetting
`TRAIN_AUTO_MERGE` returns to manual merges for every later train.

### Activating it

Two repository settings, both created by hand (neither lives in the tree):

```
# ticket #8: fine-grained PAT with contents + pull requests + actions write
gh secret set EPH_TRAIN_TOKEN --repo upyesp/obsidian-epher

# optional, default off: let the train merge its own pull request (ADR-0003)
gh variable set TRAIN_AUTO_MERGE --body true --repo upyesp/obsidian-epher

# optional, default off: let a merge to main cut the release itself
gh variable set TRAIN_AUTO_RELEASE --body true --repo upyesp/obsidian-epher
```

`EPH_TRAIN_TOKEN` is required for the pull request leg, the auto-merge leg
and the dispatch: a pull request or merge authored by the built-in
`GITHUB_TOKEN` triggers no workflows, so the merge push would start neither
`ci.yml` nor the release job. The same token dispatches `release.yml`,
because a workflow cannot dispatch another workflow with the read-only default
token, and reads the `ci.yml` runs for the merged commit before dispatching,
which is the `actions: read` half of the `actions: write` the dispatch needs.

`TRAIN_AUTO_RELEASE` stays unset until the first listing is live (ticket #9).
While it is unset, a merge to `main` prints `gh workflow run release.yml
--ref main` in the run summary and does nothing else. Delete the variable to go
back to manual releases:

```
gh variable delete TRAIN_AUTO_RELEASE --repo upyesp/obsidian-epher
```

### What the release leg asserts

Two checks turn ticket #7's gate and verify steps into something the workflow
enforces rather than something a maintainer remembers. Neither changes
repository settings: `main` has no branch protection, and this workflow does
not add any.

- **Before the dispatch:** every `ci.yml` run for the pushed commit has to be
green (at least one run, and none failed, cancelled or unfinished). The
merge push starts `ci.yml` and this job together, so the gate waits
(three minutes for the run to appear, then the run to completion) before
applying the rule; a single list call here raced the checks it read and
failed the 0.9.38 release job (ADR-0003). Only the automatic path is gated,
the one `TRAIN_AUTO_RELEASE` turns on; while the variable is unset the run
prints the command for a person, who reads the checks themselves. A red or
missing CI run stops the job with the run URL, and `release.yml` is never
dispatched.
- **After `release.yml` finishes:** the job asserts the two facts the directory
depends on instead of trusting the green run. `manifest.json` at `main` HEAD
must equal the released version, and the GitHub release must carry exactly
`main.js`, `manifest.json` and `styles.css`. Either failure names what is wrong
and what to do about it.

### When a leg fails

**The tag has no hosted facade.** The train needs `crates/hosted` and
`scripts/build-hosted-wasm.sh` in the released tree, because `crates/hosted/pkg`
is not committed. `v0.9.33` predates both (the facade landed after that
release, which is why this plugin's 0.9.33 was built from a staging commit),
so the train stops at the clone with a message naming the missing path instead
of failing inside cargo. The first tag cut after the facade landed is the first one
the train can carry; an older release is re-vendored by hand from the commit the
plugin was built from, as [Updating the engine](#updating-the-engine) describes.

**The plan refused.** Read the reason in the run summary. A pre-release needs
nothing; the next final release trains. A committed pair outside the escape
window needs a person: bump the plugin by hand within the window and vendor it
as [Updating the engine](#updating-the-engine) describes.

**The plan skipped because the plugin is ahead.** The plugin published a
version past the engine's new one (normal after a review fix). Nothing is
wrong and nothing runs. Either wait for an engine release that reaches the
plugin's version, or vendor the engine by hand and keep the plugin version,
which ADR-0100 allows for up to two patches.

**The PR is red.** The vendoring leg runs `check:vendor`, `typecheck`, `test`
and `build` before it commits, so a red PR usually means the engine itself
changed shape: a fixture the plugin pins was renamed, or the glue's exports
moved. Fix it on the branch like any other change: the train does not retry a
branch that already exists. Once it is merged by hand, later trains pick up
from the new vendored version.

**The branch already exists.** Close or merge it, then re-run with `force`:

```
gh workflow run train.yml --ref main -f force=true
```

**The release failed.** `release.yml` refuses a ref that is not `main`, a
version whose tag or release already exists, and any vendor or test failure.
Read that run's log; the usual fix is a corrected version in `manifest.json` (a
released version cannot be re-released) followed by another merge. While
`TRAIN_AUTO_RELEASE` is off, dispatch it by hand:

```
gh workflow run release.yml --ref main
gh run watch
```

**The verification failed.** The release exists but the directory will not
pick it up. Either `main`'s manifest names another version than the release tag
(publish the release for `main`'s version, or fix the manifest and release
again), or the release does not carry exactly the three installed files (delete
the release and its tag, fix `pnpm package`, dispatch `release.yml` again).

**A run was missed.** Nothing is lost: the hourly poll compares the latest
engine release with the vendored version, so a missed hour is caught by the
next one. Dispatch the workflow to skip the wait.

**The pin section warns.** `train-apply --docs` warns when the `## Engine pin`
section is gone or a row disagrees with `vendor/manifest.json`. Fix the doc in
the PR. A stale doc must not block a release, but it must not land silently
either.

### What the train does not do

- It does not touch the engine repository, its workflows, or its release
  process.
- It does not run the mobile checklist (ticket #6) or re-submit the plugin: the
  community directory picks up a new GitHub release by itself.
- It does not merge its own PR. Auto-merge is a policy decision for later, not
  a switch in this workflow.

## What ships

A release tag equals `manifest.json`'s version, with no `v` prefix, and the
release assets are exactly the three files Obsidian installs:

| file | what it is |
| --- | --- |
| `main.js` | the bundle, with the gzipped engine inlined |
| `manifest.json` | id `epher`, version, `minAppVersion` 1.13.0 |
| `styles.css` | the table, values, diagnostics, graphs, expand control and cap line |

`.github/workflows/release.yml` is dispatched by hand from `main` (the train
can dispatch it too, see [Activating it](#activating-it)): it refuses any other
ref, reads the version from `manifest.json`, refuses a version that already has
a tag or release, installs from the frozen lockfile, checks the vendor hashes,
type-checks, tests, packages, attests the three files, then creates the tag at
that commit and publishes a GitHub release with exactly those files.
`versions.json` maps the plugin version to its minimum Obsidian version.

The attestation is build provenance, recorded before the upload so its digests
are the release's. It answers what the directory's review recommends: anyone
can check that an asset came out of this workflow at a commit, without trusting
the upload:

```sh
gh attestation verify main.js --repo upyesp/obsidian-epher
```

## Rendering contract

`renderBlock({ source, entry, doc, highlight, message, idPrefix })` returns one
`.epher-block` holding a `.epher-grid` `<table>` with a visually hidden
`<caption>` naming it. Each source line is a `<tr class="epher-row">` with a
`<td class="epher-source">` and a `<td class="epher-value">` whose
`aria-labelledby` names the source cell: the host passes a per-fence `idPrefix`,
and without one the source's hash is the prefix. A value label over 80
characters is cut behind an `.epher-expand` button whose `aria-expanded`
toggles the full text. A diagnostic is a `<tr class="epher-diagnostic">` with a
`colspan="2"` message cell after its line, carrying `epher-severity-error`,
`epher-severity-warning`, `epher-severity-information` or
`epher-severity-hint`; a graph is a `<tr class="epher-graph">` with a
`colspan="2"` cell after its anchor line, holding the SVG documents the engine
produced. An entry of `null` (or an empty source) renders source rows only. A
`message` adds one `.epher-block-message` line above the table: a cap's notice
on every fence, or a trap's error once, above the note's first fence.

A graph's SVG carries its own `<style>` (`.curve`, `.grid`, `.axis`, ...).
Inserted as is, those rules would become document-wide, so the renderer
prefixes every selector with a class unique to that SVG's root
(`.epher-svg-<hash> .curve`). The graph's palette and typography stay as the
engine drew them, and no other element in the vault is restyled.

`src/render.ts` imports nothing from Obsidian: it takes a `Document` and a
highlight function, so its contract is tested in jsdom against the engine's own
payloads. Tests import the vendored Prism grammar and `prismjs`; the Obsidian
API is never loaded in CI.

## Manual verification

Obsidian cannot run in CI, so the behaviours that need a real vault are
checked by hand: [manual-vault-checklist.md](manual-vault-checklist.md) covers
BRAT and manual installs, Reading view, both themes, a phone or tablet, a
definition across two fences, a sibling re-render after an edit, a cap, a trap,
and an uninstall that leaves the notes untouched. Both passes are recorded in
that file's verification record: 1.15.1 on Windows for the desktop, and 0.9.35
on Android for the phone.

## Lint deviations

The directory's review runs a lint pass over each release. Warnings do not
block publication; errors do. The source fixes what can be fixed, errors
are cleared at the manifest rather than waived, and the rest is recorded:

- `prefer-create-el` in `src/render.ts` is deliberate. The renderer builds
  plain DOM from the `Document` it is given instead of Obsidian's `createEl`
  helpers, so it runs under jsdom in the tests without the Obsidian runtime;
  those helpers are prototype extensions that exist only inside Obsidian.
  Shimming them would buy a quieter scan and cost the renderer its
  independence, so the deviation is recorded here instead.
- The useless escapes in the vendored `epher.prism.js` are fixed in
  upyesp/epher. The copy here picks the fix up at the next re-vendor, because
  `check:vendor` refuses an edited copy, and that re-vendor needs a release.
- Settings search (`getSettingDefinitions`, Obsidian 1.13+) is an error, not
  a warning: `no-unsupported-api` rejects any use of an API newer than the
  declared `minAppVersion`, however it is gated at runtime. The 0.9.36
  review failed on it (2026-12-11). The answer is declaring the floor the
  source needs: `minAppVersion` rises to 1.13.0 with the next train
  (ADR-0002), and until that release lands, 0.9.36 stays the release the
  directory flags. The two CSS feature notes and the release attestation
  are fixed in the source, not waived.

## Layout

```text
src/main.ts          the Obsidian adapter: post processor, registry, settings
src/caps.ts          the engine's capped payload as the line a fence shows
src/match.ts         match a rendered fence to its payload entry by line, else by content
src/render.ts        the pure renderer: source + analysis entry -> DOM
src/engine.ts        the vendored wasm and glue behind createEngine()
src/inline.ts        base64 + fflate gunzip decode
scripts/vendor.mjs   copy the artifact in, version-checked, write the manifest
scripts/vendor-lib.mjs  hashing, the sorted manifest and the drift check, shared
scripts/versions.mjs the engine/plugin patch-escape rule and the version ordering
scripts/manifest.mjs the directory's manifest rules, tested by the build
scripts/cli.mjs      the scripts' shared fail(), isFile(), readJson() and parseArgv()
scripts/check-vendor.mjs  recompute every sha256
scripts/build.mjs    inline the wasm, build the glue factory and bundle main.js
scripts/glue-factory.mjs  wrap the vendored glue in a fresh-instance factory
scripts/package.mjs  assemble dist/ with exactly the three installed files
scripts/train.mjs    decide what one engine release means: skip, vendor or refuse
scripts/train-apply.mjs  the train's two edits: the version bump and the Engine pin
vendor/              engine, glue, grammar and fixtures, all hash-pinned
tests/               renderer, caps, matcher, engine, inline decode, versions, manifest,
                     README as listing copy, prose (ADR-0081), icons, CLI helpers and the
                     train's planner and rewriters (train*.test.ts)
.github/workflows/   ci.yml (verify + build), release.yml (publish), train.yml (the train)
docs/                the manual vault checklist, these developer notes and the listing assets
```

## License

MIT, the same as epher. See [LICENSE](../LICENSE).

# The release train

When the [epher](https://github.com/upyesp/epher) engine publishes a release,
this repository re-vendors it and moves the plugin onto that train. Nothing
in the engine repository knows about the plugin: `.github/workflows/train.yml`
polls the public release API instead of asking the engine to call home.

The command-line halves are `pnpm train:check` and `pnpm train:apply`; both
are thin wrappers around `scripts/train.mjs` and `scripts/train-apply.mjs`,
whose decisions and rewrites are unit-tested in `tests/train.test.ts` and
`tests/train-apply.test.ts`.

## What runs when

| trigger | what happens |
| --- | --- |
| `schedule`, hourly at :17 | `detect` decides; if the answer is `vendor`, the same run builds and opens the pull request |
| `workflow_dispatch` | the same, with `dry_run` (decide and stop) and `force` (re-vendor an engine version that is already vendored) |
| `push` to `main` changing `manifest.json` | `release` either dispatches `release.yml` or prints the command a maintainer should run |

The decision, from `scripts/train.mjs`:

- **skip** — the engine release is the vendored one, or the version it would
  publish already has a tag or release.
- **vendor** — the engine release is new, so re-vendor it and move the plugin
  to the engine's version (a train resyncs the pair; a patch escape is spent,
  not carried forward — ADR-0100).
- **refuse** — the engine release has no bare `x.y.z` version (a
  pre-release), or the resync would move the plugin's version line backwards.
  A refusal fails the run on purpose: it needs a person, not another hour.

A train opens one pull request, `Train: re-vendor engine x.y.z`, against
`main`. CI has to be green and a maintainer has to merge it. That is the whole
point of the pull request: the artifact changes, so its hashes, its fixtures
and `main.js` are reviewed like any other change.

## Activating it

Two repository settings, both created by hand (they are not secrets in the
tree):

```
# ticket #8: fine-grained PAT with contents + pull requests + actions write
gh secret set EPH_TRAIN_TOKEN --repo upyesp/obsidian-epher

# optional, default off: let a merge to main cut the release itself
gh variable set TRAIN_AUTO_RELEASE --body true --repo upyesp/obsidian-epher
```

`EPH_TRAIN_TOKEN` is required for the pull request leg. A pull request opened
with the built-in `GITHUB_TOKEN` does not trigger `ci.yml`, so the train would
open a PR that never runs its checks. The same token dispatches
`release.yml`, because a workflow cannot dispatch another workflow with the
read-only default token.

`TRAIN_AUTO_RELEASE` stays unset until the first listing is live (ticket #9).
While it is unset, a merge to `main` prints `gh workflow run release.yml
--ref main` in the run summary and does nothing else. Delete the variable to
go back to manual releases:

```
gh variable delete TRAIN_AUTO_RELEASE --repo upyesp/obsidian-epher
```

## When a leg fails

**The plan refused.** Read the reason in the run summary. A pre-release needs
nothing; the next final release trains. A backwards resync means the plugin
already published a version past the engine's new one: either wait for the
next engine patch, or bump the plugin by hand within the escape window and
vendor it as `README.md` describes.

**The PR is red.** The vendoring leg runs `check:vendor`, `typecheck`, `test`
and `build` before it commits, so a red PR usually means the engine itself
changed shape: a fixture the plugin pins was renamed, or the glue's exports
moved. Fix it on the branch like any other change — the train does not retry
a branch that already exists. Once it is merged by hand, later trains pick up
from the new vendored version.

**The branch already exists.** Close or merge it, then re-run with `force`:

```
gh workflow run train.yml --ref main -f force=true
```

**The release failed.** `release.yml` refuses a ref that is not `main`, a
version whose tag or release already exists, and any vendor or test failure.
Read that run's log; the usual fix is a corrected version in `manifest.json`
(a released version cannot be re-released) followed by another merge. While
`TRAIN_AUTO_RELEASE` is off, dispatch it by hand:

```
gh workflow run release.yml --ref main
gh run watch
```

**A run was missed.** Nothing is lost: the hourly poll compares the latest
engine release with the vendored version, so a missed hour is caught by the
next one. Dispatch the workflow to skip the wait.

**The README pin warns.** `train-apply --docs` warns when the `## Engine pin`
section is gone or a row disagrees with `vendor/manifest.json`. Fix the doc in
the PR. A stale doc must not block a release, but it must not land silently
either.

## What the train does not do

- It does not touch the engine repository, its workflows, or its release
  process.
- It does not run the mobile checklist (ticket #6) or re-submit the plugin:
  the community directory picks up a new GitHub release by itself.
- It does not merge its own PR. Auto-merge is a policy decision for later,
  not a switch in this workflow.

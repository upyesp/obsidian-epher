# ADR-0003: the train merges its own pull requests

- **Status:** accepted
- **Deciders:** epher maintainers
- **Date:** 2026-12-18

## Context

Ticket #7 designed the train with a deliberate learning period: the
re-vendor pull request would sit for manual maintainer approval "for the
first trains", then flip to auto-merge "after green once trusted". Its
constraint (do not enable automation until the first listing is live
#9) has long been satisfied: the listing accepted the plugin on
2026-12-10 and three trains (#17, #20, #22) merged by hand, each carrying
exactly the mechanical rewrite `scripts/train-apply.mjs` produces and
each releasing cleanly. The manual merge was the last human step in the
path from an engine release to a plugin release; the 0.9.38 train needed
it (a six-hour gap between the engine release and the plugin release
while the pull request waited), and it needed a person twice more the
same day when the release job's CI gate failed.

That failure was its own finding: the release job read `ci.yml` with one
list call at the moment the merge push started both `ci.yml` and the
release job, saw the run in progress, counted it "not green", and failed:
a race a person repaired by re-running the job, and one that a
zero-manual-step train cannot carry.

The original reason for the human in the loop was review: "the artifact
changes, so its hashes, its fixtures and `main.js` are reviewed like any
other change". But the things a reviewer checks are the things CI already
checks deterministically: `pnpm check:vendor` verifies every vendored
file against the sha256 manifest, the version and doc rewrites are
unit-tested (`tests/train.test.ts`, `tests/train-apply.test.ts`), and
the release job re-asserts the directory contract (manifest at `main`
HEAD equals the tag; the release carries exactly the three installed
files) after publishing. The pull request adds no hand-written code
(its diff is the tested script's output), so a green run is the review.

## Decision

- The `vendor` job merges its own pull request once `ci.yml` is green on
  the head commit it just pushed. The merge is bounded three ways:
  structurally (the step runs only for the pull request that run
  opened, on a `train/x.y.z` branch), mechanically (green `ci.yml` is
  required first, watched to completion, never assumed), and
  operationally (`TRAIN_AUTO_MERGE`, a repository variable defaulting
  off, is the kill switch; unsetting it returns the pull request to
  waiting for a maintainer).
- The merge runs under `EPH_TRAIN_TOKEN`, never `GITHUB_TOKEN`: the
  merge push has to start `ci.yml` and the release job on `main`, and
  GitHub starts neither from a workflow's own token, the same reason
  ticket #8 requires the bot credential for opening the pull request.
- The release job's CI gate waits instead of listing once: three
  minutes for the run to appear, then `gh run watch` to completion,
  then the old invariant re-checked across every run for the commit
  (at least one run; none failed, cancelled or unfinished). A red or
  missing run still fails the job loudly with the recovery command.
- A red train pull request does not merge and does not block: the job
  fails, the pull request stays open, and the next hour's scheduled run
  skips while the branch exists. Recovery is unchanged
  (docs/developing.md, "Release train").
- No branch protection is added. `main` stays as it is; the gates live
  in the workflow, which is where both existing gates
  (`TRAIN_AUTO_RELEASE`, the release assertions) already live.

## Consequences

- An engine release reaches a plugin release with no person in the path:
  up to an hour of polling latency (the watch cadence issue #7 chose
  over coupling the engine's workflows), plus a few minutes of CI and
  release runs.
- The trust in the train is now structural rather than habitual: the
  failure mode for a bad train is a red run naming the problem, not a
  reviewer catching it by eye. Anything the rewrites cannot express
  (a floor change like ADR-0002's, unusual enough that `train-apply`
  grew a flag for it) still arrives as a pull request; the train opens
  it all the same, but a maintainer should read that one before its
  release lands; the automation assumes the scripts keep carrying every
  change a train needs.
- The release job can no longer fail on the race. The residual risks
  are the ones the wait makes visible: a `ci.yml` that never starts, or
  one that runs past the watcher's patience, fails the job with the run
  URL instead of a false "not green".
- `TRAIN_AUTO_MERGE` joins `TRAIN_AUTO_RELEASE` as the two variables
  that decide how far a train runs unattended. Both are documented in
  docs/developing.md, both are unset-safe (off), and neither can be
  changed from CI.

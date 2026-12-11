# ADR-0001: keep three releases and sweep finished Actions runs

- **Status:** accepted
- **Deciders:** epher maintainers
- **Date:** 2026-12-11

## Context

The engine repo (`upyesp/epher`) keeps its GitHub housekeeping in two
records: its ADR-0092 prunes the releases tab to the latest release and
the two before it, and its ADR-0095 has the operator delete every
completed Actions run after a successful train. This repository was
created after both, inherited neither, and the first train-carried
release (0.9.36 on 2026-12-10) left four releases and a growing list of
finished workflow runs behind.

One consumer behaves differently here than in the engine repo: the
Obsidian community directory deep-links release tags. Its plugin page
lists the release history as URLs like
`github.com/upyesp/obsidian-epher/releases/tag/0.9.35`, and its
`feed.xml` enumerates the same tags. A release pruned under the
keep-three rule breaks those URLs, where every engine consumer resolves
`releases/latest` and breaks nothing.

## Decision

The plugin repository adopts both rules.

- The release workflow prunes the repo to three releases: the one it
  just published and the two published before it, ordered by
  `created_at`, deleted together with their tags, drafts never touched,
  idempotent on a re-drive. This runs right after the release is
  published.
- The same workflow then deletes every completed Actions run, whatever
  the workflow and whatever its conclusion; runs still in progress stay.
  Because the sweep runs inside the release job, the release run itself
  is in progress during the sweep and survives until the next release
  sweeps it.

The sweep is automated here, where the engine repo deliberately keeps
it in the operator's hands with automation explicitly left undecided.
The automation is the difference this repo records; the rule itself is
the engine's.

## Consequences

- The releases tab stays three deep. The directory's release-history
  links and feed entries for a pruned tag 404 until its next scan drops
  them; that breakage is accepted, and the "latest" download paths and
  the plugin's own update check never resolve a pruned release.
- A deleted run's logs are gone for good. Anything worth keeping from a
  run (a failure's error line, a flake's trace) has to be written down
  during the train, in the commit, the release notes, or the operator's
  log, not fetched afterwards.
- A failed release keeps its runs only until the next successful
  release sweeps them, which is sooner than the engine's
  re-drive-then-sweep habit; the failure evidence still has to be
  recorded during the train.
- The Actions list holds at most the current release's run between
  releases, plus whatever the hourly train accumulated since.

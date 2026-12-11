# Manual vault checklist

This is where the Obsidian adapter is verified. Obsidian is not installed
on the build machine and cannot run in CI, so a human runs these steps in
a real vault. Each check is a box; record the Obsidian version, the
platform and the plugin version beside a failure.

The plugin version is 0.9.35 and the vendored engine reports 0.9.33: the
second and last patch escape. The three installed files are `main.js`,
`manifest.json` and `styles.css`.

## Verification record

- 2026-12-09: release one, Obsidian 1.15.1 on Windows. Plugin 0.9.33
  installed with BRAT from the 0.9.33 release. Every desktop check in the
  release-one checklist passed, including the uninstall check (now
  section 17). Mobile was not run then.
- Release one artifact: `main.js` 1,351,436 bytes, sha256
  `dc5aefd6133de3f998b8293afbb3bdfdca70442b1ab5f043280075b238abd05f`,
  built from `d09addf` on Node 22 in CI. A local Node 26 rebuild differs
  only in the gzip stream; the decompressed wasm is byte-identical.
- 2026-12-09: release two automated desktop pass, macOS 27.2.1,
  Obsidian 1.15.1. Plugin 0.9.34 installed manually on engine 0.9.33.
  Sections 0, 2-13, 15, 16 and 17 passed. Section 1 (BRAT) was not used
  because the pass installed the three files manually; section 14
  (mobile) and the phone check in section 13 were not run. This was a
  CDP/Playwright pass against a throwaway vault, not a human pass; see
  [release-two-automation.md](release-two-automation.md).
- Release two artifact: `main.js` 1,351,811 bytes, sha256
  `ab2818ac9f7afc138ec6eba8aa9311fcfff8a6d1f6df6c56b229c0630d4254f6`,
  built locally on Node 26. The CI Node 22 rebuild differs only in the
  gzip stream; the decompressed wasm is byte-identical.
- 2026-12-10: mobile pass, Android, Obsidian 1.15.1. Plugin 0.9.35
  installed from the Community plugins browser *inside Obsidian*, which
  also confirms the directory's daily catalogue sync. Every section 14
  check passed: Reading view and Live Preview render values and graphs,
  the grid returns after the cursor leaves a fence, tapping a grid shows
  its source, the grid fits the screen, settings shows **epher** with the
  Automatic evaluation switch, and evaluation works offline. Device model
  and Android version were not recorded.

## 0. Prepare a throwaway vault

Use a vault that does not hold work you care about, or a copy of one. The
plugin writes nothing into notes; the settings live in
`.obsidian/plugins/epher/data.json`.

- [ ] Obsidian is 1.13.0 or newer (Settings > About).
- [ ] The vault has no older epher plugin folder.

## 1. Install with BRAT

The repository is public, so BRAT works as soon as a release exists.

- [ ] Install BRAT from **Community plugins**, and enable it.
- [ ] BRAT > **Add a beta plugin**, enter `upyesp/obsidian-epher`, choose
      the latest release.
- [ ] Enable **epher** in Settings > Community plugins.
- [ ] The enabled version reads 0.9.34.

If no release exists yet, use the manual install and say so in the report.

## 2. Install manually

- [ ] Create `<vault>/.obsidian/plugins/epher/`.
- [ ] Copy exactly three files there: `main.js`, `manifest.json`,
      `styles.css` (from the release or from `dist/` after `pnpm package`).
- [ ] Restart Obsidian, then enable **epher** in Settings > Community
      plugins.
- [ ] Choose **epher** in the sidebar and confirm the version is 0.9.34.

Only one install path is needed; mark the other as not run.

## 3. Reading view (regression)

Create `basics.md`:

````text
# Basics

```epher
width = 6 * 7
height = width / 2
width * height
```
````

- [ ] Open it and switch to Reading view.
- [ ] The fence renders as a two-column grid: source on the left, the
      values `= 42`, `= 21` and `= 882` beside their own lines.
- [ ] The source is syntax highlighted, and the fence's text is not shown
      a second time.
- [ ] Source mode still shows the fence as text; only Reading view and
      Live Preview render it.
- [ ] Release two is a regression gate here: the grid, values,
      diagnostics and graphs in Reading view are unchanged from release
      one.

## 4. Other fences are untouched

Add a `js` fenced block and a plain `text` block beside the epher fence.

- [ ] Both keep Obsidian's normal code-block rendering, with no epher
      grid and no epher errors.
- [ ] A `epher`-looking line inside a `js` fence does not render as epher.

## 5. Both themes

- [ ] With the default light theme, the grid's source and values are
      readable and the border and background suit the note.
- [ ] Switch to the default dark theme: the same holds.
- [ ] A value long enough to truncate shows a **more** button; pressing it
      shows the full value and **less** puts it back.
- [ ] Turn on a high-contrast theme if one is installed; nothing
      disappears.

## 6. Graphs and diagnostics

Create `graph.md`:

````text
```epher
graph sin(x) from 0 to 3
graph cos(x) from 0 to 3
```

```epher
1 / 0
```
````

- [ ] The first fence shows two graph rows, each under its own statement;
      the second holds both curves.
- [ ] The graphs use the engine's dark canvas and palette.
- [ ] The second fence shows a division-by-zero diagnostic under the
      statement, and the page keeps its other content.
- [ ] No element outside the graphs changes colour or font (the SVG's
      `<style>` must not leak).

## 7. A definition across two fences

Create `shared.md`:

````text
# Shared definition

```epher
radius = 3
```

Some prose between the fences.

```epher
radius
area = pi * radius^2
area
```
````

- [ ] The second fence shows `= 3`, `= 28.274...`.
- [ ] Delete the first fence in source mode and save: the second fence
      shows an unknown-name diagnostic instead of a value.

## 8. Editing one fence refreshes its siblings

Open `shared.md` in Reading view in one pane and in source mode in
another (or split the same note).

- [ ] Change `radius = 3` to `radius = 10` and let the file save.
- [ ] Within about a second, the second fence's values change to `= 10`
      and `= 314.159...` without reopening the note.
- [ ] Change a statement in the second fence itself and save; its own
      values follow.

If the reading pane re-renders itself, the values must still end correct;
a stale value after several seconds is the failure.

## 9. The settings toggle

- [ ] Settings > Community plugins > epher > options.
- [ ] Turn **Automatic evaluation** off: every epher block on screen shows
      its source with no values.
- [ ] Turn it on: the values return without leaving the settings.
- [ ] Repeat with a note open in Live Preview: off shows source only for
      every fence, on brings the grids back.
- [ ] Turn it off, reload Obsidian, open a note: it is still off, and the
      blocks show source only.

## 10. The statement cap

Generate a 201-statement note:

```sh
python3 - <<'PY'
lines = "\n".join(str(number) for number in range(1, 202))
open("cap-statements.md", "w").write(f"# Statement cap\n\n```epher\n{lines}\n```\n")
PY
```

- [ ] Copy it into the vault and open it in Reading view: the fence shows
      its source plus a line naming the 200-statement cap and the 201
      projected statements. Nothing is evaluated (no values).
- [ ] Change the fence to 200 statements and save: the values render and
      the cap line is gone.

## 11. The byte cap

Generate a fence of 131073 bytes (one more than 128 KB):

```sh
python3 - <<'PY'
content = "# " + "a" * (128 * 1024 - 1)
open("cap-bytes.md", "w").write(f"# Byte cap\n\n```epher\n{content}\n```\n")
PY
```

- [ ] Open it in Reading view: the fence shows its source plus a line
      naming the 128 KB cap and the projected byte count.
- [ ] Cut one character (131072 bytes) and save: the cap line is gone.
      A comment-only fence renders with no values, which is correct.

## 12. The trap

Create `trap.md`:

````text
# Trap

```epher
def f(n) = f(n + 1)
f(1)
```
````

- [ ] Open it in Reading view. Within a moment the fence shows the one
      line **Evaluation failed; it retries when you edit the note**.
      Obsidian stays responsive; the plugin is not disabled.
- [ ] Add a second epher fence below it (`x = 1`) and reopen the note: the
      error line appears once, above the first fence, and the second fence
      still shows its source. A wasm trap has no fence location, so the
      plugin cannot place the line at the fence that caused it.
- [ ] Open `basics.md` (from step 3) in another pane: its values still
      render, so the rest of the vault works.
- [ ] Edit the trap fence to `x = 1`, save, and return to Reading view:
      the error line is gone and `= 1` appears in both fences.
- [ ] Repeat the trap, then edit only the note's prose (not the fence):
      the retry runs again, and the error line stays (the note still
      traps). This is the retry-on-edit behaviour, not a regression.

## 13. Live Preview

Live Preview is release two. Run it after the Reading view sections, so
`basics.md` (section 3), `graph.md` (section 6), `shared.md` (section 7),
`cap-statements.md` (section 10) and `trap.md` (section 12) exist.

Open `basics.md` in Live Preview with the cursor in the prose, outside
every fence:

- [ ] The fence renders the same two-column grid as Reading view:
      source, `= 42`, `= 21` and `= 882`, highlighted once, with no
      second copy of the source.
- [ ] Put the cursor inside the fence (click a line or use the arrow
      keys): Obsidian shows its own source, not the grid.
- [ ] Click the rendered grid (not the **more** button): Obsidian shows
      the fence's own source, editable, with the cursor in the fence.
- [ ] Move the cursor out of the fence, into the prose below: the grid
      returns without changing modes. Click and leave once more.
- [ ] Type `width = 4 * 7` and move the cursor out before the file is
      saved: the grid shows `= 28`, `= 14` and `= 392`, the values of the
      text you typed. Repeat if Obsidian saved first; a stale value is
      the failure.
- [ ] Edit `width = 6 * 7` back and leave the fence: the values return
      to `= 42`, `= 21` and `= 882` without a reload.
- [ ] A `js` fence beside an epher fence keeps Obsidian's normal
      code-block rendering in Live Preview.

Open `shared.md` in Live Preview:

- [ ] Both fences render: `radius = 3`, then `= 3`, `area = pi *
      radius^2` and `= 28.274...`.
- [ ] Change the first fence to `radius = 5` and leave it: the second
      fence shows `= 5` and `= 78.539...` without reopening the note or
      switching modes.
- [ ] Delete the first fence and leave the second: the second shows the
      unknown-name diagnostic in Live Preview.
- [ ] Undo both edits.

Open `graph.md` in Live Preview:

- [ ] Each graph row sits under the statement that produced it.
- [ ] The division-by-zero diagnostic sits under its statement.

Add a fence containing `2^300` (a value longer than 80 characters):

- [ ] The value is cut behind a **more** button. Press **more**: the
      full value appears and the grid stays rendered. Press **less**: it
      collapses. Neither press enters editing.

Open `basics.md` in two panes, both in Live Preview (split right, or
open the same note twice):

- [ ] Both panes show values for every fence. A pane must not consume
      the entries the other pane needs.
- [ ] Change a value in one pane and leave the fence: the other pane
      follows on its own.
- [ ] Switch one pane to Reading view: the two surfaces show the same
      values.

Both themes:

- [ ] Repeat section 5 in Live Preview under the light theme.
- [ ] Repeat it under the dark theme: the grid keeps its border,
      background and wrapping inside Obsidian's code-block wrapper.

A callout:

````text
> [!note] Quoted
> ```epher
> x = 1
> x + 1
> ```
````

- [ ] The callout shows the fence as source in Live Preview.
- [ ] Switch to Reading view: the callout still shows source only.
      Callout fences are not projected by the engine in either mode.
- [ ] Move the fence out of the callout: `= 1` and `= 2` render in both
      modes.

The caps and the trap, in Live Preview:

- [ ] Open `cap-statements.md`: the cap line appears above the fence.
      Add a second, small epher fence below it: the cap line appears on
      that fence too, and neither fence shows values.
- [ ] Re-create the trap from section 12 and open it: the error line
      appears once, above the first fence; Obsidian stays responsive
      and the second fence keeps its source.
- [ ] Edit the trap fence to `x = 1` and leave it: the error line goes
      and the values appear. If the note traps again, the retry runs on
      the next edit.

No scroll jump:

- [ ] In a note longer than the window, scroll so a fence is visible and
      note the position. Edit a value and leave the fence: the view does
      not jump to the top, to another fence or by the grid's height; only
      the changed block's height changes.
- [ ] Press **more** on a long value: the grid grows in place and the
      scroll position stays put.

Phone or tablet:

- [ ] On the device from section 14, open `basics.md` in Live Preview:
      the grid renders, the source appears while the cursor is inside,
      and the grid returns on leaving.

## 14. Mobile

- [ ] Sync or copy `basics.md` and `graph.md` to a phone or tablet with
      Obsidian 1.13.0 or newer, and install epher there (the community
      plugins listing is easiest now; BRAT or a copy of the three files
      also work).
- [ ] Reading view renders values and graphs on the device.
- [ ] Live Preview renders values and graphs on the device; the grid
      returns after the cursor leaves a fence.
- [ ] Tap a rendered grid: the fence's source appears, editable.
- [ ] The grid narrows to fit the screen; values stay aligned with their
      statements in both modes.
- [ ] Settings shows **epher** with the Automatic evaluation switch (the
      plugin is not desktop-only).
- [ ] If nothing renders on an iPhone or iPad, record the iOS version.
      The engine decode uses fflate, not `DecompressionStream`, so the
      plugin does not require iOS 16.4; an older device should still work.

## 15. Line endings and fence forms

- [ ] A note saved with CRLF line endings renders its values.
- [ ] A fence indented by up to three spaces renders its values.
- [ ] A `~~~epher` fence renders its values.
- [ ] A fence with no closing marker still renders (to the end of the
      note) rather than blanking the page.
- [ ] An empty epher fence shows an empty grid, not an error.
- [ ] Repeat the five checks in Live Preview: the same fence forms render
      values there, and an empty or comment-only fence shows source with
      no values.

## 16. Two byte-identical fences

Create `identical.md`:

````text
# Identical

```epher
x = 1
```

## Later

```epher
x = 1
```
````

- [ ] Both fences show `= 1`.
- [ ] Edit the second fence to `x = 2` and save: only the second fence
      changes. A re-rendered section must not steal the first fence's
      values, and a fence must not move in the note.
- [ ] Undo the edit: both fences show `= 1` again.
- [ ] In Live Preview, both fences show `= 1`; edit the second to
      `x = 2` and leave it: only the second fence changes.

## 17. Uninstall leaves the notes untouched

- [ ] In source mode, copy the text of `basics.md` before uninstalling.
- [ ] Disable and uninstall **epher** (Settings > Community plugins).
      With BRAT, also remove the beta plugin entry.
- [ ] Open `basics.md` in source mode: the text is byte-for-byte what it
      was. No result text, no marker and no metadata was written into it.
- [ ] Reading view shows the fences as ordinary code blocks again.
      Live Preview shows the same source, with no grid and no values.
- [ ] The plugin folder (and its `data.json`) is gone; no other file in
      the vault changed.

## Report

Record for each failure: the step, the Obsidian version and platform,
whether the theme was light or dark, and the exact message or a
screenshot. The release-two ticket is #367 and the spec is #362 in
`upyesp/epher`; the plugin repository is `upyesp/obsidian-epher`.

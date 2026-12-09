# Manual vault checklist

This is where the Obsidian adapter is verified. Obsidian is not installed
on the build machine and cannot run in CI, so a human runs these steps in
a real vault. Each check is a box; record the Obsidian version, the
platform and the plugin version beside a failure.

The plugin version is 0.9.33 and the vendored engine reports 0.9.33. The
three installed files are `main.js`, `manifest.json` and `styles.css`.

## Verification record

- 2026-12-09: Obsidian 1.15.1 on Windows. Plugin 0.9.33 installed with
  BRAT from the 0.9.33 release. Every desktop check in this document
  passed, including the uninstall check in section 16. Mobile (section
  13) has not been run yet.
- Released artifact: `main.js` 1,351,436 bytes, sha256
  `dc5aefd6133de3f998b8293afbb3bdfdca70442b1ab5f043280075b238abd05f`,
  built from `d09addf` on Node 22 in CI. A local Node 26 rebuild differs
  only in the gzip stream; the decompressed wasm is byte-identical.

## 0. Prepare a throwaway vault

Use a vault that does not hold work you care about, or a copy of one. The
plugin writes nothing into notes; the settings live in
`.obsidian/plugins/epher/data.json`.

- [ ] Obsidian is 1.4.0 or newer (Settings > About).
- [ ] The vault has no older epher plugin folder.

## 1. Install with BRAT

The repository is public, so BRAT works as soon as a release exists.

- [ ] Install BRAT from **Community plugins**, and enable it.
- [ ] BRAT > **Add a beta plugin**, enter `upyesp/obsidian-epher`, choose
      the latest release.
- [ ] Enable **epher** in Settings > Community plugins.
- [ ] The enabled version reads 0.9.33.

If no release exists yet, use the manual install and say so in the report.

## 2. Install manually

- [ ] Create `<vault>/.obsidian/plugins/epher/`.
- [ ] Copy exactly three files there: `main.js`, `manifest.json`,
      `styles.css` (from the release or from `dist/` after `pnpm package`).
- [ ] Restart Obsidian, then enable **epher** in Settings > Community
      plugins.
- [ ] Choose **epher** in the sidebar and confirm the version is 0.9.33.

Only one install path is needed; mark the other as not run.

## 3. Reading view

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
- [ ] Source mode still shows the fence as text (Reading view is the
      release-one surface; Live Preview is not expected to render it).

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

## 13. Mobile

- [ ] Sync or copy `basics.md` and `graph.md` to a phone or tablet with
      Obsidian 1.4.0 or newer, and install the same three files (BRAT is
      easiest).
- [ ] Reading view renders values and graphs on the device.
- [ ] The grid narrows to fit the screen; values stay aligned with their
      statements.
- [ ] Settings shows **epher** with the Automatic evaluation switch (the
      plugin is not desktop-only).
- [ ] If nothing renders on an iPhone or iPad, record the iOS version.
      The engine decode uses fflate, not `DecompressionStream`, so the
      plugin does not require iOS 16.4; an older device should still work.

## 14. Line endings and fence forms

- [ ] A note saved with CRLF line endings renders its values.
- [ ] A fence indented by up to three spaces renders its values.
- [ ] A `~~~epher` fence renders its values.
- [ ] A fence with no closing marker still renders (to the end of the
      note) rather than blanking the page.
- [ ] An empty epher fence shows an empty grid, not an error.

## 15. Two byte-identical fences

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

## 16. Uninstall leaves the notes untouched

- [ ] In source mode, copy the text of `basics.md` before uninstalling.
- [ ] Disable and uninstall **epher** (Settings > Community plugins).
      With BRAT, also remove the beta plugin entry.
- [ ] Open `basics.md` in source mode: the text is byte-for-byte what it
      was. No result text, no marker and no metadata was written into it.
- [ ] Reading view shows the fences as ordinary code blocks again.
- [ ] The plugin folder (and its `data.json`) is gone; no other file in
      the vault changed.

## Report

Record for each failure: the step, the Obsidian version and platform,
whether the theme was light or dark, and the exact message or a
screenshot. The ticket is #360 in `upyesp/epher`; the plugin repository is
`upyesp/obsidian-epher`.

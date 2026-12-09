# Release two automation pass

Release two was checked in a throwaway vault with Obsidian's developer
protocol and Playwright, not by hand. This record says what ran, what
passed, and what remains.

## Environment

- macOS 27.2.1, Obsidian 1.15.1.
- Plugin 0.9.34, engine 0.9.33.
- Throwaway vault with the three installed files copied manually.
- Build: `main.js` 1,351,811 bytes, sha256
  `ab2818ac9f7afc138ec6eba8aa9311fcfff8a6d1f6df6c56b229c0630d4254f6`,
  built locally on Node 26. The release workflow rebuilds on Node 22; the
  gzip stream can differ, the decompressed wasm does not.

## Method

A CDP/Playwright script opened notes, moved the editor cursor, clicked
grids, edited the buffer without saving, split panes, changed the theme,
and read the rendered DOM. The vault was reset between groups so old
tabs did not hide a failure. Evidence is in
`target/obsidian-release-0.9.34-evidence` in the epher workspace:
`release-a.json`, `release-b.json`, `release-c.json`, `release-d.json`
and the screenshots beside them.

## Passed

- Install and version: the enabled plugin reports 0.9.34 on engine
  0.9.33. Manual three-file install, so the BRAT path was not used.
- Reading view: `basics.md` shows `= 42`, `= 21`, `= 882`; toggling the
  same source leaf to Reading view still shows the values.
- Live Preview: the grid shows outside the cursor, the source shows
  inside it, a real click moves the cursor to the fence's first content
  line, and the grid returns when the cursor leaves.
- Unsaved edit: changing `width` to `4 * 7` without saving shows
  `= 28`, `= 14`, `= 392`; restoring the text restores the old values.
- Two panes: both panes show values, an edit in one follows in the
  other, and one pane in Reading view agrees with the source pane.
- Callout: a callout fence stays source-only in Live Preview and Reading
  view; a top-level fence with identical text still gets `= 1` and `= 2`,
  so the quoted block does not consume its entry.
- Themes: the grid renders in the default light and dark themes at the
  same width, with theme foreground and border colours.
- Definition across fences: `radius = 3` gives `= 3` and `= 28.274...`;
  changing it to 5 updates the second fence to `= 5` and `= 78.539...`;
  deleting the definition gives `unknown name: radius`.
- Graphs: two graph statements draw two SVGs; `1 / 0` shows its
  division-by-zero diagnostic.
- Statement cap: 202 projected statements (201 numbers plus a second
  fence) show the 200-statement cap line on both fences and no values.
- Byte cap: 131,073 projected bytes show the 128 KB cap line; removing
  one byte removes the cap and the comment-only fence has no values.
- Trap: the recursion shows the one-line failure on the visible fence,
  the second fence keeps its source, and a later note still evaluates.
- Expand control: a long value expands and collapses, and the click does
  not enter editing.
- Settings: turning Automatic evaluation off removes values; turning it
  on restores them.
- Identical fences: two `x = 1` fences both show `= 1`; editing the
  second to `x = 2` changes only the second.
- Line forms: CRLF, an indented fence, a tilde fence, an unclosed fence
  and an empty fence all render values or an empty grid as expected.
- Scroll: editing a value in a long note leaves the editor scroll
  position unchanged (measured delta 0).
- Other fences: `js` and `text` code blocks keep Obsidian's rendering.
- Uninstall: after disabling and uninstalling, the notes are byte-for-
  byte unchanged, the fences show ordinary code blocks, and no epher
  grid remains. The three files were reinstalled and enabled afterwards.

## Findings fixed during the pass

- A mode switch can leave the old rendering connected but hidden in the
  same pane. The hidden copy was consuming the payload entry, so the
  visible Reading view grid showed source only. The fix prefers the
  visible record for a fence in `matchableRecords`.
- A hidden tab of the same note could own the one-line trap message, so
  the visible tab showed none. The fix makes `firstRecord` prefer a
  visible block.

Both fixes are in `bd5dfec`, merged as `8010c1c`. The pass was rerun on
that build.

## Not run

- Mobile (section 14 of the manual checklist) and the phone check inside
  section 13. No phone or tablet was available.
- BRAT install (section 1); the manual three-file path was used.
- A human visual and screen-reader review. The pass reads DOM and takes
  screenshots; it does not replace a person looking at the result.
- Settings persistence across a full app restart, and the trap retry
  after editing only the prose. Release one covered the equivalent
  paths; release two did not change them.

## Known limitation

Fences inside callouts or other blockquotes stay source-only in both
modes. The engine projects only top-level fences; this is unchanged from
release one and is documented in the README.

# Brand icon

The community directory does not accept an uploaded icon. A listing picks a
glyph from Obsidian's built-in Lucide set, and `epher` uses **`sigma`** (chosen
at submission on 2026-12-10; `docs/listing/draft-listing.md` §2 records the
decision). The epher mark is therefore not the marketplace icon. These files
keep the product's own face rasterised, byte for byte, for surfaces that want
it: the README, the site, release notes, and any future directory that does
take an upload.

`docs/listing/draft-listing.md` §2 and ticket #5 describe the choice; this note
records what happened when the form turned out to have no upload slot.

## Files

| File                 | Size    | What it is                                     |
| -------------------- | ------- | ---------------------------------------------- |
| `epher-icon.svg`     | 1176 B  | Upstream source, copied unchanged (provenance)  |
| `epher-icon-512.png` | 19165 B | 512×512 raster of the mark                      |
| `epher-icon-128.png` | 4328 B  | 128×128 raster, for lists that render small     |

All three are 8-bit RGBA PNG at 72 dpi with a transparent surround: the rounded
tile (`rx=96` at 512) is the only opaque region, so the corners are transparent
rather than white. The glyph's bounding box sits 42 px from the left/right tile
edge and 57 px from the top/bottom, i.e. centred, never clipped.

`tests/icon.test.ts` asserts the committed PNGs are square, RGBA, non-blank
(read as a decoded bitmap, not just a file size), with alpha 0 at all four
corners and alpha 255 at the centre.

## Provenance

- Source: <https://epher.org/icon.svg>, sha256
  `12ba52a1d4f200f3b1191323921a1fdfb1e7b45c73696193368eb7b0b45a697f`,
  `viewBox="0 0 512 512"`, tile `#1c1c1e`, glyph `#fcfcfc`.
- Upstream variants (all three fetched 2026-12-10, none modified):
  - `icon.svg` (1176 B): dark tile, light glyph. This is also the site favicon.
  - `icon-light.svg` (974 B): light tile `#f5f5f7`, dark glyph `#1c1c1e`, for
    dark theme headers where a dark tile would disappear.
  - `icon-plain.svg` (939 B): transparent background, white glyph, for dark
    surfaces where a tile would fight the background.
- The standard dark tile is the variant used wherever the mark is rendered:
  light chrome is exactly the case it is drawn for, and the light and plain
  variants exist for surfaces we do not control here.
- Both PNGs are reproducible from the committed SVG with no network:

  ```sh
  cd docs/listing/icon
  rsvg-convert -w 512 -h 512 -o epher-icon-512.png epher-icon.svg
  rsvg-convert -w 128 -h 128 -o epher-icon-128.png epher-icon.svg
  ```

  Rasteriser: librsvg `rsvg-convert` 2.63.4 (cairo 1.18.6), on macOS arm64.
  `magick` renders the same SVG with a different antialiaser (0.33 % of pixels
  differ, all on glyph edges); rsvg is the reference output because it matches
  the browser, which is what the source SVG was drawn against.

## Why nothing here is uploaded

- The listing's icon is the Lucide `sigma` glyph, chosen in the directory's
  Edit-listing form. That form has an icon **picker**, not a file input.
- Its file inputs are for screenshots, which are a different slot and live in
  `docs/listing/screenshots/`.
- No build step reads this directory: the PNGs are brand assets, so they are
  not in `dist/` or the release assets.
- The counter (the hole inside the "e") in `icon.svg` and `icon-light.svg` is
  painted in the tile colour, not cut out with `fill-rule="evenodd"`; only
  `icon-plain.svg` uses a true hole. If a future surface ever puts the standard
  variant on a background other than its own tile, the counter would show as a
  dark patch, so transparent-background use is what `icon-plain.svg` is for.

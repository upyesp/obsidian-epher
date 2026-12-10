// The listing icon assets (ticket #5): the epher.org mark rasterised for the
// marketplace Edit-listing form. The committed PNGs are the deliverable, so
// they are what this test reads: no network, no rasteriser, just the bytes
// that #9 will upload.

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const DIR = "docs/listing/icon";

type Png = {
  width: number;
  height: number;
  /** RGBA per pixel, row-major. */
  pixels: Uint8Array;
};

/** Byte at `index`, or 0 past the end: `noUncheckedIndexedAccess` makes plain
 *  indexing `number | undefined`, and a decoder never reads out of bounds. */
function at(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0;
}

/** Minimal PNG reader for the single shape this repo commits from
 *  rsvg-convert: 8-bit RGBA, non-interlaced. Anything else fails loudly
 *  rather than being silently misread. */
function readPng(path: string): Png {
  const file = readFileSync(join(process.cwd(), path));
  expect(file.subarray(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );

  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset);
    const type = file.toString("ascii", offset + 4, offset + 8);
    const data = file.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect(at(data, 8), "bit depth").toBe(8);
      expect(at(data, 9), "colour type (6 = RGBA)").toBe(6);
      expect(at(data, 12), "interlace").toBe(0);
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = at(raw, y * (stride + 1));
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? at(pixels, y * stride + x - 4) : 0;
      const up = y > 0 ? at(pixels, (y - 1) * stride + x) : 0;
      const upLeft =
        x >= 4 && y > 0 ? at(pixels, (y - 1) * stride + x - 4) : 0;
      const value = at(line, x);
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        predicted = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else {
        expect(filter, `scanline ${y} filter`).toBe(0);
      }
      pixels[y * stride + x] = (value + predicted) & 0xff;
    }
  }

  return { width, height, pixels };
}

function alphaAt(png: Png, x: number, y: number): number {
  return at(png.pixels, (y * png.width + x) * 4 + 3);
}

const assets = [
  { path: `${DIR}/epher-icon-512.png`, size: 512 },
  { path: `${DIR}/epher-icon-128.png`, size: 128 },
];

describe("listing icon assets", () => {
  it("keeps the upstream SVG source for provenance", () => {
    const svg = readFileSync(join(process.cwd(), DIR, "epher-icon.svg"), "utf8");

    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).toContain('rx="96"');
  });

  it.each(assets)("$path is a $size square RGBA PNG", ({ path, size }) => {
    const png = readPng(path);

    expect({ width: png.width, height: png.height }).toEqual({
      width: size,
      height: size,
    });
  });

  it.each(assets)(
    "$path has transparent rounded corners and an opaque tile centre",
    ({ path, size }) => {
      const png = readPng(path);
      const last = size - 1;
      const corners: Array<[number, number]> = [
        [0, 0],
        [last, 0],
        [0, last],
        [last, last],
      ];
      for (const [x, y] of corners) {
        expect(alphaAt(png, x, y), `corner ${x},${y} alpha`).toBe(0);
      }
      // The tile is opaque everywhere outside the corner radius, and the glyph
      // sits on it, so the exact centre must be fully opaque.
      expect(alphaAt(png, size / 2, size / 2), "centre alpha").toBe(255);
    },
  );

  it.each(assets)("$path is a real drawing, not a blank tile", ({ path, size }) => {
    const bytes = readFileSync(join(process.cwd(), path)).length;
    // One bound per declared size: a blank tile compresses to almost nothing
    // and a photograph would blow the listing's weight budget.
    expect(bytes).toBeGreaterThan(size >= 512 ? 4000 : 1000);
    expect(bytes).toBeLessThan(size >= 512 ? 120000 : 40000);
  });
});

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeBase64Gzip } from "../src/inline";
import { createEngine } from "../src/engine";

const ROOT = process.cwd();
const VENDOR = join(ROOT, "vendor");
const wasm = readFileSync(join(VENDOR, "epher_hosted_bg.wasm"));

/** What the build does to the wasm: gzip, then base64. */
function inline(bytes: Uint8Array): string {
  return gzipSync(bytes, { level: 9 }).toString("base64");
}

describe("decodeBase64Gzip", () => {
  it("round-trips a small buffer", async () => {
    const original = new TextEncoder().encode("x = 6 * 7");
    const decoded = await decodeBase64Gzip(inline(original));

    expect([...decoded]).toEqual([...original]);
  });

  it("round-trips the vendored wasm byte for byte", async () => {
    const decoded = await decodeBase64Gzip(inline(wasm));

    expect(decoded.length).toBe(wasm.length);
    expect(Buffer.compare(Buffer.from(decoded), wasm)).toBe(0);
  });

  it("produces bytes the engine loads and analyzes with", async () => {
    const decoded = await decodeBase64Gzip(inline(wasm));
    const engine = createEngine(decoded);
    const markdown = readFileSync(join(VENDOR, "fixtures", "values.md"), "utf8");

    expect(engine.version).toBe("0.9.33");
    expect(engine.analyze(markdown).fences[0]?.values[0]?.label).toBe("= 42");
  });
});

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeBase64Gzip } from "../src/inline";
import { createEngine } from "../src/engine";
import { fixtureNote, vendorManifest } from "./fixtures";

const engineVersion = vendorManifest<{ engineVersion: string }>().engineVersion;

const wasm = readFileSync(join(process.cwd(), "vendor", "epher_hosted_bg.wasm"));

/** What the build does to the wasm: gzip, then base64. */
function inline(bytes: Uint8Array): string {
  return gzipSync(bytes, { level: 9 }).toString("base64");
}

describe("decodeBase64Gzip", () => {
  it("round-trips a small buffer", () => {
    const original = new TextEncoder().encode("x = 6 * 7");
    const decoded = decodeBase64Gzip(inline(original));

    expect([...decoded]).toEqual([...original]);
  });

  it("round-trips the vendored wasm byte for byte", () => {
    const decoded = decodeBase64Gzip(inline(wasm));

    expect(decoded.length).toBe(wasm.length);
    expect(Buffer.compare(Buffer.from(decoded), wasm)).toBe(0);
  });

  it("does not need DecompressionStream, which old WebKit lacks", () => {
    const globals = globalThis as { DecompressionStream?: unknown };
    const saved = globals.DecompressionStream;
    delete globals.DecompressionStream;
    try {
      const decoded = decodeBase64Gzip(inline(wasm));
      expect(decoded.length).toBe(wasm.length);
    } finally {
      globals.DecompressionStream = saved;
    }
  });

  it("produces bytes the engine loads and analyzes with", () => {
    const engine = createEngine(decodeBase64Gzip(inline(wasm)));

    expect(engine.version).toBe(engineVersion);
    expect(engine.analyze(fixtureNote("values")).fences[0]?.values[0]?.label).toBe("= 42");
  });
});

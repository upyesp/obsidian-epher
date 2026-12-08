// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createEngine, type Engine } from "../src/engine";
import { FIXTURES, fixtureNames, fixtureNote, fixturePayload, vendorManifest } from "./fixtures";

const manifest = vendorManifest<{ engineVersion: string }>();
const wasm = readFileSync(join(process.cwd(), "vendor", "epher_hosted_bg.wasm"));

describe("createEngine", () => {
  let engine: Engine;

  beforeAll(() => {
    engine = createEngine(wasm);
  });

  it("loads the vendored wasm and reports its pinned version", () => {
    expect(engine.version).toBe(manifest.engineVersion);
    expect(engine.version).toBe("0.9.33");
  });

  it("reproduces every fixture payload the Rust tests pin", () => {
    const names = fixtureNames();
    expect(names.length).toBeGreaterThan(0);

    for (const name of names) {
      const expected = fixturePayload(name);
      expect(engine.analyze(fixtureNote(name)), name).toEqual(expected);
    }
  });

  it("returns the parsed payload, not the JSON string", () => {
    const payload = engine.analyze(readFileSync(join(FIXTURES, "values.md"), "utf8"));

    expect(Array.isArray(payload.fences)).toBe(true);
    expect(payload.fences[0]?.values[0]?.label).toBe("= 42");
  });
});

describe("createEngine after a trap", () => {
  it("gives the next engine a fresh wasm instance", () => {
    const trapped = createEngine(wasm);
    expect(() =>
      trapped.analyze("```epher\ndef f(n) = f(n + 1)\nf(1)\n```\n"),
    ).toThrow();

    // The trapped instance's memory is unusable (the old engine traps
    // again), so recovery depends on a genuinely new instance.
    const recovered = createEngine(wasm);
    const payload = recovered.analyze("```epher\nx = 6 * 7\n```\n");

    expect(payload.fences[0]?.values[0]?.label).toBe("= 42");
  });
});

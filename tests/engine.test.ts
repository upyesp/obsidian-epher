// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createEngine, type Engine } from "../src/engine";

const ROOT = process.cwd();
const VENDOR = join(ROOT, "vendor");
const FIXTURES = join(VENDOR, "fixtures");
const manifest = JSON.parse(readFileSync(join(VENDOR, "manifest.json"), "utf8")) as {
  engineVersion: string;
};
const wasm = readFileSync(join(VENDOR, "epher_hosted_bg.wasm"));

const fixtureNames = readdirSync(FIXTURES)
  .filter((name) => name.endsWith(".md"))
  .map((name) => name.slice(0, -3))
  .sort();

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
    expect(fixtureNames.length).toBeGreaterThan(0);

    for (const name of fixtureNames) {
      const markdown = readFileSync(join(FIXTURES, `${name}.md`), "utf8");
      const expected = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));
      expect(engine.analyze(markdown), name).toEqual(expected);
    }
  });

  it("returns the parsed payload, not the JSON string", () => {
    const markdown = readFileSync(join(FIXTURES, "values.md"), "utf8");
    const payload = engine.analyze(markdown);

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

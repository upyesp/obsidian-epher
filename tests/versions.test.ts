// The version pair the plugin and its engine share (ADR-0100). The rule
// lives in scripts/versions.mjs, which `pnpm vendor`, `pnpm check:vendor`
// and the build all call, so the test and the release cannot disagree.

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PATCH_ESCAPES,
  compareVersions,
  patchEscapeError,
  parseVersion,
} from "../scripts/versions.mjs";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as T;
}

describe("patchEscapeError", () => {
  const engine = "0.9.33";

  it("accepts the engine version itself and the two escapes", () => {
    expect(patchEscapeError("0.9.33", engine)).toBeNull();
    expect(patchEscapeError("0.9.34", engine)).toBeNull();
    expect(patchEscapeError("0.9.35", engine)).toBeNull();
    expect(PATCH_ESCAPES).toBe(2);
  });

  it("refuses a third patch escape", () => {
    const problem = patchEscapeError("0.9.36", engine);

    expect(problem).toContain("0.9.36");
    expect(problem).toContain("at most 2");
  });

  it("refuses another major.minor", () => {
    const problem = patchEscapeError("0.10.33", engine);

    expect(problem).toContain("major.minor");
  });

  it("refuses a plugin that trails its engine", () => {
    expect(patchEscapeError("0.9.32", engine)).toContain("behind");
  });

  it("refuses a version that is not x.y.z", () => {
    expect(parseVersion("0.9")).toBeNull();
    expect(parseVersion("v0.9.33")).toBeNull();
    expect(patchEscapeError("0.9", engine)).toContain("not x.y.z");
  });
});

describe("compareVersions", () => {
  /** The parsed form the scripts compare; the literal keeps the expectation
   *  readable ("0.9.34 is above 0.9.33"), which is the whole point of a
   *  shared comparator. */
  const at = (version: string) => parseVersion(version)!;

  it("ranks versions by major, then minor, then patch", () => {
    expect(compareVersions(at("0.9.33"), at("0.9.33"))).toBe(0);
    expect(compareVersions(at("0.9.34"), at("0.9.33"))).toBeGreaterThan(0);
    expect(compareVersions(at("0.9.33"), at("0.9.34"))).toBeLessThan(0);
    expect(compareVersions(at("0.10.0"), at("0.9.99"))).toBeGreaterThan(0);
    expect(compareVersions(at("1.0.0"), at("0.99.99"))).toBeGreaterThan(0);
    expect(compareVersions(at("0.10.0"), at("0.10.0"))).toBe(0);
  });
});

describe("the committed version pair", () => {
  it("package.json, manifest.json, vendor/manifest.json and versions.json agree", () => {
    const plugin = readJson<{ version: string }>("package.json");
    const manifest = readJson<{ version: string; minAppVersion: string }>("manifest.json");
    const vendor = readJson<{ engineVersion: string }>("vendor/manifest.json");
    const versions = readJson<Record<string, string>>("versions.json");

    expect(manifest.version).toBe(plugin.version);
    expect(patchEscapeError(plugin.version, vendor.engineVersion)).toBeNull();
    expect(versions[manifest.version]).toBe(manifest.minAppVersion);
    // versions.json is cumulative: earlier plugin versions keep their
    // entries, and only the current version's mapping must agree here.
  });
});

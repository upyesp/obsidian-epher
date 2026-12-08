// The directory's manifest rules, checked by the build and tested here
// (scripts/manifest.mjs). The committed manifest must pass; each rule
// must still reject the thing it is there to catch.

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_DESCRIPTION, validateManifest } from "../scripts/manifest.mjs";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as T;
}

const plugin = { version: "0.9.33" };
const versions = { "0.9.33": "1.4.0" };
const manifest = {
  id: "epher",
  name: "epher",
  version: "0.9.33",
  minAppVersion: "1.4.0",
  description:
    "Add math code blocks to your notes. Evaluate math code blocks and graphs inside your notes.",
  author: "epher contributors",
  authorUrl: "https://epher.org",
  isDesktopOnly: false,
};

function check(overrides: Record<string, unknown> = {}): string[] {
  return validateManifest(plugin, { ...manifest, ...overrides }, versions);
}

describe("validateManifest on the committed manifest", () => {
  it("passes", () => {
    const committed = readJson<Record<string, unknown>>("manifest.json");
    const pkg = readJson<{ version: string }>("package.json");
    const committedVersions = readJson<Record<string, string>>("versions.json");

    expect(validateManifest(pkg, committed, committedVersions)).toEqual([]);
  });
});

describe("validateManifest directory rules", () => {
  it("accepts a lowercase hyphenated id", () => {
    expect(check({ id: "epher-notes" })).toEqual([]);
  });

  it("refuses an id with a digit", () => {
    expect(check({ id: "epher2" }).join()).toContain("lowercase letters and hyphens");
  });

  it("refuses an id that contains obsidian", () => {
    expect(check({ id: "obsidian-epher" }).join()).toContain("must not contain");
  });

  it("refuses an id that ends in plugin", () => {
    expect(check({ id: "epher-plugin" }).join()).toContain("end with");
  });

  it("refuses a name that contains Obsidian or Plugin", () => {
    expect(check({ name: "Obsidian epher" }).join()).toContain("Obsidian");
    expect(check({ name: "epher Plugin" }).join()).toContain("Plugin");
  });

  it("refuses a description that is not under 250 characters", () => {
    const long = `${"a".repeat(MAX_DESCRIPTION - 1)}.`;

    expect(long).toHaveLength(MAX_DESCRIPTION);
    expect(check({ description: long }).join()).toContain("under 250");
    expect(check({ description: `${"a".repeat(MAX_DESCRIPTION - 2)}.` })).toEqual([]);
  });

  it("refuses a description without a final period", () => {
    expect(check({ description: "A fence renderer" }).join()).toContain("period");
  });

  it("refuses an emoji in the description", () => {
    expect(check({ description: "Render fences in notes. \u{1F600}" }).join()).toContain("emoji");
  });

  it("refuses an em dash in the description", () => {
    expect(check({ description: "Render fences \u2014 in notes." }).join()).toContain("em dash");
  });
});

describe("validateManifest consistency", () => {
  it("refuses a manifest version different from package.json", () => {
    expect(check({ version: "0.9.34" }).join()).toContain("must equal package.json");
  });

  it("refuses a version missing from versions.json", () => {
    expect(validateManifest({ version: "0.9.34" }, { ...manifest, version: "0.9.34" }, versions).join()).toContain(
      "no entry",
    );
  });

  it("refuses a versions.json entry for another minAppVersion", () => {
    expect(validateManifest(plugin, manifest, { "0.9.33": "1.5.0" }).join()).toContain(
      "maps to 1.5.0",
    );
  });

  it("refuses a non-boolean isDesktopOnly", () => {
    expect(check({ isDesktopOnly: "false" }).join()).toContain("isDesktopOnly");
  });
});

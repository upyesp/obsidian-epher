// The train's two edits to this repository: the version bump the release
// contract needs, and the README pin that repeats it. Both are pure
// string/object transforms (scripts/train-apply.mjs) so the workflow's
// only job is to run them in order: versions, vendor, docs.

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bumpVersionFiles, pickPinDoc, syncPinSection } from "../scripts/train-apply.mjs";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as T;
}

const plugin = { name: "obsidian-epher", version: "0.9.33" };
const manifest = { id: "epher", version: "0.9.33", minAppVersion: "1.4.0" };
const versions = { "0.9.33": "1.4.0" };

describe("bumpVersionFiles", () => {
  it("moves package.json and manifest.json onto the train version and upserts the mapping", () => {
    const bumped = bumpVersionFiles({ plugin, manifest, versions }, "0.9.34", "0.9.34");

    expect(bumped.plugin.version).toBe("0.9.34");
    expect(bumped.manifest.version).toBe("0.9.34");
    expect(bumped.manifest.minAppVersion).toBe("1.4.0");
    // versions.json is cumulative (ADR-0002): earlier releases keep their
    // entries so an app below the current floor can still resolve them,
    // and the train version's mapping is upserted over any re-drive.
    expect(bumped.versions).toEqual({ "0.9.33": "1.4.0", "0.9.34": "1.4.0" });
  });

  it("leaves the caller's objects alone", () => {
    bumpVersionFiles({ plugin, manifest, versions }, "0.9.34", "0.9.34");

    expect(plugin.version).toBe("0.9.33");
    expect(manifest.version).toBe("0.9.33");
    expect(versions).toEqual({ "0.9.33": "1.4.0" });
  });

  it("keeps the floor when no minAppVersion is passed", () => {
    const bumped = bumpVersionFiles({ plugin, manifest, versions }, "0.9.34", "0.9.34");

    expect(bumped.manifest.minAppVersion).toBe("1.4.0");
    expect(bumped.versions["0.9.34"]).toBe("1.4.0");
  });

  it("writes a raised floor and its mapping together", () => {
    const bumped = bumpVersionFiles({ plugin, manifest, versions }, "0.9.34", "0.9.34", "1.13.0");

    expect(bumped.manifest.minAppVersion).toBe("1.13.0");
    expect(bumped.versions).toEqual({ "0.9.33": "1.4.0", "0.9.34": "1.13.0" });
  });

  it("refuses to write a version below the one already committed", () => {
    expect(() => bumpVersionFiles({ plugin, manifest, versions }, "0.9.32", "0.9.32")).toThrow(
      /already at 0.9.33/,
    );
  });

  it("refuses a committed mapping newer than the train version", () => {
    const future = { "0.9.35": "1.4.0" };

    expect(() => bumpVersionFiles({ plugin, manifest, versions: future }, "0.9.34", "0.9.34")).toThrow(
      /not below the train version/,
    );
  });

  it("refuses a versions.json key that is not a version", () => {
    const typo = { latest: "1.4.0" };

    expect(() => bumpVersionFiles({ plugin, manifest, versions: typo }, "0.9.34", "0.9.34")).toThrow(
      /not below the train version/,
    );
  });

  it("refuses a version the release rule forbids", () => {
    expect(() => bumpVersionFiles({ plugin, manifest, versions }, "0.9.36", "0.9.33")).toThrow(
      /at most 2/,
    );
    expect(() => bumpVersionFiles({ plugin, manifest, versions }, "0.10.33", "0.9.33")).toThrow(
      /major\.minor/,
    );
    expect(() => bumpVersionFiles({ plugin, manifest, versions }, "0.9", "0.9.33")).toThrow(
      /x\.y\.z/,
    );
  });
});

const readme = `# The plugin

## Engine pin

The plugin mirrors the epher train version. This tree pins engine
**0.9.33** and records one sha256 per vendored file in
[\`vendor/manifest.json\`](vendor/manifest.json):

| file | sha256 |
| --- | --- |
| \`epher_hosted_bg.wasm\` | \`${"a".repeat(64)}\` |
| \`epher_hosted.js\` | \`${"b".repeat(64)}\` |

## What ships

Nothing here mentions a version.
`;

const hash = (char: string) => char.repeat(64);

describe("syncPinSection", () => {
  it("rewrites the pinned version and every hash it lists", () => {
    const result = syncPinSection(readme, {
      version: "0.9.34",
      files: { "epher_hosted_bg.wasm": hash("c"), "epher_hosted.js": hash("d") },
    });

    expect(result.changed).toBe(true);
    expect(result.text).toContain("**0.9.34**");
    expect(result.text).toContain(`| \`epher_hosted_bg.wasm\` | \`${hash("c")}\` |`);
    expect(result.text).toContain(`| \`epher_hosted.js\` | \`${hash("d")}\` |`);
    expect(result.text).toContain("Nothing here mentions a version.");
    expect(result.warnings).toEqual([]);
  });

  it("is a no-op when the section already matches", () => {
    const result = syncPinSection(readme, {
      version: "0.9.33",
      files: { "epher_hosted_bg.wasm": hash("a"), "epher_hosted.js": hash("b") },
    });

    expect(result.changed).toBe(false);
    expect(result.text).toBe(readme);
  });

  it("warns instead of failing when another ticket moved the section", () => {
    const moved = "# The plugin\n\n## What ships\n\nNo pin here.\n";
    const result = syncPinSection(moved, { version: "0.9.34", files: {} });

    expect(result.changed).toBe(false);
    expect(result.text).toBe(moved);
    expect(result.warnings.join("\n")).toContain("Engine pin");
  });

  it("warns about a row the vendored manifest does not carry", () => {
    const result = syncPinSection(readme, {
      version: "0.9.34",
      files: { "epher_hosted_bg.wasm": hash("c") },
    });

    expect(result.changed).toBe(true);
    expect(result.warnings.join("\n")).toContain("epher_hosted.js");
    // The stale row is left visible rather than deleted.
    expect(result.text).toContain(`\`${hash("b")}\``);
  });

  it("warns about a vendored file the table does not list", () => {
    const result = syncPinSection(readme, {
      version: "0.9.34",
      files: {
        "epher_hosted_bg.wasm": hash("c"),
        "epher_hosted.js": hash("d"),
        "epher.prism.js": hash("e"),
        "fixtures/values.md": hash("f"),
      },
    });

    const warnings = result.warnings.join("\n");
    expect(warnings).toContain("epher.prism.js");
    expect(warnings).not.toContain("fixtures/values.md");
  });
});

describe("pickPinDoc", () => {
  it("prefers the developer docs and falls back to the README", () => {
    const pin = "# Developing\n\n## Engine pin\n\n**0.9.33**\n";
    const listing = "# epher for Obsidian\n\nNo pin here.\n";

    expect(
      pickPinDoc([
        { path: "docs/developing.md", text: pin },
        { path: "README.md", text: listing },
      ]),
    ).toEqual({ path: "docs/developing.md", text: pin });
    expect(
      pickPinDoc([
        { path: "docs/developing.md", text: listing },
        { path: "README.md", text: pin },
      ]),
    ).toEqual({ path: "README.md", text: pin });
    expect(pickPinDoc([{ path: "README.md", text: listing }])).toBeNull();
  });
});

describe("the committed docs", () => {
  it("carry the pin in exactly one document, matching vendor/manifest.json", () => {
    const vendor = readJson<{ engineVersion: string; files: Record<string, string> }>(
      "vendor/manifest.json",
    );
    const candidates = ["docs/developing.md", "README.md"].map((path) => ({
      path,
      text: readFileSync(join(process.cwd(), path), "utf8"),
    }));

    const pinDoc = pickPinDoc(candidates);
    expect(pinDoc?.path).toBe("docs/developing.md");

    const result = syncPinSection(pinDoc?.text ?? "", {
      version: vendor.engineVersion,
      files: vendor.files,
    });

    expect(result.warnings).toEqual([]);
    expect(result.changed).toBe(false);
  });
});

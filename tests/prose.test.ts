// ADR-0081 bans U+2014 in every project-authored text: the docs the
// directory reads, the developer notes, the workflows and their summaries,
// store listings, and code comments (the ADR names them). The epher site
// enforces the same rule with a script, so this is the plugin repository's
// half: one scan, no judgment calls.
//
// Out of scope, as in the ADR: vendored third-party code under vendor/
// follows upstream, and the agent harness under .agents/ is not epher
// content.

// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";

const EM_DASH = "\u2014";

/** Roots that hold project-authored text. Anything else (node_modules,
 *  dist, vendor, the generated main.js) is either not text or not ours. */
const ROOTS = ["README.md", "CONTRIBUTING.md", ".github", "docs", "scripts", "src", "tests"];

/** Text files. The listing screenshots and icons are bytes, not prose. */
const TEXT = new Set([".md", ".mjs", ".ts", ".tsx", ".yml", ".yaml", ".json", ".css", ".txt", ".svg"]);

function textFiles(path: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(join(process.cwd(), current), { withFileTypes: true })) {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) walk(next);
      else if (entry.isFile() && TEXT.has(extname(entry.name))) out.push(next);
    }
  };
  walk(path);
  return out;
}

const files = ROOTS.flatMap((root) => (root.endsWith(".md") ? [root] : textFiles(root)));

function offences(path: string): string[] {
  return readFileSync(join(process.cwd(), path), "utf8")
    .split("\n")
    .flatMap((line, index) =>
      line.includes(EM_DASH) ? [`${path}:${index + 1}: ${line.trim()}`] : [],
    );
}

describe("ADR-0081: no em-dash in project-authored text", () => {
  it("scans a set that includes the listing copy, the docs and the workflows", () => {
    expect(files).toContain("README.md");
    expect(files).toContain("CONTRIBUTING.md");
    expect(files).toContain("docs/developing.md");
    expect(files).toContain(".github/workflows/train.yml");
    expect(files).toContain("scripts/train.mjs");
    expect(files.some((file) => file.startsWith("vendor/"))).toBe(false);
  });

  it("finds U+2014 nowhere", () => {
    expect(files.flatMap(offences)).toEqual([]);
  });
});

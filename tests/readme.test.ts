// The directory excerpts README.md onto the listing page and rewrites its
// relative links. A dead image, HTML the excerpt strips, or a developer
// command in the user copy is a broken listing, so these checks pin the
// excerpt shape, and that the docs which left the README landed in docs/.

// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(join(process.cwd(), path), "utf8");
const exists = (path: string): boolean => existsSync(join(process.cwd(), path));

/** The markdown with fenced code removed: fences hold syntax, not prose. */
function prose(md: string): string {
  let fence = "";
  return md.split("\n").filter((line) => {
    const open = /^\s*(`{3,})/.exec(line);
    if (open === null) return fence === "";
    if (fence === "") fence = open[1]!;
    else if (open[1]!.length >= fence.length && line.trim() === open[1]) fence = "";
    return false;
  }).join("\n");
}

const body = prose(read("README.md"));
const images = [...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]!);
const links = [...body.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g)]
  .map((m) => m[1]!)
  .filter((href) => !/^(https?:|mailto:|#)/.test(href));

describe("README as the marketplace excerpt", () => {
  it("shows five screenshots, each a committed relative path", () => {
    expect(images).toHaveLength(5);
    for (const src of images) {
      expect(src).not.toMatch(/^(https?:|\/)/);
      expect(exists(src), src).toBe(true);
    }
  });

  it("has no relative link that 404s", () => {
    for (const href of links) expect(exists(href.split("#")[0]!), href).toBe(true);
  });

  it("keeps headings sentence case", () => {
    const proper = new Set(["Obsidian", "Preview", "WebAssembly", "Markdown", "MIT"]);
    for (const [, hashes, text] of body.matchAll(/^(#{1,6})\s+(.+)$/gm)) {
      for (const word of text!.replace(/[.,:;]$/, "").split(/\s+/).slice(1)) {
        if (!/^[A-Z]/.test(word)) continue;
        const bare = word.replace(/[^A-Za-z].*$/, "");
        expect(proper.has(bare), `${hashes} ${text}`).toBe(true);
      }
    }
  });

  it("has no raw HTML the excerpt would strip", () => {
    expect(body).not.toMatch(/<\/?[a-z][^>]*>/i);
  });

  it("opens with the decided description and no unshipped claim", () => {
    const paragraph = body
      .split("\n").map((line) => line.trim())
      .find((line) => line !== "" && !/^#|^!\[/.test(line))!;
    const sentence = /^[^.]*\./.exec(paragraph)![0];
    expect(sentence).toBe("Evaluate math inside your notes.");
    expect(sentence.length).toBeLessThanOrEqual(250);
    // The listing shows the manifest description under the name, so the
    // README's opening sentence must be that description's leading clause
    // exactly: no paraphrase, no drift.
    const { description } = JSON.parse(read("manifest.json")) as { description: string };
    expect(sentence).toBe(`${description.split(":")[0]}.`);
    expect(body).not.toMatch(/LaTeX|3D surfaces?/); // decision 2: verified-only copy
  });

  it("makes no claim the project has not verified", () => {
    // The listing copy is the artefact ticket #9 submits, so it is not
    // weakened to what 0.9.33 happens to do; instead it may never carry a
    // feature the plugin does not render. The two unverified items are LaTeX
    // and 3D surfaces (docs/listing/draft-listing.md, decision 2). Checked
    // over the whole file, fences included, so a code sample cannot smuggle
    // one in where the prose check above would not look.
    const whole = read("README.md");

    expect(whole).not.toMatch(/latex/i);
    expect(whole).not.toMatch(/\b3d\b/i);
  });

  it("carries no em-dash, per ADR-0081", () => {
    // tests/prose.test.ts scans the whole tree; this one keeps the listing
    // body, which is the text a marketplace reader actually meets, explicit.
    expect(read("README.md")).not.toContain("\u2014");
  });
});

describe("the developer docs that left the README", () => {
  it("live in docs/developing.md", () => {
    const dev = read("docs/developing.md");
    for (const heading of ["Status", "Requirements", "BRAT", "Engine pin", "Commands",
      "Updating the engine", "What ships", "Rendering contract", "Manual verification", "Layout"])
      expect(dev).toMatch(new RegExp(`^#{2,3} ${heading}$`, "m"));
  });
});

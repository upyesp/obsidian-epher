// The helpers every script entry point shares (scripts/cli.mjs): one
// argument parser and one JSON reader instead of a copy per script. These are
// the seam the four CLIs sit on, so the shapes that matter are pinned here:
// an empty option value, a repeated option, and help.

// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseArgv, readJson } from "../scripts/cli.mjs";

const spec = {
  prefix: "test",
  flags: ["--check", "--force"],
  options: ["--engine", "--released"],
};

describe("parseArgv", () => {
  it("collects flags and option values", () => {
    const parsed = parseArgv(["--check", "--force", "--engine", "v0.9.34"], spec);

    expect([...parsed.flags]).toEqual(["--check", "--force"]);
    expect(parsed.options.get("--engine")).toEqual(["v0.9.34"]);
    expect(parsed.help).toBe(false);
  });

  it("keeps an explicitly empty value, so 'nothing listed' is expressible", () => {
    // The train is run before this repository has any release at all, as
    // `--released ""`; refusing that value left the first scheduled run red.
    expect(parseArgv(["--released", ""], spec).options.get("--released")).toEqual([""]);
  });

  it("reports an option with no value as an empty string rather than swallowing the next flag", () => {
    expect(parseArgv(["--released"], spec).options.get("--released")).toEqual([""]);
    expect(parseArgv(["--engine", "--check"], spec).options.get("--engine")).toEqual([""]);
    expect([...parseArgv(["--engine", "--check"], spec).flags]).toEqual(["--check"]);
  });

  it("keeps every value of a repeated option, in order", () => {
    expect(
      parseArgv(["--released", "0.9.33", "--released", "0.9.34"], spec).options.get("--released"),
    ).toEqual(["0.9.33", "0.9.34"]);
  });

  it("recognises --help and -h", () => {
    expect(parseArgv(["--help"], spec).help).toBe(true);
    expect(parseArgv(["-h"], spec).help).toBe(true);
  });
});

describe("readJson", () => {
  it("parses a committed JSON file", () => {
    const manifest = readJson(join(process.cwd(), "manifest.json"));

    expect(manifest.id).toBe("epher");
    expect(manifest.version).toBe(
      (JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version: string })
        .version,
    );
  });

  it("names the path when the file is not JSON", () => {
    expect(() => readJson(join(process.cwd(), "README.md"))).toThrow(/README\.md/);
  });
});

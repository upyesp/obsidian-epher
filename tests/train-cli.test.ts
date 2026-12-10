// The planner CLI as the workflow runs it (scripts/train.mjs): the shapes
// that broke the first scheduled run. `--engine` pins the release, so these
// tests never reach the network; the tree is this repository's own.

// @vitest-environment node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as T;

/** A release this tree could carry: one patch past the vendored engine,
 *  except when the plugin's own escapes have already moved ahead of that
 *  (the review-fix releases do), where the plugin's version is the target
 *  the train resyncs to. Either way the decision is `vendor`, not a
 *  version line that would run backwards. */
const vendored = readJson<{ engineVersion: string }>("vendor/manifest.json").engineVersion;
const plugin = readJson<{ version: string }>("manifest.json").version;
const [major, minor, patch] = vendored.split(".").map(Number) as [number, number, number];
const onePatchOn = `${major}.${minor}.${patch + 1}`;
const pluginPatch = Number(plugin.split(".")[2]);
const nextEngine = pluginPatch > patch + 1 ? plugin : onePatchOn;

function plan(...args: string[]) {
  const run = spawnSync(process.execPath, ["scripts/train.mjs", "--check", ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

describe("train.mjs --released", () => {
  it("plans against a repository that has released nothing at all", () => {
    // `.github/workflows/train.yml` passes the tag list it read, which is
    // empty until the first release; `--released ""` used to be a value
    // error, so the first scheduled run would have failed before deciding.
    const result = plan("--engine", `v${nextEngine}`, "--released", "");

    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("released none");
    expect(result.stdout).toContain(`train: vendor ${nextEngine}`);
  });

  it("plans the same way when the empty list is a bare flag", () => {
    const result = plan("--engine", `v${nextEngine}`, "--released");

    expect(result.stdout).toContain("released none");
    expect(result.stdout).toContain(`train: vendor ${nextEngine}`);
  });

  it("skips a version that is already released", () => {
    const result = plan("--engine", `v${nextEngine}`, "--released", nextEngine);

    expect(result.stdout).toContain(`train: skip ${nextEngine}`);
    expect(result.stdout).toContain("already has a tag or release");
  });
});

describe("train.mjs exit codes", () => {
  it("exits 0 for a decision, so the workflow branches on the action word", () => {
    // A decision is not an error: skip, vendor and refuse all exit 0 and the
    // run fails on `action=refuse`, which is what keeps the summary written.
    expect(plan("--engine", `v${nextEngine}`).status).toBe(0);
    expect(plan("--engine", vendored).status).toBe(0);
    expect(plan("--engine", "0.9").status).toBe(0);
  });

  it("exits non-zero when the run itself is broken", () => {
    expect(plan("--engine", nextEngine, "--nonsense").status).toBe(1);
  });
});

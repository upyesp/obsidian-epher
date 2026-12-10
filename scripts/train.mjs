#!/usr/bin/env node
// The train: decide whether a new epher release should re-vendor this
// plugin, and with which version (ADR-0100). Pure decision functions live
// here; the workflow in .github/workflows/train.yml carries the decision
// out. Nothing in this module touches the network or the filesystem at
// import time, so the decision is unit-tested (tests/train.test.ts)
// instead of copied into YAML.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fail } from "./cli.mjs";
import { patchEscapeError, parseVersion } from "./versions.mjs";

/**
 * The engine tags its releases `v0.9.34`; the plugin's versions are bare.
 * One leading `v` on a full `x.y.z` is the only thing stripped, so an
 * unexpected tag shape reaches the planner and is refused there rather
 * than silently rewritten.
 *
 * @param {string} tag the release tag, e.g. "v0.9.34"
 * @returns {string} the version the plugin would mirror
 */
export function normalizeTag(tag) {
  return /^[vV]\d+\.\d+\.\d+$/.test(tag) ? tag.slice(1) : tag;
}

/** The process exit codes the workflow branches on. */
export const EXIT_CODES = { skip: 0, vendor: 10, refuse: 20 };

/**
 * @param {"skip" | "vendor" | "refuse"} action
 * @returns {number} 0 nothing to do, 10 re-vendor, 20 a human must decide
 */
export function exitCodeFor(action) {
  return EXIT_CODES[action];
}

/**
 * Decide what the train should do about one engine release.
 *
 * @param {object} state
 * @param {string} state.engineVersion the engine release's version, bare (normalizeTag)
 * @param {string} state.vendoredVersion the engine version in vendor/manifest.json
 * @param {string} state.pluginVersion package.json's version
 * @param {string[]} [state.releasedVersions] tags the plugin has already published
 * @param {boolean} [state.force] re-vendor even when the engine version is already vendored
 * @returns {{ action: "skip" | "vendor" | "refuse", trainVersion?: string, reason: string }}
 */
export function planTrain({
  engineVersion,
  vendoredVersion,
  pluginVersion,
  releasedVersions = [],
  force = false,
}) {
  // One train, one engine version: the plugin's version becomes the
  // engine's (ADR-0100). A patch escape is spent by the next train, not
  // carried forward, so the pair resyncs here and the rule check below
  // proves the result is one the release may publish.
  const trainVersion = engineVersion;

  // The plugin mirrors the train version, so the train version has to be
  // a version the plugin can carry: a bare x.y.z. A pre-release or an odd
  // tag has no meaning in this version line, and guessing one would put a
  // version in manifest.json that the directory cannot match to a tag.
  if (!parseVersion(engineVersion)) {
    return {
      action: "refuse",
      reason: `engine release ${JSON.stringify(engineVersion)} is not a bare x.y.z version; the plugin mirrors the train version, so only a final release can be vendored`,
    };
  }

  if (!force && engineVersion === vendoredVersion) {
    return {
      action: "skip",
      reason: `engine ${engineVersion} is already vendored; nothing to re-vendor`,
    };
  }

  if (releasedVersions.includes(engineVersion)) {
    return {
      action: "skip",
      trainVersion: engineVersion,
      reason: `version ${engineVersion} already has a tag or release; the train cannot publish it twice — a maintainer must bump the plugin version by hand and vendor it manually`,
    };
  }

  // A train re-vendors the engine version and resyncs the plugin to it
  // (ADR-0100: the next train resyncs the pair, so an escape is spent, not
  // carried forward). Versions only move forwards, though: if the plugin
  // already sits past the version this engine would resync it to, the
  // train cannot publish without breaking the release line, and a human
  // has to decide between an escape and waiting for the next engine tag.
  const plugin = parseVersion(pluginVersion);
  const train = parseVersion(trainVersion);
  if (plugin && train) {
    const ahead =
      plugin.major > train.major ||
      (plugin.major === train.major &&
        (plugin.minor > train.minor ||
          (plugin.minor === train.minor && plugin.patch > train.patch)));
    if (ahead) {
      return {
        action: "refuse",
        trainVersion,
        reason: `the plugin is already at ${pluginVersion}, past the ${trainVersion} this engine resyncs to; publishing ${trainVersion} now would move the version line backwards`,
      };
    }
  }

  // The computed version is checked with the one rule `pnpm vendor` and
  // `pnpm check:vendor` apply (scripts/versions.mjs), never with a copy of
  // it here: whatever the resync policy becomes, the train cannot plan a
  // pair the release would reject.
  const ruleProblem = patchEscapeError(trainVersion, engineVersion);
  if (ruleProblem) {
    return { action: "refuse", trainVersion, reason: `${ruleProblem}; the train cannot mirror this engine` };
  }

  return {
    action: "vendor",
    trainVersion: engineVersion,
    reason: `engine ${engineVersion} would be vendored as plugin ${engineVersion}`,
  };
}

// ---------------------------------------------------------------------
// The CLI. Everything above is pure; everything below reads the tree (and
// optionally the engine's releases) and is what .github/workflows/train.yml
// runs. The tests cover the planner, not these lines.

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const LATEST_RELEASE_URL = "https://api.github.com/repos/upyesp/epher/releases/latest";
const USAGE = `usage: node scripts/train.mjs [--check] [--engine <tag>] [--released <tags>] [--force] [--github-output]

  --check          decide (the default): print the plan and exit 0 skip, 10 vendor, 20 refuse
  --engine <tag>   the engine release to consider (default: the latest public release)
  --released <t>   comma- or whitespace-separated plugin tags that are already published
  --force          re-vendor even when the engine version is already vendored
  --github-output  write action/train_version/reason/engine_tag/engine_version to stdout
                   for $GITHUB_OUTPUT, and the human-readable lines to stderr`;

function parseArgs(argv) {
  const args = { engine: null, released: [], force: false, githubOutput: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--check") continue;
    if (arg === "--force") {
      args.force = true;
      continue;
    }
    if (arg === "--github-output") {
      args.githubOutput = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    }
    if (arg === "--engine" || arg === "--released") {
      const value = argv[index + 1];
      if (!value) fail("train", `${arg} needs a value`);
      index += 1;
      if (arg === "--engine") args.engine = value;
      else args.released.push(...value.split(/[\s,]+/).filter(Boolean));
      continue;
    }
    fail("train", `unknown argument: ${arg} (try --help)`);
  }
  return args;
}

/** The committed state the plan is made against. A package.json and a
 *  manifest.json that disagree would plan against the wrong version, so
 *  the CLI stops instead of opening a PR that check:vendor rejects. */
export function readState(root) {
  const read = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const plugin = read("package.json");
  const manifest = read("manifest.json");
  const vendor = read(join("vendor", "manifest.json"));
  if (plugin.version !== manifest.version) {
    fail(
      "train",
      `package.json is ${plugin.version}, manifest.json is ${manifest.version}; fix that before training`,
    );
  }
  return { pluginVersion: plugin.version, vendoredVersion: vendor.engineVersion };
}

/** The latest engine release, read without a credential. A token lifts the
 *  anonymous rate limit when the workflow happens to have one. */
async function latestEngineRelease() {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "obsidian-epher-train" };
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(LATEST_RELEASE_URL, { headers });
  if (!response.ok) {
    fail(
      "train",
      `GET ${LATEST_RELEASE_URL} answered ${response.status} ${response.statusText}; pass --engine <tag> to decide without the release lookup`,
    );
  }
  const release = await response.json();
  return { tag: release.tag_name, url: release.html_url ?? "" };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const state = readState(process.cwd());
  const release = args.engine ? { tag: args.engine, url: "" } : await latestEngineRelease();
  const engineVersion = normalizeTag(release.tag);
  const released = args.released.map((tag) => tag.replace(/^refs\/tags\//, ""));

  const plan = planTrain({
    engineVersion,
    vendoredVersion: state.vendoredVersion,
    pluginVersion: state.pluginVersion,
    releasedVersions: released,
    force: args.force,
  });

  const human = [
    `train: engine ${release.tag} (${engineVersion})${release.url ? ` ${release.url}` : ""}`,
    `train: vendored ${state.vendoredVersion}, plugin ${state.pluginVersion}, released ${released.length ? released.join(", ") : "none"}`,
    `train: ${plan.action}${plan.trainVersion ? ` ${plan.trainVersion}` : ""} — ${plan.reason}`,
  ];
  const stream = args.githubOutput ? process.stderr : process.stdout;
  for (const line of human) stream.write(`${line}\n`);

  if (args.githubOutput) {
    const output = {
      action: plan.action,
      train_version: plan.trainVersion ?? "",
      reason: plan.reason,
      engine_tag: release.tag,
      engine_version: engineVersion,
    };
    for (const [key, value] of Object.entries(output)) {
      process.stdout.write(`${key}=${String(value).replace(/\n/g, " ")}\n`);
    }
  }

  process.exitCode = exitCodeFor(plan.action);
}

// Importing this module (the tests) must not run the CLI.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

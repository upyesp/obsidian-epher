#!/usr/bin/env node
// The train's edits to this repository, as pure transforms plus a thin
// CLI: the version bump the release contract needs, and the released
// engine pin — the version and one sha256 per vendored file — wherever the
// committed docs keep it. Keeping them out of the YAML is what makes them
// testable (tests/train-apply.test.ts); the workflow only decides when to
// call them, which is the order versions → vendor → docs.
//
//   node scripts/train-apply.mjs --versions --version 0.9.34
//   node scripts/train-apply.mjs --docs
//
// Deliberately not touched: docs/manual-vault-checklist.md (a dated
// record of a verification run) and tests/ (the suite reads the versions
// from the tree, so a train never has to edit a test).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { fail } from "./cli.mjs";
import { patchEscapeError, parseVersion } from "./versions.mjs";

/** Write JSON the way the committed files are written: two spaces, one
 *  trailing newline, keys in their existing order. */
function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * The release contract's three version files, on one version (ADR-0100:
 * a train resyncs the pair, so the plugin takes the engine's version).
 * `versions.json` maps the version to `minAppVersion`, which a train does
 * not change; the committed file holds exactly one entry and
 * tests/versions.test.ts pins that shape.
 *
 * @param {{ plugin: { version: string }, manifest: { version: string, minAppVersion: string } }} files the parsed files
 * @param {string} version the train version
 * @param {string} [engineVersion] the engine the version must be legal against
 * @returns {{ plugin: { version: string }, manifest: { version: string, minAppVersion: string }, versions: Record<string, string> }}
 */
export function bumpVersionFiles({ plugin, manifest }, version, engineVersion = version) {
  const problem = patchEscapeError(version, engineVersion);
  if (problem) throw new Error(problem);

  const current = parseVersion(plugin.version);
  const next = parseVersion(version);
  if (current && next && !nextIsAtLeast(next, current)) {
    throw new Error(
      `the plugin is already at ${plugin.version}; a train never writes ${version} over it`,
    );
  }

  const nextManifest = { ...manifest, version };
  return {
    plugin: { ...plugin, version },
    manifest: nextManifest,
    versions: { [version]: nextManifest.minAppVersion },
  };
}

/**
 * @param {{ major: number, minor: number, patch: number }} a
 * @param {{ major: number, minor: number, patch: number }} b
 * @returns {boolean} whether a is b or later
 */
function nextIsAtLeast(a, b) {
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  return a.patch >= b.patch;
}

const PIN_HEADING = /^## Engine pin[ \t]*$/m;
const NEXT_HEADING = /^## /m;
const PINNED_VERSION = /\*\*\d+\.\d+\.\d+\*\*/;
const TABLE_ROW = /^(\| `([^`]+)` \| `)[0-9a-f]{64}(` \|)$/gm;

/**
 * Rewrite a document's "Engine pin" section — the bold version and the
 * hashes of the files it lists — from the freshly vendored manifest.
 *
 * The section is bounded by its heading and the next `## `, so prose
 * elsewhere is never touched. A section that is gone (another change may
 * move it to docs/developing.md) or a table that no longer matches the
 * vendored files is a warning, not a failure: a stale doc must not block
 * a release, but the pull request has to say so.
 *
 * @param {string} readme the committed document (docs/developing.md, or the README)
 * @param {{ version: string, files: Record<string, string> }} pin
 * @returns {{ text: string, changed: boolean, warnings: string[] }}
 */
export function syncPinSection(readme, { version, files }) {
  const warnings = [];
  const heading = PIN_HEADING.exec(readme);
  if (!heading) {
    return {
      text: readme,
      changed: false,
      warnings: [
        "the committed docs have no `## Engine pin` section any more; update the released engine pin by hand",
      ],
    };
  }

  const bodyStart = heading.index + heading[0].length;
  const next = NEXT_HEADING.exec(readme.slice(bodyStart));
  const bodyEnd = next ? bodyStart + next.index : readme.length;
  let body = readme.slice(bodyStart, bodyEnd);

  if (PINNED_VERSION.test(body)) {
    body = body.replace(PINNED_VERSION, `**${version}**`);
  } else {
    warnings.push("the Engine pin section states no bold version; update it by hand");
  }

  const listed = new Set();
  body = body.replace(TABLE_ROW, (line, prefix, path, suffix) => {
    const hash = files[path];
    if (!hash) {
      warnings.push(
        `the Engine pin table lists ${path}, which vendor/manifest.json does not carry; fix the table by hand`,
      );
      return line;
    }
    listed.add(path);
    return `${prefix}${hash}${suffix}`;
  });

  for (const path of Object.keys(files)) {
    if (path.startsWith("fixtures/")) continue;
    if (!listed.has(path)) {
      warnings.push(`vendor/manifest.json carries ${path}, which the Engine pin table does not list`);
    }
  }

  const text = readme.slice(0, bodyStart) + body + readme.slice(bodyEnd);
  return { text, changed: text !== readme, warnings };
}

/**
 * Which committed document carries the pin, in preference order: the
 * developer docs first (the pin moved there when the README became the
 * listing body), then the README for the tree that predates the move.
 *
 * @param {{ path: string, text: string }[]} candidates
 * @returns {string | null} the first path whose text has the section
 */
export function pickPinDoc(candidates) {
  for (const candidate of candidates) {
    if (PIN_HEADING.test(candidate.text)) return candidate.path;
  }
  return null;
}

function parseArgs(argv) {
  const args = { versions: false, docs: false, version: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--versions") args.versions = true;
    else if (arg === "--docs") args.docs = true;
    else if (arg === "--version") {
      args.version = argv[index + 1] ?? null;
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "usage: node scripts/train-apply.mjs --versions --version <x.y.z> | --docs\n\n" +
          "  --versions  write package.json, manifest.json and versions.json on the train version\n" +
          "  --docs      rewrite the Engine pin section of docs/developing.md (or the README)\n" +
          "              (run after pnpm vendor, so the hashes are the new ones)",
      );
      process.exit(0);
    } else fail("train-apply", `unknown argument: ${arg} (try --help)`);
  }
  if (!args.versions && !args.docs) fail("train-apply", "nothing to do: pass --versions, --docs or both");
  if (args.versions && !args.version) fail("train-apply", "--versions needs --version <x.y.z>");
  return args;
}

function readJson(root, path) {
  return JSON.parse(readFileSync(join(root, path), "utf8"));
}

function applyVersions(root, version) {
  const plugin = readJson(root, "package.json");
  const manifest = readJson(root, "manifest.json");
  const versions = readJson(root, "versions.json");

  if (manifest.version !== plugin.version) {
    fail(
      "train-apply",
      `package.json is ${plugin.version}, manifest.json is ${manifest.version}; they must agree before a train`,
    );
  }
  const other = Object.keys(versions).filter((key) => key !== manifest.version);
  if (other.length > 0) {
    fail(
      "train-apply",
      `versions.json carries ${other.join(", ")} as well as ${manifest.version}; the committed shape is one entry, fix it before training`,
    );
  }

  let bumped;
  try {
    bumped = bumpVersionFiles({ plugin, manifest }, version, version);
  } catch (error) {
    fail("train-apply", error.message);
  }

  writeFileSync(join(root, "package.json"), json(bumped.plugin));
  writeFileSync(join(root, "manifest.json"), json(bumped.manifest));
  writeFileSync(join(root, "versions.json"), json(bumped.versions));
  console.log(`train-apply: package.json, manifest.json and versions.json are on ${version}`);
}

function applyDocs(root) {
  const vendor = readJson(root, join("vendor", "manifest.json"));
  const candidates = ["docs/developing.md", "README.md"]
    .map((path) => join(root, path))
    .filter((path) => existsSync(path))
    .map((path) => ({ path, text: readFileSync(path, "utf8") }));

  const path = pickPinDoc(candidates);
  if (!path) {
    console.error(
      "train-apply: warning: no document carries a `## Engine pin` section; update the released engine pin by hand",
    );
    return;
  }

  const readme = candidates.find((candidate) => candidate.path === path).text;
  const result = syncPinSection(readme, { version: vendor.engineVersion, files: vendor.files });

  if (result.changed) {
    writeFileSync(path, result.text);
    console.log(`train-apply: ${relative(root, path)} Engine pin is on engine ${vendor.engineVersion}`);
  } else {
    console.log(
      `train-apply: ${relative(root, path)} Engine pin already matches engine ${vendor.engineVersion}`,
    );
  }
  for (const warning of result.warnings) console.error(`train-apply: warning: ${warning}`);
}

/**
 * @param {string} root
 * @param {string} path
 * @returns {string} the path as the log should show it
 */
function relative(root, path) {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}

function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  if (args.versions) applyVersions(root, args.version);
  if (args.docs) applyDocs(root);
}

// Importing this module (the tests) must not run the CLI.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

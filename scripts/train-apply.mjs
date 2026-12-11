#!/usr/bin/env node
// The train's edits to this repository, as pure transforms plus a thin
// CLI: the version bump the release contract needs, and the released
// engine pin: the version and one sha256 per vendored file, wherever the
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
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { fail, parseArgv, readJson } from "./cli.mjs";
import { compareVersions, parseVersion, patchEscapeError } from "./versions.mjs";

/** Write JSON the way the committed files are written: two spaces, one
 *  trailing newline, keys in their existing order. */
function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * The release contract's three version files, on one version (ADR-0100:
 * a train resyncs the pair, so the plugin takes the engine's version).
 * `versions.json` maps plugin versions to the minimum Obsidian version
 * each one needs (ADR-0002): a train upserts the train version's mapping
 * and keeps the earlier entries, so an app below the current floor can
 * still resolve the last release it meets. A committed entry newer than
 * the train version is refused: a train never carries a mapping for a
 * release that has not happened. `minAppVersion` is left alone unless
 * `minAppVersion` is passed, which raises the declared floor in the same
 * write that bumps the version, so manifest and mapping cannot disagree.
 *
 * @param {{ plugin: { version: string }, manifest: { version: string, minAppVersion: string }, versions?: Record<string, string> }} files the parsed files
 * @param {string} version the train version
 * @param {string} engineVersion the engine the version must be legal against
 * @param {string | null} [minAppVersion] the new declared floor, when the train raises it
 * @returns {{ plugin: { version: string }, manifest: { version: string, minAppVersion: string }, versions: Record<string, string> }}
 */
export function bumpVersionFiles({ plugin, manifest, versions = {} }, version, engineVersion, minAppVersion = null) {
  const problem = patchEscapeError(version, engineVersion);
  if (problem) throw new Error(problem);

  const current = parseVersion(plugin.version);
  const next = parseVersion(version);
  if (current && next && compareVersions(next, current) < 0) {
    throw new Error(
      `the plugin is already at ${plugin.version}; a train never writes ${version} over it`,
    );
  }

  // patchEscapeError above has already refused a version that is not
  // x.y.z, so `next` parses whenever it is set.
  const stale = Object.keys(versions).filter((key) => {
    const parsed = parseVersion(key);
    return !parsed || (next && compareVersions(parsed, next) > 0);
  });
  if (stale.length > 0) {
    throw new Error(
      `versions.json maps ${stale.join(", ")}, which is not below the train version ${version}; drop the entry or train the version it belongs to`,
    );
  }

  const nextManifest = {
    ...manifest,
    version,
    ...(minAppVersion ? { minAppVersion } : {}),
  };
  return {
    plugin: { ...plugin, version },
    manifest: nextManifest,
    // Earlier entries keep their keys and their order; the train version's
    // mapping is upserted, so a re-drive of the same train is a no-op here.
    versions: { ...versions, [version]: nextManifest.minAppVersion },
  };
}

const PIN_HEADING = /^## Engine pin[ \t]*$/m;
const NEXT_HEADING = /^## /m;
const PINNED_VERSION = /\*\*\d+\.\d+\.\d+\*\*/;
const TABLE_ROW = /^(\| `([^`]+)` \| `)[0-9a-f]{64}(` \|)$/gm;

/**
 * Rewrite a document's "Engine pin" section: the bold version and the
 * hashes of the files it lists, from the freshly vendored manifest.
 *
 * The section is bounded by its heading and the next `## `, so prose
 * elsewhere is never touched. A section that is gone (another change may
 * move it to docs/developing.md) or a table that no longer matches the
 * vendored files is a warning, not a failure: a stale doc must not block
 * a release, but the pull request has to say so.
 *
 * @param {string} doc the committed document's text (docs/developing.md, or the README)
 * @param {{ version: string, files: Record<string, string> }} pin
 * @returns {{ text: string, changed: boolean, warnings: string[] }}
 */
export function syncPinSection(doc, { version, files }) {
  const warnings = [];
  const heading = PIN_HEADING.exec(doc);
  if (!heading) {
    return {
      text: doc,
      changed: false,
      warnings: [
        "the committed docs have no `## Engine pin` section any more; update the released engine pin by hand",
      ],
    };
  }

  const bodyStart = heading.index + heading[0].length;
  const next = NEXT_HEADING.exec(doc.slice(bodyStart));
  const bodyEnd = next ? bodyStart + next.index : doc.length;
  let body = doc.slice(bodyStart, bodyEnd);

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

  const text = doc.slice(0, bodyStart) + body + doc.slice(bodyEnd);
  return { text, changed: text !== doc, warnings };
}

/**
 * Which committed document carries the pin, in preference order: the
 * developer docs first (the pin moved there when the README became the
 * listing body), then the README for the tree that predates the move.
 *
 * The document comes back whole, not as a path: the caller writes its text
 * and logs its path, and looking the candidate up again for its text is a
 * second search for something already found.
 *
 * @param {{ path: string, text: string }[]} candidates
 * @returns {{ path: string, text: string } | null} the first document whose text has the section
 */
export function pickPinDoc(candidates) {
  for (const candidate of candidates) {
    if (PIN_HEADING.test(candidate.text)) return candidate;
  }
  return null;
}

const USAGE =
  "usage: node scripts/train-apply.mjs --versions --version <x.y.z> [--min-app-version <x.y.z>] | --docs\n\n" +
  "  --versions  write package.json, manifest.json and versions.json on the train version\n" +
  "  --min-app-version <x.y.z>  raise manifest.json's floor in the same write; use it the\n" +
  "              one train that declares a new minimum Obsidian version (ADR-0002)\n" +
  "  --docs      rewrite the Engine pin section of docs/developing.md (or the README)\n" +
  "              (run after pnpm vendor, so the hashes are the new ones)";

function parseArgs(argv) {
  const { help, flags, options } = parseArgv(argv, {
    prefix: "train-apply",
    flags: ["--versions", "--docs"],
    options: ["--version", "--min-app-version"],
  });
  if (help) {
    console.log(USAGE);
    return null;
  }

  const args = {
    versions: flags.has("--versions"),
    docs: flags.has("--docs"),
    version: options.get("--version")?.at(-1) ?? null,
    minAppVersion: options.get("--min-app-version")?.at(-1) ?? null,
  };
  if (!args.versions && !args.docs) fail("train-apply", "nothing to do: pass --versions, --docs or both");
  if (args.versions && !args.version) fail("train-apply", "--versions needs --version <x.y.z>");
  if (args.minAppVersion && !args.versions) fail("train-apply", "--min-app-version travels with --versions");
  return args;
}

function applyVersions(root, version, minAppVersion) {
  const plugin = readJson(join(root, "package.json"));
  const manifest = readJson(join(root, "manifest.json"));
  const versions = readJson(join(root, "versions.json"));

  if (manifest.version !== plugin.version) {
    fail(
      "train-apply",
      `package.json is ${plugin.version}, manifest.json is ${manifest.version}; they must agree before a train`,
    );
  }

  let bumped;
  try {
    // The train writes the engine's own version (ADR-0100 resyncs the pair),
    // so the rule is asked about the pair about to be committed rather than
    // about a plugin escape the train never carries forward.
    bumped = bumpVersionFiles({ plugin, manifest, versions }, version, version, minAppVersion);
  } catch (error) {
    fail("train-apply", error.message);
  }

  writeFileSync(join(root, "package.json"), json(bumped.plugin));
  writeFileSync(join(root, "manifest.json"), json(bumped.manifest));
  writeFileSync(join(root, "versions.json"), json(bumped.versions));
  const floor = minAppVersion ? `, minAppVersion ${minAppVersion}` : "";
  console.log(`train-apply: package.json, manifest.json and versions.json are on ${version}${floor}`);
}

function applyDocs(root) {
  const vendor = readJson(join(root, "vendor", "manifest.json"));
  const pinDoc = pickPinDoc(
    ["docs/developing.md", "README.md"]
      .map((path) => join(root, path))
      .filter((path) => existsSync(path))
      .map((path) => ({ path, text: readFileSync(path, "utf8") })),
  );

  if (!pinDoc) {
    console.error(
      "train-apply: warning: no document carries a `## Engine pin` section; update the released engine pin by hand",
    );
    return;
  }

  const result = syncPinSection(pinDoc.text, {
    version: vendor.engineVersion,
    files: vendor.files,
  });
  const name = relative(root, pinDoc.path);

  if (result.changed) {
    writeFileSync(pinDoc.path, result.text);
    console.log(`train-apply: ${name} Engine pin is on engine ${vendor.engineVersion}`);
  } else {
    console.log(`train-apply: ${name} Engine pin already matches engine ${vendor.engineVersion}`);
  }
  for (const warning of result.warnings) console.error(`train-apply: warning: ${warning}`);
}

function main() {
  const root = process.cwd();
  const args = parseArgs(process.argv.slice(2));
  if (!args) return;
  if (args.versions) applyVersions(root, args.version, args.minAppVersion);
  if (args.docs) applyDocs(root);
}

// Importing this module (the tests) must not run the CLI.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

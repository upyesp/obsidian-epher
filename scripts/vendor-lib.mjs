// Shared vendoring helpers: hashing, the sorted manifest, and the drift
// check that both `scripts/check-vendor.mjs` and the build call.
//
// The vendored files are the engine artifact (ADR-0100): the wasm, the
// wasm-bindgen glue generated for it, the glue's package.json (so Node
// reads the glue as ESM), the shared Prism grammar and the fixture pairs
// the analysis contract is pinned against. The manifest records the
// engine version and one sha256 per file, with sorted keys and no
// timestamps.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { patchEscapeError } from "./versions.mjs";

export const VENDOR_DIR = "vendor";
export const MANIFEST_NAME = "manifest.json";

/** The sha256 of a buffer, lowercase hex. */
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** JSON with every object's keys sorted, two-space indent, final newline. */
export function sortedJson(value) {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}

/** Read and parse a JSON file with the path in the error message. */
export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`cannot read ${path}: ${error.message}`);
  }
}

/** Every regular file under `root`, as sorted forward-slash relative paths. */
export function walkFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) out.push(relative(root, path).split(sep).join("/"));
    }
  };
  walk(root);
  return out.sort();
}

/** The fixture pairs as `name.md` / `name.json`, in name order. */
export function fixturePairs(dir) {
  const names = readdirSync(dir).sort();
  const notes = names.filter((name) => name.endsWith(".md"));
  const payloads = names.filter((name) => name.endsWith(".json"));
  const errors = [];
  for (const note of notes) {
    const payload = `${note.slice(0, -3)}.json`;
    if (!payloads.includes(payload)) errors.push(`vendor/fixtures/${note} has no ${payload} beside it`);
  }
  for (const payload of payloads) {
    const note = `${payload.slice(0, -5)}.md`;
    if (!notes.includes(note)) errors.push(`vendor/fixtures/${payload} has no ${note} beside it`);
  }
  return {
    errors,
    notes: notes.map((note) => ({ note, payload: `${note.slice(0, -3)}.json` })),
  };
}

/**
 * Check the committed vendor directory against its manifest and the
 * plugin's version. Returns every problem found, so a caller can print
 * them all instead of stopping at the first.
 */
export function checkVendor(root) {
  const errors = [];
  const pkg = readJson(join(root, "package.json"));
  const pluginVersion = pkg.version;
  const manifestPath = join(root, VENDOR_DIR, MANIFEST_NAME);
  let manifest;
  try {
    manifest = readJson(manifestPath);
  } catch (error) {
    return {
      errors: [`${error.message} (run: pnpm vendor --from <epher checkout>)`],
      manifest: null,
      pluginVersion,
      size: 0,
    };
  }

  if (typeof manifest.engineVersion !== "string" || manifest.engineVersion === "") {
    errors.push("vendor/manifest.json carries no engineVersion");
  } else {
    const versionProblem = patchEscapeError(pluginVersion, manifest.engineVersion);
    if (versionProblem) {
      errors.push(`${versionProblem}; run: pnpm vendor --from <epher checkout>`);
    }
  }

  if (manifest.files === null || typeof manifest.files !== "object" || Array.isArray(manifest.files)) {
    return { errors: [...errors, "vendor/manifest.json has no files map"], manifest, pluginVersion, size: 0 };
  }

  const vendorRoot = join(root, VENDOR_DIR);
  let present;
  try {
    present = walkFiles(vendorRoot).filter((path) => path !== MANIFEST_NAME);
  } catch (error) {
    return { errors: [...errors, `${VENDOR_DIR}/ is missing: ${error.message}`], manifest, pluginVersion, size: 0 };
  }

  for (const path of present) {
    if (!(path in manifest.files)) {
      errors.push(`vendor/${path} is not recorded in the manifest; run: pnpm vendor --from <epher checkout>`);
    }
  }

  let size = 0;
  for (const [path, expected] of Object.entries(manifest.files)) {
    if (typeof expected !== "string" || !/^[0-9a-f]{64}$/.test(expected)) {
      errors.push(`vendor/manifest.json has an invalid sha256 for ${path}`);
      continue;
    }
    if (path.startsWith("/") || path.split("/").includes("..")) {
      errors.push(`vendor/manifest.json has an unsafe path: ${path}`);
      continue;
    }
    let bytes;
    try {
      bytes = readFileSync(join(vendorRoot, path));
    } catch {
      errors.push(`vendor/${path} is recorded but missing; run: pnpm vendor --from <epher checkout>`);
      continue;
    }
    size += bytes.length;
    const actual = sha256(bytes);
    if (actual !== expected) {
      errors.push(`vendor/${path} drifted: manifest ${expected}, file ${actual}; run: pnpm vendor --from <epher checkout>`);
    }
  }

  try {
    const pairs = fixturePairs(join(vendorRoot, "fixtures"));
    errors.push(...pairs.errors);
    if (pairs.notes.length === 0) errors.push("vendor/fixtures holds no fixture notes");
  } catch {
    errors.push("vendor/fixtures is missing");
  }

  const sortedFiles = Object.keys(manifest.files);
  const inOrder = [...sortedFiles].sort();
  if (sortedFiles.join("\n") !== inOrder.join("\n")) {
    errors.push("vendor/manifest.json file keys are not sorted");
  }

  return { errors, manifest, pluginVersion, size };
}

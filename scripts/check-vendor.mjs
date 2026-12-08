#!/usr/bin/env node
// Recompute every sha256 in vendor/manifest.json and fail on any drift.
// The build calls the same check, so a release cannot carry an artifact
// different from the one the manifest records.

import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkVendor } from "./vendor-lib.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const { errors, manifest, size } = checkVendor(ROOT);

if (errors.length > 0) {
  for (const error of errors) console.error(`check-vendor: ${error}`);
  console.error(`check-vendor: ${errors.length} problem(s)`);
  process.exit(1);
}

const count = Object.keys(manifest.files).length;
console.log(
  `check-vendor: engine ${manifest.engineVersion}, ${count} files, ${size} bytes, every sha256 matches`,
);

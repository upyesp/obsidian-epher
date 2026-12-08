#!/usr/bin/env node
// Assemble dist/: the three files Obsidian's installer reads, and
// nothing else. The release workflow attaches exactly this directory,
// and the community directory rejects a release that carries more.
//
// Run `pnpm package` (which builds first), never this file alone.

import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = join(ROOT, "dist");

/** The complete set of files an Obsidian plugin ships. */
const FILES = ["main.js", "manifest.json", "styles.css"];

function fail(message) {
  console.error(`package: ${message}`);
  process.exit(1);
}

for (const name of FILES) {
  let present = false;
  try {
    present = statSync(join(ROOT, name)).isFile();
  } catch {
    present = false;
  }
  if (!present) fail(`${name} is missing; run pnpm build first`);
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST);
for (const name of FILES) copyFileSync(join(ROOT, name), join(DIST, name));

const listing = readdirSync(DIST).sort();
const expected = [...FILES].sort();
if (listing.length !== expected.length || listing.some((name, index) => name !== expected[index])) {
  fail(`dist must hold exactly ${FILES.join(", ")}, found ${listing.join(", ")}`);
}

const sizes = FILES.map((name) => `${name} ${statSync(join(DIST, name)).size} bytes`);
console.log(`package: dist holds exactly ${FILES.join(", ")}`);
for (const line of sizes) console.log(`package: ${line}`);

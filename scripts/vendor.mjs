#!/usr/bin/env node
// Vendor the engine artifact, its glue, the shared Prism grammar and the
// fixture pairs from an epher checkout (ADR-0100), then write
// vendor/manifest.json with the engine version and one sha256 per file.
//
//   pnpm vendor --from ../epher
//
// The plugin's build never runs Rust and never uses the network; this
// script is the only way the artifact enters the repository, and it
// refuses a checkout whose version differs from the plugin's manifest.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MANIFEST_NAME, VENDOR_DIR, readJson, sha256, sortedJson, walkFiles } from "./vendor-lib.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STAGING = join(ROOT, ".vendor-tmp");

const ARTIFACT = "epher_hosted";

// The generated wasm-bindgen package, copied whole so the glue keeps its
// types and its `{"type":"module"}` marker.
const PKG_FILES = [
  `${ARTIFACT}_bg.wasm`,
  `${ARTIFACT}.js`,
  `${ARTIFACT}.d.ts`,
  `${ARTIFACT}_bg.wasm.d.ts`,
  "package.json",
];

function fail(message) {
  console.error(`vendor: ${message}`);
  process.exit(1);
}

function parseFrom(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--from") {
      const value = argv[index + 1];
      if (!value) fail("--from needs a path to an epher checkout");
      return value;
    }
    if (arg.startsWith("--from=")) return arg.slice("--from=".length);
    if (arg === "--help" || arg === "-h") {
      console.log("usage: pnpm vendor --from <epher checkout>");
      process.exit(0);
    }
    fail(`unknown argument: ${arg}`);
  }
  fail("missing --from <epher checkout>");
}

/** The `[package]` table's version line, without a TOML parser. */
function cargoPackageVersion(path) {
  const manifest = readFileSync(path, "utf8");
  const table = manifest.split(/^\[/m).find((part) => part.startsWith("package]"));
  const match = table?.match(/^version = "([^"]+)"$/m);
  if (!match) fail(`${path} carries no [package] version`);
  return match[1];
}

/** Load the built artifact and ask it its own version, so a stale pkg or
 *  a glue paired with another wasm is caught before it is vendored. */
async function artifactVersion(from) {
  const pkg = join(from, "crates", "hosted", "pkg");
  const glue = await import(pathToFileURL(join(pkg, `${ARTIFACT}.js`)).href);
  const wasm = readFileSync(join(pkg, `${ARTIFACT}_bg.wasm`));
  glue.initSync({ module: wasm });
  return glue.engine_version();
}

const from = resolve(parseFrom(process.argv.slice(2)));
const pkgDir = join(from, "crates", "hosted", "pkg");
const fixturesDir = join(from, "crates", "hosted", "fixtures");
const grammar = join(from, "clients", "shared", "epher.prism.js");

for (const path of [join(from, "VERSION"), pkgDir, fixturesDir, grammar]) {
  if (!existsSync(path)) fail(`${from} is not an epher checkout: ${path} is missing`);
}

const plugin = readJson(join(ROOT, "package.json"));
const manifest = readJson(join(ROOT, "manifest.json"));
if (plugin.version !== manifest.version) {
  fail(`package.json is ${plugin.version}, manifest.json is ${manifest.version}; they must agree`);
}

const epherVersion = readFileSync(join(from, "VERSION"), "utf8").trim();
const crateVersion = cargoPackageVersion(join(from, "crates", "hosted", "Cargo.toml"));
const engineVersion = await artifactVersion(from);

for (const [label, version] of [
  ["VERSION", epherVersion],
  ["crates/hosted/Cargo.toml", crateVersion],
  [`${ARTIFACT}.js engine_version()`, engineVersion],
]) {
  if (version !== plugin.version) {
    fail(`${label} says ${version}, the plugin's manifest says ${plugin.version}; nothing copied`);
  }
}

rmSync(STAGING, { recursive: true, force: true });
mkdirSync(join(STAGING, "fixtures"), { recursive: true });

try {
  for (const name of PKG_FILES) {
    cpSync(join(pkgDir, name), join(STAGING, name));
  }
  cpSync(grammar, join(STAGING, "epher.prism.js"));
  for (const name of ["epher_hosted_bg.wasm", "package.json"]) {
    if (!existsSync(join(STAGING, name))) fail(`the artifact is missing ${name}`);
  }

  const fixtures = readdirSync(fixturesDir)
    .filter((name) => name.endsWith(".md") || name.endsWith(".json"))
    .sort();
  if (fixtures.length === 0) fail(`${fixturesDir} holds no fixture notes`);
  for (const name of fixtures) {
    cpSync(join(fixturesDir, name), join(STAGING, "fixtures", basename(name)));
  }

  const files = {};
  for (const path of walkFiles(STAGING)) {
    files[path] = sha256(readFileSync(join(STAGING, path)));
  }

  writeFileSync(join(STAGING, MANIFEST_NAME), sortedJson({ engineVersion: plugin.version, files }));

  const vendor = join(ROOT, VENDOR_DIR);
  rmSync(vendor, { recursive: true, force: true });
  renameSync(STAGING, vendor);

  console.log(`vendored engine ${plugin.version} from ${from}`);
  for (const [path, hash] of Object.entries(files)) {
    console.log(`  ${hash.slice(0, 12)}  ${path}`);
  }
  console.log(`wrote ${VENDOR_DIR}/${MANIFEST_NAME} (${Object.keys(files).length} files)`);
} catch (error) {
  rmSync(STAGING, { recursive: true, force: true });
  fail(error.message);
}

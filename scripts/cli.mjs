// Shared helpers for the scripts: one failure shape, one file test, one JSON
// reader and one argument parser, so the entry points do not each carry
// their own copy.

import { readFileSync, statSync } from "node:fs";

/**
 * Print one prefixed line and exit non-zero.
 * @param {string} prefix the script's name, e.g. "build"
 * @param {string} message what went wrong
 * @returns {never}
 */
export function fail(prefix, message) {
  console.error(`${prefix}: ${message}`);
  process.exit(1);
}

/**
 * Whether `path` is a regular file.
 * @param {string} path
 * @returns {boolean}
 */
export function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Read and parse a JSON file, with the path in the error.
 * @param {string} path
 * @returns {any}
 */
export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`cannot read ${path}: ${error.message}`);
  }
}

/**
 * Split a script's arguments into the flags it takes and the values they
 * carry. One parser for every entry point, so `--name value`, `--help` and
 * an unknown argument behave the same everywhere.
 *
 * A flag passed twice is one flag. An option keeps every value it was given,
 * in order, so a repeated `--released` accumulates; an option at the end of
 * the line, or one followed by another `--` argument, carries `""`. The
 * caller decides what that means: "nothing listed" for `--released`, "a
 * value is missing" for `--engine`.
 *
 * @param {string[]} argv `process.argv.slice(2)`
 * @param {{ prefix: string, flags?: string[], options?: string[] }} spec
 * @returns {{ help: boolean, flags: Set<string>, options: Map<string, string[]> }}
 */
export function parseArgv(argv, { prefix, flags = [], options = [] }) {
  const parsed = { help: false, flags: new Set(), options: new Map() };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    } else if (flags.includes(arg)) {
      parsed.flags.add(arg);
    } else if (options.includes(arg)) {
      const next = argv[index + 1];
      let value = "";
      if (next !== undefined && !next.startsWith("--")) {
        value = next;
        index += 1;
      }
      parsed.options.set(arg, [...(parsed.options.get(arg) ?? []), value]);
    } else {
      fail(prefix, `unknown argument: ${arg} (try --help)`);
    }
  }
  return parsed;
}

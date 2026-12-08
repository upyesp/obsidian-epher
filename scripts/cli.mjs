// Shared helpers for the scripts: one failure shape and one file test, so
// the four entry points do not each carry their own copy.

import { statSync } from "node:fs";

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

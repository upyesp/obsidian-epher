// The vendored fixture pairs are the contract both halves are pinned
// against (ADR-0100): each `name.md` is a note, each `name.json` the
// payload the engine answers for it. Every suite reads the listing from
// here, so a new fixture is picked up everywhere at once.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const VENDOR = join(process.cwd(), "vendor");
export const FIXTURES = join(VENDOR, "fixtures");

/** The fixture names, sorted: each is a `.md` with a `.json` beside it. */
export function fixtureNames(): string[] {
  return readdirSync(FIXTURES)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3))
    .sort();
}

/** One fixture's note, verbatim. */
export function fixtureNote(name: string): string {
  return readFileSync(join(FIXTURES, `${name}.md`), "utf8");
}

/** One fixture's payload, parsed. */
export function fixturePayload<T>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as T;
}

/** The vendored engine manifest: the version and one sha256 per file. */
export function vendorManifest<T>(): T {
  return JSON.parse(readFileSync(join(VENDOR, "manifest.json"), "utf8")) as T;
}

// The engine seam (ADR-0100): the vendored wasm and the wasm-bindgen glue
// generated for it, behind one call. The host decodes the inlined bytes
// (see ./inline.ts), hands them here, and gets the analysis payload the
// renderer consumes.
//
// The glue arrives through a generated factory (scripts/glue-factory.mjs):
// wasm-bindgen keeps its instance in module scope and its `initSync` is a
// singleton, so a trapped instance could never be replaced. Every
// createEngine() call gets a fresh module scope instead, which is what
// makes the plugin's trap recovery possible.
//
// `initSync` never fetches: the plugin carries the wasm in main.js, so
// the glue's async loader is deliberately left out of the factory.

import { createGlue } from "virtual:epher-glue";
import type { CappedPayload } from "./caps.js";
import type { FenceEntry } from "./render.js";

/** The payload the engine returns for one note. `capped` is present only
 *  when a cap refused the note, in which case nothing was evaluated and
 *  every fence holds its source with empty results. */
export interface AnalysisPayload {
  capped?: CappedPayload;
  fences: FenceEntry[];
}

/** The loaded engine. */
export interface Engine {
  /** Analyze one note's markdown into the parsed payload. */
  analyze(markdown: string): AnalysisPayload;
  /** The pinned engine version the loaded wasm was built from. */
  version: string;
}

/**
 * Instantiate a fresh copy of the vendored wasm with a fresh copy of the
 * vendored glue.
 *
 * Each engine owns its wasm instance; the plugin keeps one at a time and
 * replaces it after a trap.
 */
export function createEngine(wasmBytes: Uint8Array): Engine {
  const glue = createGlue();
  glue.initSync({ module: wasmBytes });
  const version = glue.engine_version();

  return {
    version,
    analyze(markdown: string): AnalysisPayload {
      return JSON.parse(glue.analyze(markdown)) as AnalysisPayload;
    },
  };
}

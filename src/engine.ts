// The engine seam (ADR-0100): the vendored wasm and the wasm-bindgen glue
// generated for it, behind one call. The host decodes the inlined bytes
// (see ./inline.ts), hands them here, and gets the analysis payload the
// renderer consumes.
//
// `initSync` never fetches: the plugin carries the wasm in main.js, so
// the glue's async loader is deliberately unused and esbuild drops it.

import {
  analyze as analyzeMarkdown,
  engine_version as engineVersion,
  initSync,
} from "../vendor/epher_hosted.js";
import type { FenceEntry } from "./render.js";

/** One fence's values, diagnostics and graphs. The shape is the engine's
 *  contract, documented in the epher repository's crates/hosted/src/lib.rs. */

/** The payload the engine returns for one note. */
export interface AnalysisPayload {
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
 * Instantiate the vendored wasm with the vendored glue.
 *
 * The glue's `initSync` is idempotent, so calling this once per plugin
 * instance (and once per test process) is enough.
 */
export function createEngine(wasmBytes: Uint8Array): Engine {
  initSync({ module: wasmBytes });
  const version = engineVersion();

  return {
    version,
    analyze(markdown: string): AnalysisPayload {
      return JSON.parse(analyzeMarkdown(markdown)) as AnalysisPayload;
    },
  };
}

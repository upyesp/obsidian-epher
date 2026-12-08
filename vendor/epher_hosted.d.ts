/* tslint:disable */
/* eslint-disable */

/**
 * Analyze one note's markdown into the payload a hosted Extension
 * renders: the fences in document order, each with its values,
 * diagnostics and graphs (ADR-0100). A note over either cap answers
 * with `capped` and its source only, without evaluating.
 */
export function analyze(markdown: string): string;

/**
 * The engine version: the crate's own version, which the train keeps
 * equal to `VERSION`. The payload does not carry it; the plugin pins
 * the engine build when it vendors the wasm, and this answers a smoke
 * test's "is the loaded build the pinned one?".
 */
export function engine_version(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly analyze: (a: number, b: number) => [number, number];
    readonly engine_version: () => [number, number];
    readonly body_track: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly result_len: () => number;
    readonly sky_snapshot: (a: number, b: number, c: number, d: number) => number;
    readonly system_positions: (a: number) => number;
    readonly system_positions_len: () => number;
    readonly system_snapshot: (a: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;

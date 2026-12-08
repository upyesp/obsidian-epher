// Modules scripts/build.mjs generates while bundling. Declared here so
// `tsc --noEmit` and the editor see the same shapes esbuild supplies.

declare module "virtual:engine-inline" {
  /** The vendored wasm, gzipped and base64ed by the build. */
  export const wasmBase64: string;
}

declare module "virtual:epher-glue" {
  /** One wasm-bindgen glue namespace: its own wasm instance and its own
   *  `initSync`, `analyze` and `engine_version` over that instance. */
  export interface EpherGlue {
    initSync(options: { module: Uint8Array | WebAssembly.Module }): WebAssembly.Exports;
    analyze(markdown: string): string;
    engine_version(): string;
  }

  /** A fresh glue namespace. Each call owns a separate wasm instance. */
  export function createGlue(): EpherGlue;
}

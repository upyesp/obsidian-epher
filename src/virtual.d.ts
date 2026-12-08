// Modules scripts/build.mjs generates while bundling. Declared here so
// `tsc --noEmit` and the editor see the same shapes esbuild supplies.

declare module "virtual:engine-inline" {
  /** The vendored wasm, gzipped and base64ed by the build. */
  export const wasmBase64: string;
}

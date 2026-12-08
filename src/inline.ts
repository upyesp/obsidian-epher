// The other half of the engine seam: turn the wasm inlined into main.js
// back into bytes. The build gzips the vendored wasm and base64s it, so
// the plugin ships one file and never fetches a .wasm (ADR-0100).
//
// The decode is fflate's synchronous gunzip rather than the platform's
// `DecompressionStream`: that API only arrived in WebKit with iOS 16.4,
// and the plugin must load its engine on every phone and tablet Obsidian
// still supports (ticket #354).

import { gunzipSync } from "fflate";

/** Decode gzip-compressed base64 into the bytes it holds. Synchronous, and
 *  the same code on every platform, so a mobile engine load is one step. */
export function decodeBase64Gzip(base64: string): Uint8Array {
  return gunzipSync(base64ToBytes(base64));
}

/** `atob` gives a binary string; lift it into a byte array. */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

// The other half of the engine seam: turn the wasm inlined into main.js
// back into bytes. The build gzips the vendored wasm and base64s it, so
// the plugin ships one file and never fetches a .wasm (ADR-0100).

/** Decode gzip-compressed base64 into the bytes it holds. */
export async function decodeBase64Gzip(base64: string): Promise<Uint8Array> {
  const compressed = base64ToBytes(base64);
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decompressed = await new Response(stream).arrayBuffer();
  return new Uint8Array(decompressed);
}

/** `atob` gives a binary string; lift it into a byte array.
 *  The explicit buffer type keeps it acceptable as a BlobPart. */
function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

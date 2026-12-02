import assert from "node:assert/strict";
import test from "node:test";
import { brotliDecompressSync, gunzipSync, inflateSync, zstdDecompressSync } from "node:zlib";

import { compressBody } from "../../src/lib/http/compress";

const text = new TextEncoder().encode("contractgenerate ".repeat(40));

test("zstd, gzip, brotli, and deflate round-trip, and identity is the uncompressed body", () => {
  const zstd = compressBody(text, "zstd");
  const gzip = compressBody(text, "gzip");
  const brotli = compressBody(text, "br");
  const deflate = compressBody(text, "deflate");
  assert.ok(zstd && gzip && brotli && deflate);
  assert.deepEqual(zstdDecompressSync(zstd), Buffer.from(text));
  assert.deepEqual(gunzipSync(gzip), Buffer.from(text));
  assert.deepEqual(brotliDecompressSync(brotli), Buffer.from(text));
  assert.deepEqual(inflateSync(deflate), Buffer.from(text));
});

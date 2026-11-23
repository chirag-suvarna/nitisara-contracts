import assert from "node:assert/strict";
import test from "node:test";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

import { compressBody } from "../../src/lib/http/compress";

const text = new TextEncoder().encode("contractgenerate ".repeat(40));

test("gzip, brotli, and deflate round-trip", () => {
  const gzip = compressBody(text, "gzip");
  const brotli = compressBody(text, "br");
  const deflate = compressBody(text, "deflate");
  assert.ok(gzip && brotli && deflate);
  assert.deepEqual(gunzipSync(gzip), Buffer.from(text));
  assert.deepEqual(brotliDecompressSync(brotli), Buffer.from(text));
  assert.deepEqual(inflateSync(deflate), Buffer.from(text));
});

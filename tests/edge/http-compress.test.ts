import assert from "node:assert/strict";
import test from "node:test";

import { compressBody, negotiateEncoding } from "../../src/lib/http/compress";

test("accept-encoding prefers zstd, then brotli, then gzip, then deflate, and identity stays plain", () => {
  assert.equal(negotiateEncoding(null), null);
  assert.equal(negotiateEncoding(""), null);
  assert.equal(negotiateEncoding("identity"), null);
  assert.equal(negotiateEncoding("gzip, br"), "br");
  assert.equal(negotiateEncoding("zstd, br"), "zstd");
  assert.equal(negotiateEncoding("deflate, gzip"), "gzip");
  assert.equal(negotiateEncoding("gzip;q=1, br;q=0.1"), "gzip");
  assert.equal(negotiateEncoding("identity;q=1, gzip;q=0.2"), null);
  assert.equal(negotiateEncoding("*"), "zstd");
  assert.equal(negotiateEncoding("snappy"), null);
});

test("a body that does not shrink stays uncompressed", () => {
  const tiny = new Uint8Array([1]);
  assert.equal(compressBody(tiny, "gzip"), null);
  assert.equal(compressBody(tiny, "br"), null);
  assert.equal(compressBody(tiny, "deflate"), null);
  assert.equal(compressBody(tiny, "zstd"), null);
});

test("q=0 rejects a codec, a higher duplicate q wins, and equal identity does not", () => {
  assert.equal(negotiateEncoding("gzip;q=0"), null);
  assert.equal(negotiateEncoding("gzip;q=0.1, gzip;q=0.9"), "gzip");
  assert.equal(negotiateEncoding("identity;q=0.5, gzip;q=0.5"), "gzip");
  assert.equal(negotiateEncoding("br;q=0, gzip;q=0.2"), "gzip");
});

import assert from "node:assert/strict";
import test from "node:test";

import {
  API_BODY_LIMIT_BYTES,
  declaredLengthOverLimit,
  PayloadTooLargeError,
  readLimitedBytes,
  readLimitedFormData,
  readLimitedJson,
  readLimitedText,
  retryAfterSeconds,
} from "../../src/lib/http/limits";

test("declared content length fails closed when it is over the cap, negative, or not a number", () => {
  assert.equal(declaredLengthOverLimit(null), false);
  assert.equal(declaredLengthOverLimit(""), false);
  assert.equal(declaredLengthOverLimit("   "), false);
  assert.equal(declaredLengthOverLimit(String(API_BODY_LIMIT_BYTES)), false);
  assert.equal(declaredLengthOverLimit(String(API_BODY_LIMIT_BYTES + 1)), true);
  assert.equal(declaredLengthOverLimit("-1"), true);
  assert.equal(declaredLengthOverLimit("nope"), true);
  assert.equal(declaredLengthOverLimit("Infinity"), true);
});

test("a stream stops at the body cap", async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(API_BODY_LIMIT_BYTES));
      controller.enqueue(new Uint8Array([1]));
      controller.close();
    },
  });
  await assert.rejects(readLimitedBytes(stream), PayloadTooLargeError);
});

test("a missing stream is empty, an exact cap succeeds, and empty chunks are skipped", async () => {
  assert.equal((await readLimitedBytes(null)).byteLength, 0);

  const exact = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(API_BODY_LIMIT_BYTES));
      controller.close();
    },
  });
  assert.equal((await readLimitedBytes(exact)).byteLength, API_BODY_LIMIT_BYTES);

  const skipped = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array());
      controller.enqueue(new TextEncoder().encode("ok"));
      controller.close();
    },
  });
  assert.equal(new TextDecoder().decode(await readLimitedBytes(skipped)), "ok");
});

test("a declared length over the cap is rejected before the stream is read", async () => {
  const request = {
    headers: new Headers({ "content-length": String(API_BODY_LIMIT_BYTES + 1) }),
    body: {
      getReader() {
        throw new Error("stream was read");
      },
    },
  } as unknown as Request;
  await assert.rejects(readLimitedText(request), PayloadTooLargeError);
});

test("invalid json is a parse error", async () => {
  const request = new Request("https://example.invalid/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });
  await assert.rejects(readLimitedJson(request), SyntaxError);
});

test("a signed request can be read for verification without consuming its original body", async () => {
  const raw = ' { "text": "Test café" }\n';
  const request = new Request("https://example.invalid/api", { method: "POST", body: raw });
  assert.equal(await readLimitedText(request.clone()), raw);
  assert.deepEqual(await request.json(), { text: "Test café" });
  const oversized = new Request("https://example.invalid/api", {
    method: "POST",
    body: "x".repeat(API_BODY_LIMIT_BYTES + 1),
  });
  await assert.rejects(readLimitedText(oversized.clone()), PayloadTooLargeError);
});

test("multipart data is parsed only within both the declared and measured size limits", async () => {
  const form = new FormData();
  form.set("token", "token-for-test");
  const init = { method: "POST", body: form };
  const url = "https://example.invalid/api";
  await assert.rejects(readLimitedFormData(new Request(url, init)), PayloadTooLargeError);
  const request = new Request(url, { ...init, headers: { "content-length": "512" } });
  assert.equal((await readLimitedFormData(request)).get("token"), "token-for-test");

  form.set("token", "x".repeat(API_BODY_LIMIT_BYTES + 1));
  const oversized = new Request(url, { ...init, headers: { "content-length": "512" } });
  await assert.rejects(readLimitedFormData(oversized), PayloadTooLargeError);
});

test("retry-after is at least one second", () => {
  const now = 5_000;
  assert.equal(retryAfterSeconds(now, now), 1);
  assert.equal(retryAfterSeconds(now - 1, now), 1);
  assert.equal(retryAfterSeconds(now + 1, now), 1);
  assert.equal(retryAfterSeconds(now + 1000, now), 1);
  assert.equal(retryAfterSeconds(now + 1001, now), 2);
});

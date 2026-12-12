import assert from "node:assert/strict";
import test from "node:test";
import { Redis } from "@upstash/redis";

import { UPSTASH_REQUEST_TIMEOUT_MS, upstashRequestOptions } from "../../src/lib/upstash/redis-options";

test("Upstash requests use a bounded abort signal and one short retry", () => {
  const options = upstashRequestOptions();
  assert.equal(UPSTASH_REQUEST_TIMEOUT_MS, 3_000);
  assert.equal(options.retry.retries, 1);
  assert.equal(options.retry.backoff(), 50);
  assert.equal(options.signal().aborted, false);
});

test("Upstash timeout input is clamped and invalid values use the default", () => {
  const originalTimeout = AbortSignal.timeout;
  const durations: number[] = [];
  AbortSignal.timeout = ((duration: number) => {
    durations.push(duration);
    return originalTimeout(1);
  }) as typeof AbortSignal.timeout;
  try {
    upstashRequestOptions(-20).signal();
    upstashRequestOptions(0).signal();
    upstashRequestOptions(30_001).signal();
    upstashRequestOptions(Number.NaN).signal();
    upstashRequestOptions(Number.POSITIVE_INFINITY).signal();
    assert.deepEqual(durations, [1, 1, 30_000, UPSTASH_REQUEST_TIMEOUT_MS, UPSTASH_REQUEST_TIMEOUT_MS]);
  } finally {
    AbortSignal.timeout = originalTimeout;
  }
});

test("Upstash SDK uses the per-request deadline and fails after its bounded retry", async () => {
  const client = new Redis({
    url: "https://example.invalid",
    token: "token-for-test",
    ...upstashRequestOptions(10),
  });
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    const signal = init?.signal;
    assert.ok(signal instanceof AbortSignal);
    if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(signal.aborted, true);
    throw new DOMException("request timed out", "AbortError");
  };
  try {
    await assert.rejects(client.get("timeout-test"));
    assert.equal(calls, 1);

    calls = 0;
    const retryClient = new Redis({
      url: "https://example.invalid",
      token: "token-for-test",
      ...upstashRequestOptions(1_000),
    });
    globalThis.fetch = async () => {
      calls += 1;
      throw new TypeError("network unavailable");
    };
    await assert.rejects(retryClient.get("retry-test"));
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

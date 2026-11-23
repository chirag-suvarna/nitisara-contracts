import assert from "node:assert/strict";
import test from "node:test";

import { deliverEmail } from "../../src/lib/email/deliver";
import type { EmailMessage } from "../../src/lib/email/message";

const message: EmailMessage = {
  to: "person@example.com",
  from: "Nitisara <mail@example.com>",
  template: {
    id: "00000000-0000-4000-8000-000000000000",
    variables: {
      SUBJECT: "Status",
      EYEBROW: "Account update",
      TITLE: "Your account has an update",
      MESSAGE: "Hello",
      APP_NAME: "Nitisara",
      APP_URL: "https://example.invalid",
    },
  },
};

const url = "https://api.resend.com/emails";
const token = "token-for-test";

function mockFetch(status: number, payload: unknown): typeof fetch {
  return (async (input, init) => {
    assert.equal(String(input), url);
    assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${token}`);
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), message);
    return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("429 and 500 are retryable, and a malformed success is rejected", async () => {
  const retry = await deliverEmail(message, { fetchImpl: mockFetch(429, { message: "rate limited" }), token });
  assert.deepEqual(retry, { ok: false, error: "email_unavailable", retryable: true });

  const upstream = await deliverEmail(message, { fetchImpl: mockFetch(503, { message: "unavailable" }), token });
  assert.equal(upstream.ok, false);
  if (!upstream.ok) assert.equal(upstream.retryable, true);

  const bounced = await deliverEmail(message, {
    fetchImpl: mockFetch(200, { message: "invalid recipient" }),
    token,
  });
  assert.deepEqual(bounced, { ok: false, error: "email_rejected", retryable: false });
});

test("a thrown fetch is retryable and a client error is rejected", async () => {
  const thrown = await deliverEmail(message, {
    fetchImpl: (async () => {
      throw new Error("offline");
    }) as typeof fetch,
    token,
  });
  assert.deepEqual(thrown, { ok: false, error: "email_unavailable", retryable: true });

  const rejected = await deliverEmail(message, { fetchImpl: mockFetch(400, { message: "invalid" }), token });
  assert.deepEqual(rejected, { ok: false, error: "email_rejected", retryable: false });
});

test("bad JSON, null or missing ids, and client errors are rejected", async () => {
  const badJson = await deliverEmail(message, {
    fetchImpl: (async () => new Response("not-json", { status: 200 })) as typeof fetch,
    token,
  });
  assert.deepEqual(badJson, { ok: false, error: "email_rejected", retryable: false });

  const nullPayload = await deliverEmail(message, {
    fetchImpl: (async () => new Response("null", { status: 200 })) as typeof fetch,
    token,
  });
  assert.deepEqual(nullPayload, { ok: false, error: "email_rejected", retryable: false });

  const failed = await deliverEmail(message, {
    fetchImpl: mockFetch(200, { message: "invalid" }),
    token,
  });
  assert.deepEqual(failed, { ok: false, error: "email_rejected", retryable: false });

  const almost = await deliverEmail(message, {
    fetchImpl: mockFetch(499, { id: "email-1" }),
    token,
  });
  assert.deepEqual(almost, { ok: false, error: "email_rejected", retryable: false });

  const empty = await deliverEmail(message, {
    fetchImpl: mockFetch(200, { id: "email-2" }),
    token,
  });
  assert.deepEqual(empty, { ok: true, queued: ["email-2"] });
});

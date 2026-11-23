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
    return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("a successful Resend send returns its id and does not use another host", async () => {
  const result = await deliverEmail(message, {
    fetchImpl: mockFetch(200, { id: "email-1" }),
    token,
  });
  assert.deepEqual(result, { ok: true, queued: ["email-1"] });
});

test("a successful HTTP response without a Resend message id is rejected", async () => {
  const missing = await deliverEmail(message, {
    fetchImpl: mockFetch(200, {}),
    token,
  });
  assert.deepEqual(missing, { ok: false, error: "email_rejected", retryable: false });
});

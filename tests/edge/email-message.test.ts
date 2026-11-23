import assert from "node:assert/strict";
import test from "node:test";

import { buildEmailPayload, EMAIL_MESSAGE_MAX, EMAIL_SUBJECT_MAX, EmailMessageError } from "../../src/lib/email/message";

const valid = {
  to: "person@example.com",
  from: "Nitisara <mail@example.com>",
  templateId: "00000000-0000-4000-8000-000000000000",
  subject: "Status",
  eyebrow: "Account update",
  title: "Your account has an update",
  message: "Hello",
  appName: "Nitisara",
  appUrl: "https://example.invalid",
};

test("subjects, fields, recipients, and unsafe configuration are rejected", () => {
  assert.throws(() => buildEmailPayload({ ...valid, subject: "bad\nsubject" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, subject: "bad\rsubject" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, subject: "s".repeat(EMAIL_SUBJECT_MAX + 1) }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, to: "a@example.com,b@example.com" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, from: "Name\r\nBcc: person@example.com" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, cc: "other@example.com" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, bcc: "other@example.com" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, attachments: [] }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, eyebrow: " " }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, title: "" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, message: "\u0000hidden" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, message: "m".repeat(EMAIL_MESSAGE_MAX + 1) }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, templateId: "bad/id" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, appUrl: "javascript:alert(1)" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, appUrl: "https://example.invalid/path" }), EmailMessageError);
  assert.throws(() => buildEmailPayload({ ...valid, appUrl: "https://example.invalid/?to=person@example.com" }), EmailMessageError);
});

test("multiline messages accept normal newlines and normalize CRLF", () => {
  const result = buildEmailPayload({ ...valid, message: "first\r\nsecond\nthird" });
  assert.equal(result.template.variables.MESSAGE, "first\nsecond\nthird");
});

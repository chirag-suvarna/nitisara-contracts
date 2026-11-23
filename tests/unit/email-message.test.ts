import assert from "node:assert/strict";
import test from "node:test";

import { buildEmailPayload, emailSenderDomain, EMAIL_SUBJECT_MAX } from "../../src/lib/email/message";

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

test("a message uses the published Resend template contract", () => {
  const message = buildEmailPayload(valid);
  assert.deepEqual(Object.keys(message), ["to", "from", "template"]);
  assert.deepEqual(Object.keys(message.template), ["id", "variables"]);
  assert.deepEqual(Object.keys(message.template.variables), ["SUBJECT", "EYEBROW", "TITLE", "MESSAGE", "APP_NAME", "APP_URL"]);
  assert.equal(message.template.id, valid.templateId);
  assert.equal(message.template.variables.SUBJECT, "Status");
  assert.equal(message.template.variables.MESSAGE, "Hello");
  assert.equal(JSON.parse(JSON.stringify(message)).to, valid.to);
});

test("sender-domain checks accept display names without including the closing bracket", () => {
  assert.equal(emailSenderDomain("Nitisara <no-reply@nitisara.in>"), "nitisara.in");
  assert.equal(emailSenderDomain("no-reply@nitisara.in"), "nitisara.in");
  assert.equal(emailSenderDomain("Nitisara <invalid>"), null);
});

test("trusted template variables are escaped and multiline content is normalized", () => {
  const message = buildEmailPayload({
    ...valid,
    eyebrow: "A & <B>",
    title: "\"Update\"",
    message: "First line\r\n<script>alert('x')</script>",
    appName: "Nitisara's",
  });
  assert.equal(message.template.variables.EYEBROW, "A &amp; &lt;B&gt;");
  assert.equal(message.template.variables.TITLE, "&quot;Update&quot;");
  assert.equal(message.template.variables.MESSAGE, "First line\n&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
  assert.equal(message.template.variables.APP_NAME, "Nitisara&#39;s");
  assert.equal(message.template.variables.APP_URL, "https://example.invalid");
});

test("plain subjects preserve the provider limit and irrelevant null recipient fields", () => {
  const result = buildEmailPayload({
    ...valid,
    subject: "s".repeat(EMAIL_SUBJECT_MAX),
    cc: null,
    bcc: null,
    attachments: null,
  });
  assert.equal(result.template.variables.SUBJECT.length, EMAIL_SUBJECT_MAX);
});

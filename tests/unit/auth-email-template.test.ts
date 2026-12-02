import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const signupTemplate = readFileSync(
  new URL("../../supabase/templates/confirm-sign-up.html", import.meta.url),
  "utf8",
);
const signInTemplate = readFileSync(
  new URL("../../supabase/templates/magic-link-or-otp.html", import.meta.url),
  "utf8",
);
const resendHtml = readFileSync(
  new URL("../../resend/templates/transactional-message.html", import.meta.url),
  "utf8",
);
const resendText = readFileSync(
  new URL("../../resend/templates/transactional-message.txt", import.meta.url),
  "utf8",
);

function assertAccessibleEmailDocument(template: string): void {
  assert.match(template, /<html\s+lang="en"\s+dir="ltr">/i);
  assert.match(template, /<title>[^<]+<\/title>/i);
  assert.match(template, /<body\b[^>]*>\s*<div\b[^>]*lang="en"[^>]*dir="ltr"/i);
  assert.equal((template.match(/<h1\b/gi) ?? []).length, 1);

  const tables = [...template.matchAll(/<table\b[^>]*>/gi)].map(([table]) => table);
  assert.ok(tables.length > 0);
  assert.ok(tables.every((table) => /\brole="presentation"/i.test(table)));
}

test("signup and sign-in OTP emails use accessible code-only templates", () => {
  for (const template of [signupTemplate, signInTemplate]) {
    assertAccessibleEmailDocument(template);
    assert.equal((template.match(/{{\s*\.Token\s*}}/g) ?? []).length, 1);
    assert.doesNotMatch(template, /{{\s*\.ConfirmationURL\s*}}/);
    assert.doesNotMatch(template, /<a\b/i);
    assert.match(template, /single-use/);
    assert.match(template, /expires in 10 minutes/);
    assert.match(template, /never share/i);
  }
});

test("Resend transactional template keeps the escaped variable contract and a text alternative", () => {
  assertAccessibleEmailDocument(resendHtml);
  const htmlVariables = [...resendHtml.matchAll(/{{{\s*([A-Z_]+)\s*}}}/g)].map(([, name]) => name);
  const htmlVariableNames = ["SUBJECT", "EYEBROW", "TITLE", "MESSAGE", "APP_NAME", "APP_URL"];
  assert.deepEqual([...new Set(htmlVariables)].sort(), [...htmlVariableNames].sort());
  for (const name of ["TITLE", "MESSAGE", "APP_NAME", "APP_URL"]) {
    assert.ok(htmlVariables.includes(name), `missing ${name} in HTML template`);
    assert.match(resendText, new RegExp(`{{{\\s*${name}\\s*}}}`), `missing ${name} in text template`);
  }
  assert.match(resendHtml, /<a\b[^>]*href="{{{\s*APP_URL\s*}}}"[^>]*>[\s\S]*?Open {{{\s*APP_NAME\s*}}}<\/a>/);
  assert.match(resendHtml, /white-space:pre-line[^>]*>{{{\s*MESSAGE\s*}}}<\/div>/);
});

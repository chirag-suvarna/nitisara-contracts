import assert from "node:assert/strict";
import test from "node:test";

import {
  decodeDraftPdf,
  PDF_PREVIEW_ERROR,
  PDF_PREVIEW_MAX_ENCODED_LENGTH,
} from "../../src/lib/contracts/sla-intake/pdf-preview";

test("draft PDF preview accepts a real PDF payload, including line-wrapped base64", () => {
  const encoded = Buffer.from("%PDF-1.4\ntrailer").toString("base64");
  const wrapped = encoded.slice(0, 8) + "\n" + encoded.slice(8);
  const decoded = decodeDraftPdf(wrapped);
  assert.ok("bytes" in decoded);
  if (!("bytes" in decoded)) return;
  assert.equal(Buffer.from(decoded.bytes).toString("latin1").startsWith("%PDF-"), true);
});

test("draft PDF preview reports an unreadable payload instead of leaving the preview pending", () => {
  for (const encoded of ["", "   ", "A", "not pdf", Buffer.from("hello").toString("base64")]) {
    assert.deepEqual(decodeDraftPdf(encoded), { error: PDF_PREVIEW_ERROR });
  }
});

test("draft PDF preview enforces the encoded size boundary for valid PDF payloads", () => {
  const underLimitBytes = Buffer.alloc(1_124_997, 0x20);
  Buffer.from("%PDF-1.4\n").copy(underLimitBytes);
  const underLimit = underLimitBytes.toString("base64");
  assert.equal(underLimit.length, PDF_PREVIEW_MAX_ENCODED_LENGTH - 4);
  const decoded = decodeDraftPdf(underLimit);
  assert.ok("bytes" in decoded);
  if ("bytes" in decoded) assert.equal(decoded.bytes.length, underLimitBytes.length);

  const overLimitBytes = Buffer.alloc(1_125_003, 0x20);
  Buffer.from("%PDF-1.4\n").copy(overLimitBytes);
  const overLimit = overLimitBytes.toString("base64");
  assert.equal(overLimit.length, PDF_PREVIEW_MAX_ENCODED_LENGTH + 4);
  assert.deepEqual(decodeDraftPdf(overLimit), { error: PDF_PREVIEW_ERROR });
});

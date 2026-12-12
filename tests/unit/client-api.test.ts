import assert from "node:assert/strict";
import test from "node:test";

import { errorText } from "../../src/components/product/client-api";

test("PDF admission failures give neutral retry guidance for creation and saved-file downloads", () => {
  assert.equal(
    errorText({ error: "pdf_busy" }, "fallback"),
    "PDF generation is busy right now. Try again in a moment.",
  );
  assert.equal(
    errorText({ error: "pdf_unavailable" }, "fallback"),
    "PDF generation is unavailable right now. Try again shortly.",
  );
});

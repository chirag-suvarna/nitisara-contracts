import assert from "node:assert/strict";
import test from "node:test";

import { catalogTemplates } from "../../src/lib/contracts/catalog";
import {
  absolutePublicUrl,
  categoryForSlug,
  categoryPath,
  categorySlug,
  jsonLd,
  publicPagePaths,
  publicFaqForRiskReviewAvailability,
  publicSiteOrigin,
  PUBLIC_FAQ,
  SEO_CATEGORIES,
  templatePath,
} from "../../src/lib/seo/public-pages";

test("public SEO routes cover the built-in catalog and every contract category", () => {
  const paths = publicPagePaths();
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(paths.slice(0, 1), ["/"]);
  for (const path of ["/contracts", "/how-it-works", "/pricing", "/faq"]) assert.ok(paths.includes(path));
  assert.equal(paths.length, 5 + SEO_CATEGORIES.length + catalogTemplates().length);
  for (const category of SEO_CATEGORIES) assert.ok(paths.includes(categoryPath(category)));
  for (const template of catalogTemplates()) assert.ok(paths.includes(templatePath(template.id)));
});

test("category slugs only resolve to published catalogue categories", () => {
  assert.equal(categorySlug("Business"), "business");
  assert.equal(categoryForSlug("business"), "Business");
  assert.equal(categoryForSlug("intellectual-property"), null);
  assert.equal(categoryForSlug("real-estate"), null);
  assert.equal(categoryForSlug("unknown"), null);
  assert.equal(categoryForSlug("All"), null);
});

test("public FAQ copy reflects the unsigned risk-review release gate", () => {
  assert.deepEqual(publicFaqForRiskReviewAvailability(true), PUBLIC_FAQ);
  const production = publicFaqForRiskReviewAvailability(false);
  assert.match(production[0]?.answer ?? "", /before you sign in/i);
  assert.match(production[0]?.answer ?? "", /not active in production/i);
  assert.match(production[0]?.answer ?? "", /legal sign-off/i);
  assert.match(production[1]?.answer ?? "", /will not process party names or deal terms/i);
  assert.match(production[3]?.answer ?? "", /production does not return those explanations/i);
});

test("canonical origins use the configured site origin or the documented site default", () => {
  assert.equal(publicSiteOrigin("https://nitisara.in/"), "https://nitisara.in");
  assert.equal(publicSiteOrigin("http://127.0.0.1:3000/"), "http://127.0.0.1:3000");
  assert.equal(publicSiteOrigin("https://nitisara.in/extra"), "https://nitisara.in");
  assert.equal(publicSiteOrigin("http://example.invalid/"), "https://nitisara.in");
  assert.equal(absolutePublicUrl("/contracts/service-level-agreement", "https://nitisara.in/"), "https://nitisara.in/contracts/service-level-agreement");
  assert.equal(absolutePublicUrl("//example.invalid/path", "https://nitisara.in/"), "https://nitisara.in/example.invalid/path");
});

test("JSON-LD escapes markup delimiters before it is embedded in a script element", () => {
  const encoded = jsonLd({ text: "</script><img src=x>&\u2028" });
  assert.doesNotMatch(encoded, /[<>&]/);
  assert.ok(encoded.includes("\\u003c/script\\u003e"));
  assert.ok(encoded.includes("\\u0026"));
  assert.ok(encoded.includes("\\u2028"));
});

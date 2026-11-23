import assert from "node:assert/strict";
import test from "node:test";

import { catalogTemplates } from "../../src/lib/contracts/catalog";
import { publicShowcaseItems } from "../../src/lib/seo/showcase";
import { PUBLIC_SOCIAL_LINKS, publicSocialLinks } from "../../src/lib/seo/social-links";

test("public product preview uses only the SLA rule-pack wording and does not invent a risk", () => {
  const items = publicShowcaseItems(catalogTemplates());
  assert.equal(items.length, 1);

  const agreement = items[0];
  assert.equal(agreement.template.id, "service-level-agreement");
  assert.equal(agreement.template.name, "Service Level Agreement");
  assert.equal(agreement.template.clauses[0], "The Service Provider shall provide the services described in Part A of the Schedule to the Customer, with reasonable skill and care and in line with all laws that apply to it.");
  assert.equal(agreement.risk, null);
});

test("social footer stays hidden until valid official profile links are configured", () => {
  assert.deepEqual(PUBLIC_SOCIAL_LINKS, []);
  assert.deepEqual(publicSocialLinks(), []);
  assert.deepEqual(publicSocialLinks([
    { platform: "Instagram", href: "https://www.instagram.com/nitisara" },
    { platform: "YouTube", href: "https://youtu.be/example" },
    { platform: "LinkedIn", href: "http://linkedin.com/company/nitisara" },
    { platform: "X", href: "https://x.com.attacker.invalid/nitisara" },
    { platform: "Facebook", href: "https://facebook.com@attacker.invalid/nitisara" },
  ]), [
    { platform: "Instagram", href: "https://www.instagram.com/nitisara" },
    { platform: "YouTube", href: "https://youtu.be/example" },
  ]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Icon } from "../../src/components/product/icons";

test("the guest account icon renders as a decorative single-user glyph", () => {
  const markup = renderToStaticMarkup(createElement(Icon, { name: "user" }));

  assert.match(markup, /<svg[^>]*aria-hidden="true"/);
  assert.match(markup, /<path[^>]*d="M12 12a3\.5 3\.5/);
});

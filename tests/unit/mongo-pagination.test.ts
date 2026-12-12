import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  encodePageCursor,
  pageInfo,
  readPageRequest,
} from "../../src/lib/mongo/pagination";

const scope = "contracts:owner:user-1";

test("page requests default to 25 and accept bounded positive limits", () => {
  assert.deepEqual(readPageRequest(new URLSearchParams(), scope), {
    ok: true,
    page: { limit: DEFAULT_PAGE_SIZE, cursor: null },
  });
  assert.equal(readPageRequest(new URLSearchParams("limit=1"), scope).ok, true);
  assert.equal(readPageRequest(new URLSearchParams(`limit=${MAX_PAGE_SIZE}`), scope).ok, true);
  for (const value of ["0", "-1", "1.5", "101", "999", "abc", ""]) {
    assert.deepEqual(readPageRequest(new URLSearchParams(`limit=${value}`), scope), {
      ok: false,
      error: "invalid_limit",
    });
  }
});

test("cursor points round-trip and are bound to the owner and query scope", () => {
  const point = { sortValue: "2026-12-02T12:34:56.000Z", id: "contract-1" };
  const token = encodePageCursor(point, scope);
  assert.deepEqual(readPageRequest(new URLSearchParams(`cursor=${token}`), scope), {
    ok: true,
    page: { limit: DEFAULT_PAGE_SIZE, cursor: point },
  });
  assert.deepEqual(readPageRequest(new URLSearchParams(`cursor=${token}`), "contracts:owner:user-2"), {
    ok: false,
    error: "invalid_cursor",
  });
  assert.deepEqual(readPageRequest(new URLSearchParams("cursor=.."), scope), {
    ok: false,
    error: "invalid_cursor",
  });
});

test("page info carries an opaque continuation only when another page exists", () => {
  const info = pageInfo(25, true, { sortValue: "2026-12-02T12:34:56.000Z", id: "contract-1" }, scope);
  assert.equal(info.hasNextPage, true);
  assert.equal(info.limit, 25);
  assert.ok(info.nextCursor);
  assert.equal(readPageRequest(new URLSearchParams(`cursor=${info.nextCursor}`), scope).ok, true);
  assert.deepEqual(pageInfo(25, false, null, scope), { hasNextPage: false, nextCursor: null, limit: 25 });
});

test("keyset pages keep their position when newer rows arrive between requests", () => {
  const initial = ["2026-12-03|c", "2026-12-02|b", "2026-12-02|a", "2026-12-01|z"];
  const firstPage = initial.slice(0, 2);
  const [sortValue, id] = firstPage[1]!.split("|");
  const cursor = encodePageCursor({ sortValue: sortValue!, id: id! }, scope);
  const page = readPageRequest(new URLSearchParams(`cursor=${cursor}`), scope);
  assert.ok(page.ok);
  const after = ["2026-12-04|new", ...initial].filter((row) => {
    const [value, key] = row.split("|");
    return value! < page.page.cursor!.sortValue
      || (value === page.page.cursor!.sortValue && key! < page.page.cursor!.id);
  });
  assert.deepEqual(after, ["2026-12-02|a", "2026-12-01|z"]);
});

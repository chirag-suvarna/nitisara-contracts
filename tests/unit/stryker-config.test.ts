import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("mutation sandboxes exclude private and generated local state", async () => {
  const source = await readFile(new URL("../../stryker.config.mjs", import.meta.url), "utf8");

  assert.match(source, /ignorePatterns:\s*\[[^\]]*"\/\.env\*"[^\]]*"\*\*\/\.env\*"/);
  assert.match(source, /ignorePatterns:\s*\[[^\]]*"\/\.staging\/\*\*"/);
  assert.match(source, /ignorePatterns:\s*\[[^\]]*"\/\.vercel\/\*\*"/);
  assert.match(source, /ignorePatterns:\s*\[[^\]]*"\/\.stryker-tmp\/\*\*"/);
  assert.match(source, /tempDirName:\s*"\.stryker-tmp\/mutation-sandbox"/);
  assert.match(source, /cleanTempDir:\s*true/);
  assert.match(source, /jsonReporter:\s*\{\s*fileName:\s*"\.stryker-tmp\/mutation-final-no-go-node22\.json"/);
});

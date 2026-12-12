import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("typecheck includes application, tests and current Next types without stale output directories", () => {
  const config = JSON.parse(readFileSync(new URL("../../tsconfig.json", import.meta.url), "utf8")) as {
    include: string[];
  };

  assert.deepEqual(config.include, [
    "next-env.d.ts",
    "src/**/*.ts",
    "src/**/*.tsx",
    "scripts/**/*.ts",
    "tests/**/*.ts",
    "tests/**/*.tsx",
    "src/**/*.mts",
    ".next/types/**/*.ts",
    ".next/dev/types/**/*.ts",
  ]);
  assert.equal(config.include.some((pattern) => pattern.includes("playwright")), false);
});

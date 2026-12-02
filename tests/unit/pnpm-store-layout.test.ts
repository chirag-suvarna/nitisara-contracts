import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("pnpm keeps dependencies inside the Turbopack project root", () => {
  const workspaceConfig = readFileSync(new URL("../../pnpm-workspace.yaml", import.meta.url), "utf8");

  assert.match(
    workspaceConfig,
    /^nodeLinker:\s*hoisted\s*$/m,
    "the hoisted linker keeps dependencies inside Turbopack's filesystem root",
  );
});

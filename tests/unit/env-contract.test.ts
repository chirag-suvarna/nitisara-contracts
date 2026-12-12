import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { missingEnvExampleNames } from "../../src/lib/config/env-contract";

test("environment checker finds direct and configured source references", () => {
  const sources = [
    "process.env.DIRECT_KEY; process.env[\"BRACKET_KEY\"]; env.RECORD_KEY;",
    "envText(env, \"HELPER_KEY\");",
    "const REQUIRED: RequiredList = [{ service: \"test\", names: [\"LIST_KEY\"] }];",
    "const missingEnv = [\"CLI_KEY\"];",
    "process.env.NODE_ENV; process.env.NEXT_PHASE;",
  ];
  const example = ["DIRECT_KEY=", "BRACKET_KEY=", "RECORD_KEY=", "HELPER_KEY=", "CLI_KEY="].join("\n");

  assert.deepEqual(missingEnvExampleNames(sources, example), ["LIST_KEY"]);
});

test("new source environment names are reported without reading their values", () => {
  assert.deepEqual(missingEnvExampleNames(["process.env.NEW_RUNTIME_KEY"], "EXISTING_KEY=\n"), ["NEW_RUNTIME_KEY"]);
});

test("environment example declares the Supabase publishable key, not the unused legacy anon key", async () => {
  const example = await readFile(new URL("../../.env.example", import.meta.url), "utf8");
  assert.match(example, /^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$/mu);
  assert.doesNotMatch(example, /^NEXT_PUBLIC_SUPABASE_ANON_KEY=$/mu);
});

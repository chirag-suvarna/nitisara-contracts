import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function ignored(candidate: string): boolean {
  const result = spawnSync("git", ["check-ignore", "--no-index", "-q", "--", candidate], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(result.error, undefined, `git check-ignore failed to start for ${candidate}`);
  assert.ok(result.status === 0 || result.status === 1, `git check-ignore failed for ${candidate}: ${result.stderr}`);
  return result.status === 0;
}

test("blank environment templates remain trackable", () => {
  for (const candidate of [".env.example", ".env.production.example", ".env.staging.example"]) {
    assert.equal(ignored(candidate), false, `${candidate} must not be ignored`);
  }
});

test("actual environment files remain ignored", () => {
  for (const candidate of [".env.local", ".env.production", ".env.secrets"]) {
    assert.equal(ignored(candidate), true, `${candidate} must remain ignored`);
  }
});

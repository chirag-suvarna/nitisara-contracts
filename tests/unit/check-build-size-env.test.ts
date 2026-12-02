import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

test("build asset check uses NEXT_DIST_DIR from .env.local", () => {
  const temporaryRoot = resolve(tmpdir());
  const directory = mkdtempSync(join(temporaryRoot, "contractgenerate-build-size-"));
  try {
    mkdirSync(join(directory, "custom-build", "static"), { recursive: true });
    writeFileSync(join(directory, "custom-build", "static", "app.js"), "x");
    writeFileSync(join(directory, ".env.local"), "NEXT_DIST_DIR=custom-build\n");
    const env = { ...process.env };
    delete env.NEXT_DIST_DIR;
    env.NODE_ENV = "production";
    const result = spawnSync(process.execPath, [
      require.resolve("tsx/cli"),
      join(repositoryRoot, "scripts", "check-build-size.ts"),
    ], { cwd: directory, env, encoding: "utf8", timeout: 20_000 });

    assert.ok(!result.error, result.error?.message ?? "Build asset check did not exit");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Client JavaScript: 1 bytes across 1 files/);
  } finally {
    const resolvedDirectory = resolve(directory);
    assert.equal(dirname(resolvedDirectory), temporaryRoot);
    rmSync(resolvedDirectory, { recursive: true, force: true });
  }
});

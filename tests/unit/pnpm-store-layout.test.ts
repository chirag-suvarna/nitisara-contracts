import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("pnpm is pinned, keeps dependencies inside the Turbopack root, and applies patched overrides", () => {
  const workspaceConfig = readFileSync(new URL("../../pnpm-workspace.yaml", import.meta.url), "utf8");
  const packageConfig = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
    packageManager?: string;
    engines?: { node?: string };
    scripts?: Record<string, string>;
    overrides?: unknown;
  };
  const lockFile = readFileSync(new URL("../../pnpm-lock.yaml", import.meta.url), "utf8");
  const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const nodeVersion = readFileSync(new URL("../../.node-version", import.meta.url), "utf8").trim();
  const nvmrc = readFileSync(new URL("../../.nvmrc", import.meta.url), "utf8").trim();
  const runtimeGuard = readFileSync(new URL("../../scripts/require-node-runtime.mjs", import.meta.url), "utf8");
  const guardedPackageManager = /const expectedPackageManager = "([^"]+)";/u.exec(runtimeGuard)?.[1];

  assert.equal(packageConfig.packageManager, "pnpm@12.23.0");
  assert.equal(guardedPackageManager, packageConfig.packageManager, "the lifecycle guard must match the root package-manager pin");
  assert.equal(packageConfig.engines?.node, "22.x", "Vercel builds and functions must stay on Node 22");
  assert.equal(nodeVersion, "22.18.0");
  assert.equal(nvmrc, "22.18.0");
  assert.match(lockFile, /^lockfileVersion:\s*'9\.0'$/m);
  assert.match(lockFile, /packageManagerDependencies:\n\s+pnpm:\n\s+specifier: 12\.23\.0\n\s+version: 12\.23\.0/m);
  assert.match(workspaceConfig, /^nodeLinker:\s*hoisted\s*$/m);
  assert.match(workspaceConfig, /^overrides:\n  cross-spawn: \^7\.1\.0\n  glob: \^14\.0\.6\n  minimatch: \^11\.0\.8\n  qs: 6\.16\.2$/m);
  assert.equal(packageConfig.overrides, undefined, "pnpm settings must stay in pnpm-workspace.yaml");
  assert.match(lockFile, /^  glob@14\.\d+\.\d+:/m);
  assert.match(lockFile, /^  minimatch@11\.\d+\.\d+:/m);
  assert.match(lockFile, /^  cross-spawn@7\.1\.\d+:/m);
  assert.doesNotMatch(lockFile, /^  cross-spawn@7\.0\.\d+:/m);
  assert.match(workflow, /pnpm install --frozen-lockfile/);
  assert.match(workflow, /version:\s*12\.23\.0/);
  assert.match(workflow, /node-version:\s*"22\.18\.0"/);
  assert.match(workflow, /cache: pnpm/);
  assert.doesNotMatch(workflow, /npm ci|cache: npm|package-lock\.json/);
  assert.match(packageConfig.scripts?.prebuild ?? "", /require-node-runtime\.mjs/u);

  assert.throws(
    () => readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"),
    { code: "ENOENT" },
    "pnpm-lock.yaml is the single dependency lockfile",
  );
});

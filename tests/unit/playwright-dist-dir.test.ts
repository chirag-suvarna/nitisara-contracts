import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { cleanPlaywrightTypeIncludes } from "../../scripts/clean-playwright-types.mjs";
import playwrightDistDirectory from "../../scripts/playwright-dist.cjs";

test("Playwright isolates build output when NEXT_DIST_DIR has a trailing slash", async () => {
  const previous = process.env.NEXT_DIST_DIR;
  process.env.NEXT_DIST_DIR = ".next/";
  try {
    const [{ default: e2e }, { default: visual }] = await Promise.all([
      import("../../playwright.config"),
      import("../../tests/visual/playwright.config"),
    ]);
    const e2eServer = Array.isArray(e2e.webServer) ? e2e.webServer[0] : e2e.webServer;
    const visualServer = Array.isArray(visual.webServer) ? visual.webServer[0] : visual.webServer;

    assert.equal(e2eServer?.env?.NEXT_DIST_DIR, ".next-e2e");
    assert.equal(visualServer?.env?.NEXT_DIST_DIR, ".next-visual");
    assert.ok(e2e.globalTeardown);
    assert.ok(visual.globalTeardown);
    assert.match(e2eServer?.command ?? "", /^node scripts\/clear-playwright-dist\.mjs &&/);
    assert.match(visualServer?.command ?? "", /^node \.\.\/\.\.\/scripts\/clear-playwright-dist\.mjs &&/);
    assert.equal(e2eServer?.env?.NODE_PATH, join(process.cwd(), "node_modules"));
    assert.equal(visualServer?.env?.NODE_PATH, join(process.cwd(), "node_modules"));

    assert.equal(playwrightDistDirectory(undefined, "e2e"), ".next-playwright-e2e");
    assert.equal(playwrightDistDirectory(undefined, "visual"), ".next-playwright-visual");
  } finally {
    if (previous === undefined) delete process.env.NEXT_DIST_DIR;
    else process.env.NEXT_DIST_DIR = previous;
  }
});

test("Playwright teardown removes only type includes for its isolated output directories", async () => {
  const directory = await mkdtemp(join(process.cwd(), ".playwright-types-cleanup-"));
  const configPath = join(directory, "tsconfig.json");
  const config = {
    compilerOptions: { strict: true },
    include: [
      "src/**/*.ts",
      ".next/types/**/*.ts",
      ".next-e2e/dev/types/**/*.ts",
      ".next-e2e/dev/dev/types/**/*.ts",
      ".next-visual/dev/types/**/*.ts",
    ],
  };
  try {
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
    await cleanPlaywrightTypeIncludes(configPath, ".next/");
    const cleaned = JSON.parse(await readFile(configPath, "utf8")) as { include: string[] };
    assert.deepEqual(cleaned.include, ["src/**/*.ts", ".next/types/**/*.ts"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Playwright cleanup removes its isolated output and refuses paths outside the repository", async () => {
  const directory = await mkdtemp(join(process.cwd(), ".playwright-dist-cleanup-"));
  const output = join(directory, "generated-output");
  const script = join(process.cwd(), "scripts/clear-playwright-dist.mjs");
  const relativeOutput = relative(process.cwd(), output);

  try {
    await mkdir(output);
    await writeFile(join(output, "cache.txt"), "temporary test output");
    const clean = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", NODE_ENV: "test", NEXT_DIST_DIR: relativeOutput },
    });
    assert.equal(clean.status, 0, clean.stderr);
    await assert.rejects(access(output));

    const escape = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", NODE_ENV: "test", NEXT_DIST_DIR: "../outside-playwright-output" },
    });
    assert.notEqual(escape.status, 0);
    assert.match(escape.stderr, /must stay inside the project directory/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { defineConfig } from "@playwright/test";
import playwrightDistDirectory from "./scripts/playwright-dist.cjs";

const baseURL = "http://127.0.0.1:3141";
const distPrefix = process.env.NEXT_DIST_DIR;
// Next skips .env.local in test mode. Explicit blanks also mask app settings
// inherited from the shell or supplied by any of the other .env files.
const appEnv = Object.fromEntries(
  Array.from(readFileSync(".env.example", "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm), ([, key]) => [key, ""]),
);

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: join(tmpdir(), "contractgenerate-playwright-e2e"),
  globalTeardown: resolve(process.cwd(), "scripts/clean-playwright-types.mjs"),
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: "retain-on-failure" },
  webServer: {
    command: "node scripts/clear-playwright-dist.mjs && pnpm dev --hostname 127.0.0.1 --port 3141",
    url: `${baseURL}/api/health`,
    env: {
      ...appEnv,
      NODE_ENV: "test",
      NITISARA_CATALOG_FIXTURES: "1",
      NODE_PATH: join(process.cwd(), "node_modules"),
      NEXT_DIST_DIR: playwrightDistDirectory(distPrefix, "e2e"),
      NEXT_TELEMETRY_DISABLED: "1",
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:3142";
const distPrefix = process.env.NEXT_DIST_DIR;
export default defineConfig({
  testMatch: "protected.spec.ts",
  outputDir: join(tmpdir(), "contractgenerate-playwright-visual"),
  workers: 1,
  timeout: 90_000,
  use: { baseURL, reducedMotion: "reduce", colorScheme: "light" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "node ../../scripts/clear-playwright-dist.mjs && node ../../node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3142",
    url: baseURL,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_ENV: "test",
      NODE_PATH: join(process.cwd(), "node_modules"),
      NEXT_DIST_DIR: distPrefix ? `${distPrefix.replace(/[\\/]+$/, "")}-visual` : ".next-playwright-visual",
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

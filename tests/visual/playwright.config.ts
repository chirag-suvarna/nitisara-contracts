import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:3142";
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
    command: "node ../../node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3142",
    url: baseURL,
    env: { NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "test", NEXT_DIST_DIR: `.next-playwright-visual-${process.pid}` },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withSentryConfig } from "@sentry/nextjs/config";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  compress: true,
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  async headers() {
    const cache = "public, max-age=86400, stale-while-revalidate=604800";
    return [
      { source: "/media/:path*", headers: [{ key: "Cache-Control", value: cache }, { key: "Vary", value: "Accept-Encoding" }] },
      { source: "/mark.svg", headers: [{ key: "Cache-Control", value: cache }] },
    ];
  },
  turbopack: {
    root: rootDirectory,
  },
};

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryAuthToken,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  silent: !process.env.CI,
  sourcemaps: {
    disable: !sentryAuthToken,
  },
});

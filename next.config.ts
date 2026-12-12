import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withSentryConfig } from "@sentry/nextjs/config";
import { SECURITY_HEADERS } from "./src/lib/http/security-headers";
import { sentrySourceMapUploadEnabled } from "./src/lib/config/sentry-check";

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  compress: true,
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  async headers() {
    const cache = "public, max-age=86400, stale-while-revalidate=604800";
    return [
      {
        source: "/:path*",
        headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
      },
      { source: "/media/:path*", headers: [{ key: "Cache-Control", value: cache }, { key: "Vary", value: "Accept-Encoding" }] },
      { source: "/mark.svg", headers: [{ key: "Cache-Control", value: cache }] },
    ];
  },
  turbopack: {
    root: rootDirectory,
  },
};

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const uploadSentrySourceMaps = sentrySourceMapUploadEnabled(
  sentryAuthToken ?? null,
  process.env.SENTRY_ORG ?? null,
  process.env.SENTRY_PROJECT ?? null,
  process.env.CI ?? null,
  process.env.VERCEL ?? null,
);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryAuthToken,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  silent: !process.env.CI,
  sourcemaps: {
    disable: !uploadSentrySourceMaps,
  },
});

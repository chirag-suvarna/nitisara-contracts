import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";

import { buildEmailPayload } from "../../src/lib/email/message";
import { prepareGraphql } from "../../src/lib/graphql/schema";
import { clientIp } from "../../src/lib/http/client-ip";
import { compressBody, negotiateEncoding } from "../../src/lib/http/compress";
import { jsonResponse } from "../../src/lib/http/respond";
import { type LatencyReport, LatencyRing, ping } from "../../src/lib/perf/latency";

const OPS = 2000;
const CONCURRENCY = 8;
const P99_LIMIT_NS = 100_000_000;

function assertReport(report: LatencyReport, count: number): void {
  expect(report.count).toBe(count);
  expect(report.min).toBeLessThanOrEqual(report.p50);
  expect(report.p50).toBeLessThanOrEqual(report.p95);
  expect(report.p95).toBeLessThanOrEqual(report.p99);
  expect(report.p99).toBeLessThanOrEqual(report.max);
  expect(Number.isFinite(report.mean)).toBe(true);
  expect(report.p99).toBeLessThan(P99_LIMIT_NS);
}

it("keeps local helpers correct across a fixed in-process load", async () => {
  const request = new Request("https://example.invalid/api/v1", {
    headers: {
      "x-forwarded-for": " 203.0.113.1, 198.51.100.2",
      "accept-encoding": "gzip",
    },
  });
  const plain = new TextEncoder().encode(`contractgenerate ${"status ".repeat(32)}`);
  const email = {
    to: "person@example.invalid",
    from: "Status <status@example.invalid>",
    templateId: "00000000-0000-4000-8000-000000000000",
    subject: "Status",
    eyebrow: "Account update",
    title: "Your account has an update",
    message: "Hello",
    appName: "Contractgenerate",
    appUrl: "https://example.invalid",
    cc: null,
    bcc: null,
    attachments: null,
  };
  const ring = new LatencyRing(8192);
  const share = Math.ceil(OPS / CONCURRENCY);

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async (_, index) => {
      const begin = index * share;
      const end = Math.min(OPS, begin + share);
      for (let step = begin; step < end; step++) {
        const sample = ping(() => {
          if (clientIp(request) !== "203.0.113.1") throw new Error("client ip");
          if (negotiateEncoding("gzip, br;q=0.5") !== "gzip") throw new Error("negotiate");
          const prepared = prepareGraphql({ query: "{ service { name version } }" });
          if (!prepared || prepared.variables !== undefined) throw new Error("graphql");
          const message = buildEmailPayload(email);
          if (
            message.to !== email.to
            || message.from !== email.from
            || message.template.id !== email.templateId
            || message.template.variables.MESSAGE !== email.message
          ) throw new Error("email");
          const compressed = compressBody(plain, "gzip");
          if (!compressed) throw new Error("gzip");
          const inflated = gunzipSync(compressed);
          if (Buffer.compare(inflated, Buffer.from(plain)) !== 0) throw new Error("gunzip");
          const response = jsonResponse({ text: "contractgenerate ".repeat(40) });
          if (response.status !== 200 || response.headers.get("cache-control") !== "no-store") {
            throw new Error("json");
          }
        });
        ring.record(sample.ns);
        if ((step & 31) === 0) await Promise.resolve();
      }
    }),
  );

  assertReport(ring.report(), OPS);
});

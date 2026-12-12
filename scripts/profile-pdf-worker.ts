import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { resourceUsage } from "node:process";

import { catalogTemplates } from "../src/lib/contracts/catalog";
import { buildPdf } from "../src/lib/contracts/pdf";
import { pdfWorkerPool } from "../src/lib/contracts/pdf-worker";
import type { DocumentModel } from "../src/lib/contracts/types";

const label = process.argv[2];
const concurrency = Number(process.argv[3]);
if ((label !== "sync" && label !== "worker") || !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 100) {
  throw new Error("usage: pnpm exec tsx scripts/profile-pdf-worker.ts <sync|worker> <1..100>");
}

const paragraph = "Payment obligations apply to each accepted milestone and remain subject to the agreed terms. ".repeat(42).slice(0, 4000);
const model: DocumentModel = {
  tpl: catalogTemplates()[0]!,
  title: "Service Level Agreement",
  pa: "Priya Mehta",
  pb: "Arun Shah",
  date: "2026-01-15",
  term: "12 months",
  amount: "1000",
  city: "Mumbai",
  extra: "pricing",
  notes: "",
  savedSections: Array.from({ length: 48 }, (_, index) => ({ h: `Section ${index + 1}`, p: paragraph })),
};

type MemoryPeak = { rss: number; heapUsed: number; external: number; arrayBuffers: number };

function memory(): MemoryPeak {
  const usage = process.memoryUsage();
  return { rss: usage.rss, heapUsed: usage.heapUsed, external: usage.external, arrayBuffers: usage.arrayBuffers };
}

function maxMemory(left: MemoryPeak, right: MemoryPeak): MemoryPeak {
  return {
    rss: Math.max(left.rss, right.rss),
    heapUsed: Math.max(left.heapUsed, right.heapUsed),
    external: Math.max(left.external, right.external),
    arrayBuffers: Math.max(left.arrayBuffers, right.arrayBuffers),
  };
}

function percentile(samples: readonly number[], p: number): number {
  if (!samples.length) return 0;
  const ordered = [...samples].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.ceil(p * ordered.length) - 1)] ?? 0;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const reference = buildPdf(model);
  if (label === "worker") await Promise.all([pdfWorkerPool.render(model), pdfWorkerPool.render(model)]);
  await delay(30);

  const eventLoop = monitorEventLoopDelay({ resolution: 10 });
  eventLoop.enable();
  await delay(30);
  const burstStartedAt = performance.now();
  const initialMemory = memory();
  let peakMemory = initialMemory;
  const cpuStart = process.cpuUsage();
  const sampler = setInterval(() => { peakMemory = maxMemory(peakMemory, memory()); }, 5);
  const latencies: number[] = [];
  let failed = 0;

  if (label === "sync") {
    for (let index = 0; index < concurrency; index += 1) {
      const output = buildPdf(model);
      latencies.push(performance.now() - burstStartedAt);
      if (output.byteLength !== reference.byteLength) failed += 1;
    }
  } else {
    await Promise.all(Array.from({ length: concurrency }, async () => {
      try {
        const output = await pdfWorkerPool.render(model);
        latencies.push(performance.now() - burstStartedAt);
        if (output.byteLength !== reference.byteLength) failed += 1;
      } catch {
        failed += 1;
      }
    }));
  }

  await delay(20);
  peakMemory = maxMemory(peakMemory, memory());
  clearInterval(sampler);
  eventLoop.disable();
  const elapsedMs = performance.now() - burstStartedAt;
  const cpu = process.cpuUsage(cpuStart);
  const pool = label === "worker" ? pdfWorkerPool.snapshot() : undefined;
  console.log(JSON.stringify({
    node: process.version,
    label,
    concurrency,
    pdfBytes: reference.byteLength,
    completed: latencies.length,
    failed,
    errorPercent: Number((failed / concurrency * 100).toFixed(2)),
    elapsedMs: Number(elapsedMs.toFixed(2)),
    requestsPerSecond: Number((latencies.length * 1000 / elapsedMs).toFixed(2)),
    latencyMs: {
      p50: Number(percentile(latencies, 0.5).toFixed(2)),
      p95: Number(percentile(latencies, 0.95).toFixed(2)),
      p99: Number(percentile(latencies, 0.99).toFixed(2)),
    },
    eventLoopDelayMs: {
      p50: Number((eventLoop.percentile(50) / 1e6).toFixed(2)),
      p95: Number((eventLoop.percentile(95) / 1e6).toFixed(2)),
      p99: Number((eventLoop.percentile(99) / 1e6).toFixed(2)),
    },
    processCpuMs: { user: Number((cpu.user / 1000).toFixed(2)), system: Number((cpu.system / 1000).toFixed(2)) },
    workerRestarts: pool?.workerRestarts ?? 0,
    memoryStartBytes: initialMemory,
    memoryPeakBytes: { ...peakMemory, maxRss: Math.max(peakMemory.rss, resourceUsage().maxRSS * 1024) },
    workerPool: pool,
  }, null, 2));
}

void main();

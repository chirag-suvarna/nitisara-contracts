const origin = process.env.STAGING_ORIGIN ?? "http://127.0.0.1:3000";
const parsedOrigin = new URL(origin);
if (parsedOrigin.protocol !== "http:" || parsedOrigin.hostname !== "127.0.0.1" || parsedOrigin.port !== "3000") {
  process.stderr.write("FAIL staging smoke refused a non-loopback origin\n");
  process.exit(2);
}

const routes = ["/", "/contracts", "/contracts/category/business", "/how-it-works", "/pricing", "/faq", "/sitemap.xml", "/robots.txt"];
let failures = 0;
for (const route of routes) {
  const samples = [];
  for (let index = 0; index < 3; index += 1) {
    const start = performance.now();
    try {
      const response = await fetch(new URL(route, origin), { signal: AbortSignal.timeout(15_000) });
      const headersAt = performance.now();
      const body = await response.text();
      const end = performance.now();
      const degraded = /temporarily unavailable|catalogue unavailable|content unavailable/iu.test(body);
      samples.push({ status: response.status, ttfb: headersAt - start, total: end - start, degraded });
    } catch {
      samples.push({ status: 0, ttfb: null, total: null, degraded: true });
    }
  }
  const warm = samples[2];
  const ok = warm.status === 200 && !warm.degraded;
  if (!ok) failures += 1;
  const first = samples[0];
  const format = (value) => typeof value === "number" ? `${value.toFixed(1)}ms` : "n/a";
  process.stdout.write(`${ok ? "PASS" : "FAIL"} ${route} status=${warm.status} cold_ttfb=${format(first.ttfb)} cold_total=${format(first.total)} warm_ttfb=${format(warm.ttfb)} warm_total=${format(warm.total)} samples=3 cache=not_exposed\n`);
}

if (failures) process.exitCode = 1;

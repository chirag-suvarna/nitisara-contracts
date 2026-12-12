import assert from "node:assert/strict";
import test from "node:test";

import { fetchHealthResponse } from "../../scripts/health-probe";

test("health probe follows one HTTPS www/apex canonical redirect", async () => {
  const calls: URL[] = [];
  const fetcher = async (input: string | URL): Promise<Response> => {
    const url = new URL(input);
    calls.push(url);
    if (calls.length === 1) return new Response(null, { status: 308, headers: { location: "https://nitisara.in/api/health" } });
    return Response.json({ ok: true, service: "nitisara" });
  };

  const response = await fetchHealthResponse("https://www.nitisara.in/api/health", fetcher);
  assert.equal(response?.status, 200);
  assert.deepEqual(calls.map((url) => url.hostname), ["www.nitisara.in", "nitisara.in"]);
});

test("health probe does not follow a cross-site redirect", async () => {
  let calls = 0;
  const fetcher = async (): Promise<Response> => {
    calls += 1;
    return new Response(null, { status: 302, headers: { location: "https://attacker.example/api/health" } });
  };

  assert.equal(await fetchHealthResponse("https://nitisara.in/api/health", fetcher), null);
  assert.equal(calls, 1);
});

test("health probe rejects unsafe paths, ports, schemes, and redirect chains", async () => {
  let calls = 0;
  const fetcher = async (): Promise<Response> => {
    calls += 1;
    return new Response(null, { status: 308, headers: { location: "https://nitisara.in/login" } });
  };

  assert.equal(await fetchHealthResponse("https://nitisara.in/api/health", fetcher), null);
  assert.equal(calls, 1);
  assert.equal(await fetchHealthResponse("http://nitisara.in/api/health", fetcher), null);
  assert.equal(calls, 1);
  assert.equal(await fetchHealthResponse("https://nitisara.in:8443/api/health", fetcher), null);
  assert.equal(calls, 2);

  const chainFetcher = async (): Promise<Response> => new Response(null, {
    status: 308,
    headers: { location: "https://nitisara.in/api/health" },
  });
  const chained = async (input: string | URL): Promise<Response> => {
    const url = new URL(input);
    if (url.hostname === "www.nitisara.in") return new Response(null, {
      status: 308,
      headers: { location: "https://nitisara.in/api/health" },
    });
    return chainFetcher();
  };
  assert.equal(await fetchHealthResponse("https://www.nitisara.in/api/health", chained), null);

  const loopbackRedirect = async (): Promise<Response> => new Response(null, {
    status: 308,
    headers: { location: "http://www.localhost/api/health" },
  });
  assert.equal(await fetchHealthResponse("http://localhost/api/health", loopbackRedirect), null);
});

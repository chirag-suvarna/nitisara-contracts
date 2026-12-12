import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import test from "node:test";

import { readinessAccessAllowed, type ReadinessAccessInput } from "../../src/lib/http/readiness-access";
import {
  createReadinessHandler,
  READINESS_MAX_WAITERS_PER_PROCESS,
  type ReadinessEvaluation,
} from "../../src/lib/http/readiness-handler";
import { probePdfWorkerInitialization } from "../../src/lib/contracts/pdf-worker";
import { runtimeIsReady, type RuntimeReadinessChecks } from "../../src/lib/config/runtime-readiness";

const expectedToken = Buffer.alloc(32, 0x41).toString("base64url");
const remote: ReadinessAccessInput = {
  configuredToken: expectedToken,
  suppliedToken: null,
};

test("readiness denies direct callers without a bearer token", () => {
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: null }), false);
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: "B".repeat(expectedToken.length) }), false);
  assert.equal(readinessAccessAllowed({ ...remote, configuredToken: "", suppliedToken: expectedToken }), false);
  assert.equal(readinessAccessAllowed({ ...remote, configuredToken: undefined, suppliedToken: expectedToken }), false);
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: "" }), false);
});

test("readiness accepts only the configured sufficiently long token", () => {
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: remote.configuredToken! }), true);
  assert.equal(readinessAccessAllowed({ ...remote, configuredToken: "short", suppliedToken: "short" }), false);
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: "A".repeat(expectedToken.length - 1) }), false);
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: "😀".repeat(18) }), false);
});

test("browser metadata does not replace the readiness token", () => {
  const origin = "http://127.0.0.1:3000";
  const host = "127.0.0.1:3000";
  const referer = `${origin}/`;
  assert.equal(readinessAccessAllowed({ ...remote, suppliedToken: null, origin, host, referer } as ReadinessAccessInput), false);
});

const healthyEvaluation: ReadinessEvaluation = {
  status: 200,
  body: { ok: true, ready: true, service: "nitisara" },
};

function readinessRequest(token?: string, extraHeaders: Record<string, string> = {}, signal?: AbortSignal): Request {
  const headers = new Headers(extraHeaders);
  if (token !== undefined) headers.set("x-readiness-token", token);
  return new Request("http://127.0.0.1:3000/api/ready", { headers, ...(signal ? { signal } : {}) });
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function assertNoStore(response: Response): void {
  assert.equal(response.headers.get("cache-control"), "no-store");
}

function evaluationForChecks(overrides: Partial<RuntimeReadinessChecks>): ReadinessEvaluation {
  const checks: RuntimeReadinessChecks = {
    configuration: true,
    database: true,
    schema: true,
    indexes: true,
    authentication: true,
    productRelease: true,
    storageConfiguration: true,
    apiConfiguration: true,
    pdfWorker: true,
    ...overrides,
  };
  const ready = runtimeIsReady(checks);
  return {
    status: ready ? 200 : 503,
    body: { ok: ready, ready, checks: { database: checks.database, pdfWorker: checks.pdfWorker } },
  };
}

test("readiness HTTP handler rejects missing, empty, malformed, and spoofed-header requests before probes", async () => {
  let dependencyCalls = 0;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      dependencyCalls += 1;
      return healthyEvaluation;
    },
  });
  const cases = [
    readinessRequest(),
    readinessRequest(""),
    readinessRequest("wrong-token"),
    readinessRequest("B".repeat(expectedToken.length)),
    readinessRequest("A".repeat(expectedToken.length - 1)),
    readinessRequest("é".repeat(22)),
    readinessRequest(undefined, {
      origin: "http://127.0.0.1:3000",
      referer: "http://127.0.0.1:3000/",
      host: "127.0.0.1:3000",
      "x-forwarded-for": "127.0.0.1",
    }),
  ];

  for (const request of cases) {
    const response = await handler(request);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "not_found" });
    assertNoStore(response);
  }
  assert.equal(dependencyCalls, 0);
});

test("readiness HTTP handler evaluates authorized requests and marks MongoDB or worker failures not ready", async (context) => {
  const checks: Array<[string, Partial<RuntimeReadinessChecks>]> = [
    ["MongoDB failure", { database: false, schema: false, indexes: false }],
    ["PDF worker failure", { pdfWorker: false }],
  ];
  for (const [name, overrides] of checks) {
    await context.test(name, async () => {
      let evaluations = 0;
      const handler = createReadinessHandler({
        configuredToken: () => expectedToken,
        evaluate: async () => {
          evaluations += 1;
          return evaluationForChecks(overrides);
        },
      });
      const response = await handler(readinessRequest(expectedToken));
      assert.equal(response.status, 503);
      assert.equal((await response.json() as { ready: boolean }).ready, false);
      assertNoStore(response);
      assert.equal(evaluations, 1);
    });
  }
});

test("readiness coalesces simultaneous authorized evaluations without caching completed results", async () => {
  let dbCalls = 0;
  let workerCalls = 0;
  let signalStarted!: () => void;
  let releaseEvaluation!: (result: ReadinessEvaluation) => void;
  const started = new Promise<void>((resolve) => { signalStarted = resolve; });
  const held = new Promise<ReadinessEvaluation>((resolve) => { releaseEvaluation = resolve; });
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      dbCalls += 1;
      workerCalls += 1;
      signalStarted();
      return held;
    },
  }, { maxWaiters: 32, evaluationTimeoutMs: 1_000, callerTimeoutMs: 900 });

  const concurrent = Promise.all(Array.from({ length: 32 }, () => handler(readinessRequest(expectedToken))));
  await started;
  assert.equal(dbCalls, 1);
  assert.equal(workerCalls, 1);
  releaseEvaluation(healthyEvaluation);
  const responses = await concurrent;
  assert.ok(responses.every((response) => response.status === 200));
  for (const response of responses) assertNoStore(response);

  const nextResponse = await handler(readinessRequest(expectedToken));
  assert.equal(nextResponse.status, 200);
  assertNoStore(nextResponse);
  assert.equal(dbCalls, 2);
  assert.equal(workerCalls, 2);
});

test("readiness bounds admitted waiters and rejects excess authorized requests without probing", async () => {
  assert.equal(READINESS_MAX_WAITERS_PER_PROCESS, 8);
  const held = deferred<ReadinessEvaluation>();
  const started = deferred<void>();
  let evaluations = 0;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      evaluations += 1;
      if (evaluations === 1) {
        started.resolve();
        return held.promise;
      }
      return healthyEvaluation;
    },
  }, { maxWaiters: 3, evaluationTimeoutMs: 1_000, callerTimeoutMs: 900 });

  const accepted = Array.from({ length: 3 }, () => handler(readinessRequest(expectedToken)));
  await started.promise;
  const unauthorized = await handler(readinessRequest("invalid"));
  assert.equal(unauthorized.status, 404);
  assertNoStore(unauthorized);
  const excess = await handler(readinessRequest(expectedToken));
  assert.equal(excess.status, 503);
  assert.equal((await excess.json() as { error: string }).error, "unavailable");
  assert.equal(excess.headers.get("retry-after"), "5");
  assertNoStore(excess);
  assert.equal(evaluations, 1);

  held.resolve(healthyEvaluation);
  const responses = await Promise.all(accepted);
  assert.ok(responses.every((response) => response.status === 200));
  const next = await handler(readinessRequest(expectedToken));
  assert.equal(next.status, 200);
  assert.equal(evaluations, 2);
});

test("caller timeout releases its slot without cancelling shared work", { timeout: 5_000 }, async () => {
  const held = deferred<ReadinessEvaluation>();
  const started = deferred<void>();
  let evaluations = 0;
  let sharedSignal: AbortSignal | undefined;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async (signal) => {
      evaluations += 1;
      sharedSignal = signal;
      started.resolve();
      return held.promise;
    },
  }, { maxWaiters: 1, evaluationTimeoutMs: 1_000, callerTimeoutMs: 100 });

  const timedCaller = handler(readinessRequest(expectedToken));
  await started.promise;
  const timedResponse = await timedCaller;
  assert.equal(timedResponse.status, 503);
  assertNoStore(timedResponse);
  assert.equal(sharedSignal?.aborted, false);

  const remainingCaller = handler(readinessRequest(expectedToken));
  assert.equal(evaluations, 1);
  held.resolve(healthyEvaluation);
  const recovered = await remainingCaller;
  assert.equal(recovered.status, 200);
  assertNoStore(recovered);
});

test("caller disconnect releases its slot and leaves shared work for other callers", async () => {
  const held = deferred<ReadinessEvaluation>();
  const started = deferred<void>();
  let evaluations = 0;
  let sharedSignal: AbortSignal | undefined;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async (signal) => {
      evaluations += 1;
      sharedSignal = signal;
      started.resolve();
      return held.promise;
    },
  }, { maxWaiters: 1, evaluationTimeoutMs: 1_000, callerTimeoutMs: 900 });
  const disconnect = new AbortController();

  const disconnectedCaller = handler(readinessRequest(expectedToken, {}, disconnect.signal));
  await started.promise;
  disconnect.abort();
  const disconnectedResponse = await disconnectedCaller;
  assert.equal(disconnectedResponse.status, 503);
  assertNoStore(disconnectedResponse);
  assert.equal(sharedSignal?.aborted, false);

  const remainingCaller = handler(readinessRequest(expectedToken));
  assert.equal(evaluations, 1);
  held.resolve(healthyEvaluation);
  assert.equal((await remainingCaller).status, 200);
});

test("shared evaluation deadline returns not-ready and prevents replacement until work settles", { timeout: 5_000 }, async () => {
  const held = deferred<ReadinessEvaluation>();
  const started = deferred<void>();
  const workSettled = deferred<void>();
  let evaluations = 0;
  let sharedSignal: AbortSignal | undefined;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async (signal) => {
      evaluations += 1;
      if (evaluations > 1) return healthyEvaluation;
      sharedSignal = signal;
      started.resolve();
      try {
        return await held.promise;
      } finally {
        workSettled.resolve();
      }
    },
  }, { maxWaiters: 2, evaluationTimeoutMs: 100, callerTimeoutMs: 500 });

  const first = handler(readinessRequest(expectedToken));
  await started.promise;
  const timedOut = await first;
  assert.equal(timedOut.status, 503);
  assertNoStore(timedOut);
  assert.equal(sharedSignal?.aborted, true);

  const whileWorkRemains = await handler(readinessRequest(expectedToken));
  assert.equal(whileWorkRemains.status, 503);
  assert.equal(whileWorkRemains.headers.get("retry-after"), "5");
  assertNoStore(whileWorkRemains);
  assert.equal(evaluations, 1);

  held.resolve(healthyEvaluation);
  await workSettled.promise;
  await new Promise<void>((resolve) => setImmediate(resolve));
  const recovered = await handler(readinessRequest(expectedToken));
  assert.equal(recovered.status, 200);
  assertNoStore(recovered);
  assert.equal(evaluations, 2);
});

test("uncertain worker termination keeps the shared slot occupied until exit, then recovers", { timeout: 5_000 }, async () => {
  const terminationStarted = deferred<void>();
  const evaluationSettled = deferred<void>();
  let evaluations = 0;
  let workerCount = 0;
  let liveWorkers = 0;
  let peakLiveWorkers = 0;
  let terminateFirstWorker: (() => Promise<number>) | undefined;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async (signal) => {
      evaluations += 1;
      const pdfWorker = await probePdfWorkerInitialization(5_000, () => {
        workerCount += 1;
        const source = workerCount === 1
          ? "setInterval(() => {}, 1000)"
          : "const { parentPort } = require('node:worker_threads'); parentPort.postMessage({ type: 'worker-ready' }); setInterval(() => {}, 1000)";
        const worker = new Worker(source, { eval: true });
        liveWorkers += 1;
        peakLiveWorkers = Math.max(peakLiveWorkers, liveWorkers);
        worker.once("exit", () => { liveWorkers -= 1; });
        if (workerCount === 1) {
          const terminate = worker.terminate.bind(worker);
          terminateFirstWorker = terminate;
          worker.terminate = () => {
            terminationStarted.resolve();
            return Promise.reject(new Error("synthetic-uncertain-termination"));
          };
        }
        return worker;
      }, signal);
      evaluationSettled.resolve();
      return evaluationForChecks({ pdfWorker });
    },
  }, { maxWaiters: 2, evaluationTimeoutMs: 100, callerTimeoutMs: 500 });

  const first = handler(readinessRequest(expectedToken));
  const firstResponse = await first;
  assert.equal(firstResponse.status, 503);
  assertNoStore(firstResponse);
  await terminationStarted.promise;

  const whileWorkerLives = await handler(readinessRequest(expectedToken));
  assert.equal(whileWorkerLives.status, 503);
  assertNoStore(whileWorkerLives);
  assert.equal(workerCount, 1);
  assert.equal(liveWorkers, 1);

  assert.ok(terminateFirstWorker);
  await terminateFirstWorker();
  await evaluationSettled.promise;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(liveWorkers, 0);

  const recovered = await handler(readinessRequest(expectedToken));
  assert.equal(recovered.status, 200);
  assertNoStore(recovered);
  assert.equal(evaluations, 2);
  assert.equal(workerCount, 2);
  assert.equal(peakLiveWorkers, 1);
});

test("readiness does not cache failure and a later dependency recovery is visible", async () => {
  let databaseReady = false;
  let evaluations = 0;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      evaluations += 1;
      return evaluationForChecks({ database: databaseReady, schema: databaseReady, indexes: databaseReady });
    },
  });

  const failed = await handler(readinessRequest(expectedToken));
  assert.equal(failed.status, 503);
  assertNoStore(failed);
  databaseReady = true;
  const recovered = await handler(readinessRequest(expectedToken));
  assert.equal(recovered.status, 200);
  assertNoStore(recovered);
  assert.equal(evaluations, 2);
});

test("readiness failures return sanitized 503 responses and token rotation revokes the old value", async () => {
  let currentToken = expectedToken;
  const handler = createReadinessHandler({
    configuredToken: () => currentToken,
    evaluate: async () => { throw new Error("synthetic-internal-diagnostic"); },
  });
  const failed = await handler(readinessRequest(expectedToken));
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, ready: false, error: "unavailable" });
  assertNoStore(failed);

  currentToken = Buffer.alloc(32, 0x42).toString("base64url");
  const revoked = await handler(readinessRequest(expectedToken));
  assert.equal(revoked.status, 404);
  assertNoStore(revoked);
  const rotated = await handler(readinessRequest(currentToken));
  assert.equal(rotated.status, 503);
  assertNoStore(rotated);
  assert.doesNotMatch(JSON.stringify(await rotated.json()), /synthetic-internal-diagnostic|expectedToken|currentToken/u);
});

test("a readiness worker timeout waits for worker termination and returns not ready", { timeout: 5_000 }, async () => {
  let workerExited = false;
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      const pdfWorker = await probePdfWorkerInitialization(100, () => {
        const worker = new Worker("setInterval(() => {}, 1000)", { eval: true });
        worker.once("exit", () => { workerExited = true; });
        return worker;
      });
      return evaluationForChecks({ pdfWorker });
    },
  });
  const response = await handler(readinessRequest(expectedToken));
  assert.equal(response.status, 503);
  assert.equal((await response.json() as { checks: { pdfWorker: boolean } }).checks.pdfWorker, false);
  assert.equal(workerExited, true);
  assertNoStore(response);
});

test("a readiness worker construction failure returns not ready without leaking its error", async () => {
  const handler = createReadinessHandler({
    configuredToken: () => expectedToken,
    evaluate: async () => {
      const pdfWorker = await probePdfWorkerInitialization(100, () => {
        throw new Error("synthetic-worker-startup-diagnostic");
      });
      return evaluationForChecks({ pdfWorker });
    },
  });
  const response = await handler(readinessRequest(expectedToken));
  assert.equal(response.status, 503);
  const body = await response.json() as { ready: boolean; checks: { pdfWorker: boolean } };
  assert.equal(body.ready, false);
  assert.equal(body.checks.pdfWorker, false);
  assert.doesNotMatch(JSON.stringify(body), /synthetic-worker-startup-diagnostic/u);
  assertNoStore(response);
});

test("missing readiness configuration fails closed at the HTTP boundary", async () => {
  let evaluations = 0;
  const handler = createReadinessHandler({
    configuredToken: () => undefined,
    evaluate: async () => {
      evaluations += 1;
      return healthyEvaluation;
    },
  });
  const response = await handler(readinessRequest(expectedToken));
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
  assertNoStore(response);
  assert.equal(evaluations, 0);
});

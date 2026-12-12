import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import test from "node:test";

import { probePdfWorkerInitialization } from "../../src/lib/contracts/pdf-worker";

test("PDF worker entry loads in the supported Node runtime", { timeout: 10_000 }, async () => {
  assert.equal(await probePdfWorkerInitialization(), true);
});

test("PDF worker startup crash is not ready", { timeout: 5_000 }, async () => {
  const ready = await probePdfWorkerInitialization(1_000, () => new Worker("throw new Error('synthetic-startup-crash')", { eval: true }));
  assert.equal(ready, false);
});

test("PDF probe waits for exit confirmation when terminate rejects", { timeout: 5_000 }, async () => {
  const worker = new Worker("setInterval(() => {}, 1000)", { eval: true });
  const originalTerminate = worker.terminate.bind(worker);
  let terminationRejected = false;
  let workerExited = false;
  worker.once("exit", () => { workerExited = true; });
  worker.terminate = () => {
    terminationRejected = true;
    setTimeout(() => { void originalTerminate(); }, 25);
    return Promise.reject(new Error("synthetic-terminate-failure"));
  };

  const ready = await probePdfWorkerInitialization(100, () => worker);
  assert.equal(ready, false);
  assert.equal(terminationRejected, true);
  assert.equal(workerExited, true);
});

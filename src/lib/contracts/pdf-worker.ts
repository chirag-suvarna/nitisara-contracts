import { Worker } from "node:worker_threads";

import { UnsupportedPdfTextError } from "./pdf";
import type { DocumentModel } from "./types";

type WorkerReply =
  | { ok: true; bytes: Uint8Array; memory: NodeJS.MemoryUsage }
  | { ok: false; error: "unsupported_pdf_text" | "pdf_render_failed" };
type WorkerReadyMessage = { type: "worker-ready" };

type WorkerJob = {
  model: DocumentModel;
  resolve: (bytes: Uint8Array) => void;
  reject: (error: Error) => void;
  signal?: AbortSignal;
  abort?: () => void;
};

type WorkerSlot = {
  worker: Worker | null;
  job: WorkerJob | null;
  terminating: boolean;
};

export class PdfCapacityError extends Error {
  constructor() {
    super("pdf_capacity");
    this.name = "PdfCapacityError";
  }
}

export class PdfWorkerUnavailableError extends Error {
  constructor() {
    super("pdf_worker_unavailable");
    this.name = "PdfWorkerUnavailableError";
  }
}

export class PdfRenderAbortedError extends Error {
  constructor() {
    super("pdf_render_aborted");
    this.name = "PdfRenderAbortedError";
  }
}

export const PDF_WORKER_CONCURRENCY = 2;
export const PDF_WORKER_QUEUE_LIMIT = 48;

export type PdfProbeWorkerFactory = () => Worker;

function createPdfProbeWorker(): Worker {
  return new Worker(new URL("./pdf-worker-entry.mts", import.meta.url), {
    execArgv: [...process.execArgv, "--experimental-default-type=module"],
  });
}

export async function probePdfWorkerInitialization(
  timeoutMs = 5_000,
  createWorker: PdfProbeWorkerFactory = createPdfProbeWorker,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 15_000) return false;
  if (signal?.aborted) return false;
  let worker: Worker;
  try {
    worker = createWorker();
  } catch {
    return false;
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let finishRequested = false;
    let workerExited = false;
    let requestedReady = false;
    const timer = setTimeout(() => finish(false), timeoutMs);
    const complete = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(ready);
    };
    const finish = (ready: boolean) => {
      if (settled || finishRequested) return;
      finishRequested = true;
      requestedReady = ready;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (workerExited) {
        complete(ready);
        return;
      }
      let termination: Promise<number>;
      try {
        termination = worker.terminate();
      } catch {
        if (workerExited) complete(ready);
        return;
      }
      void termination.then(
        () => complete(ready),
        () => {
          if (workerExited) complete(ready);
        },
      );
    };
    const onAbort = () => finish(false);

    try {
      worker.once("exit", () => {
        workerExited = true;
        if (finishRequested) complete(requestedReady);
        else complete(false);
      });
      worker.on("message", (message: unknown) => {
        if (message && typeof message === "object" && !Array.isArray(message)
          && (message as Record<string, unknown>).type === "worker-ready") finish(true);
      });
      worker.once("error", () => finish(false));
      signal?.addEventListener("abort", onAbort, { once: true });
      if (signal?.aborted) onAbort();
    } catch {
      finish(false);
    }
  });
}

export class PdfWorkerPool {
  private readonly slots: WorkerSlot[];
  private readonly pending: WorkerJob[] = [];
  private completed = 0;
  private rejected = 0;
  private unavailable = 0;
  private workerRestarts = 0;
  private peakActive = 0;
  private peakQueued = 0;
  private peakWorkerHeap = 0;
  private peakWorkerExternal = 0;
  private peakWorkerArrayBuffers = 0;

  constructor(
    private readonly options: { concurrency?: number; queueLimit?: number; workerUrl?: URL } = {},
  ) {
    const concurrency = options.concurrency ?? PDF_WORKER_CONCURRENCY;
    const queueLimit = options.queueLimit ?? PDF_WORKER_QUEUE_LIMIT;
    if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 4) {
      throw new RangeError("invalid_pdf_worker_concurrency");
    }
    if (!Number.isSafeInteger(queueLimit) || queueLimit < 0 || queueLimit > 128) {
      throw new RangeError("invalid_pdf_worker_queue_limit");
    }
    this.slots = Array.from({ length: concurrency }, () => ({ worker: null, job: null, terminating: false }));
  }

  render(model: DocumentModel, signal?: AbortSignal): Promise<Uint8Array> {
    if (signal?.aborted) return Promise.reject(new PdfRenderAbortedError());
    const occupied = this.slots.filter((slot) => slot.job !== null || slot.terminating).length;
    const queueLimit = this.options.queueLimit ?? PDF_WORKER_QUEUE_LIMIT;
    if (occupied >= this.slots.length && this.pending.length >= queueLimit) {
      this.rejected += 1;
      return Promise.reject(new PdfCapacityError());
    }

    return new Promise<Uint8Array>((resolve, reject) => {
      const job: WorkerJob = { model, resolve, reject, ...(signal ? { signal } : {}) };
      if (signal) {
        job.abort = () => this.abort(job);
        signal.addEventListener("abort", job.abort, { once: true });
      }
      this.pending.push(job);
      this.peakQueued = Math.max(this.peakQueued, this.pending.length);
      this.pump();
    });
  }

  snapshot() {
    const active = this.slots.filter((slot) => slot.job !== null).length;
    return {
      active,
      queued: this.pending.length,
      completed: this.completed,
      rejected: this.rejected,
      unavailable: this.unavailable,
      workerRestarts: this.workerRestarts,
      peakActive: this.peakActive,
      peakQueued: this.peakQueued,
      peakWorkerHeapBytes: this.peakWorkerHeap,
      peakWorkerExternalBytes: this.peakWorkerExternal,
      peakWorkerArrayBufferBytes: this.peakWorkerArrayBuffers,
    };
  }

  private abort(job: WorkerJob): void {
    const queued = this.pending.indexOf(job);
    if (queued >= 0) {
      this.pending.splice(queued, 1);
      this.detachAbort(job);
      job.reject(new PdfRenderAbortedError());
      return;
    }
    const slot = this.slots.find((candidate) => candidate.job === job);
    if (!slot) return;

    const worker = slot.worker;
    slot.job = null;
    this.detachAbort(job);
    job.reject(new PdfRenderAbortedError());
    if (worker) {
      this.terminateSlotWorker(slot, worker);
    } else {
      this.pump();
    }
  }

  private detachAbort(job: WorkerJob): void {
    if (job.signal && job.abort) job.signal.removeEventListener("abort", job.abort);
  }

  private pump(): void {
    for (const slot of this.slots) {
      while (!slot.job && !slot.terminating && this.pending.length > 0) {
        const job = this.pending.shift();
        if (!job) continue;
        if (job.signal?.aborted) {
          this.detachAbort(job);
          job.reject(new PdfRenderAbortedError());
          continue;
        }

        try {
          const worker = slot.worker ?? this.createWorker(slot);
          slot.job = job;
          this.peakActive = Math.max(this.peakActive, this.slots.filter((item) => item.job !== null).length);
          worker.ref();
          worker.postMessage(job.model);
          break;
        } catch {
          slot.job = null;
          this.detachAbort(job);
          this.unavailable += 1;
          job.reject(new PdfWorkerUnavailableError());
          const worker = slot.worker;
          if (worker) this.terminateSlotWorker(slot, worker);
        }
      }
    }
  }

  private createWorker(slot: WorkerSlot): Worker {
    const worker = this.options.workerUrl
      ? new Worker(this.options.workerUrl)
      : new Worker(new URL("./pdf-worker-entry.mts", import.meta.url), {
        execArgv: [...process.execArgv, "--experimental-default-type=module"],
      });
    slot.worker = worker;
    worker.unref();
    worker.on("message", (reply: WorkerReply | WorkerReadyMessage) => {
      if (reply && typeof reply === "object" && "type" in reply && reply.type === "worker-ready") return;
      const result = reply as WorkerReply;
      const job = slot.job;
      if (!job || slot.worker !== worker) return;
      slot.job = null;
      this.detachAbort(job);
      worker.unref();
      if (result?.ok === true && result.bytes instanceof Uint8Array) {
        this.completed += 1;
        this.peakWorkerHeap = Math.max(this.peakWorkerHeap, result.memory.heapUsed);
        this.peakWorkerExternal = Math.max(this.peakWorkerExternal, result.memory.external);
        this.peakWorkerArrayBuffers = Math.max(this.peakWorkerArrayBuffers, result.memory.arrayBuffers);
        job.resolve(result.bytes);
      } else if (result?.ok === false && result.error === "unsupported_pdf_text") {
        job.reject(new UnsupportedPdfTextError("pdf_unsupported_text"));
      } else {
        job.reject(new Error("pdf_render_failed"));
      }
      this.pump();
    });
    worker.on("error", () => this.failWorker(slot, worker));
    worker.on("exit", (code) => {
      if (code !== 0 || slot.job) this.failWorker(slot, worker);
      else if (slot.worker === worker) slot.worker = null;
    });
    return worker;
  }

  private failWorker(slot: WorkerSlot, worker: Worker): void {
    if (slot.worker !== worker) return;
    const job = slot.job;
    slot.job = null;
    if (job) {
      this.detachAbort(job);
      this.unavailable += 1;
      job.reject(new PdfWorkerUnavailableError());
    }
    this.terminateSlotWorker(slot, worker);
  }

  private terminateSlotWorker(slot: WorkerSlot, worker: Worker): void {
    slot.worker = null;
    slot.terminating = true;
    this.workerRestarts += 1;
    worker.unref();
    void worker.terminate().finally(() => {
      slot.terminating = false;
      this.pump();
    });
  }
}

export const pdfWorkerPool = new PdfWorkerPool();

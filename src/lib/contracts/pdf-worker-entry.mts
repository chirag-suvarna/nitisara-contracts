import { parentPort } from "node:worker_threads";

import { buildPdf, UnsupportedPdfTextError } from "./pdf.ts";
import type { DocumentModel } from "./types.ts";

const port = parentPort;
if (!port) throw new Error("pdf_worker_requires_worker_thread");

port.on("message", (model: DocumentModel) => {
  try {
    const bytes = buildPdf(model);
    port.postMessage({ ok: true, bytes, memory: process.memoryUsage() }, [bytes.buffer as ArrayBuffer]);
  } catch (error) {
    const result = {
      ok: false,
      error: error instanceof UnsupportedPdfTextError ? "unsupported_pdf_text" : "pdf_render_failed",
    } as const;
    port.postMessage(result);
  }
});

port.postMessage({ type: "worker-ready" });

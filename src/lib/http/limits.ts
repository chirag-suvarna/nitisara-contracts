export const API_RATE_LIMIT = 60;
export const API_BODY_LIMIT_BYTES = 64 * 1024;

export class PayloadTooLargeError extends Error {
  constructor() {
    super("payload_too_large");
    this.name = "PayloadTooLargeError";
  }
}

export function retryAfterSeconds(resetMs: number, nowMs: number): number {
  return Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
}

export function rateLimitHeaders(input: { limit: number; remaining: number; reset: number }): Headers {
  const headers = new Headers();
  headers.set("X-RateLimit-Limit", String(input.limit));
  headers.set("X-RateLimit-Remaining", String(input.remaining));
  headers.set("X-RateLimit-Reset", String(input.reset));
  return headers;
}

export function declaredLengthOverLimit(contentLength: string | null, limit = API_BODY_LIMIT_BYTES): boolean {
  if (contentLength == null || contentLength.trim() === "") return false;
  const value = Number(contentLength);
  if (!Number.isFinite(value) || value < 0) return true;
  return value > limit;
}

export async function readLimitedBytes(
  stream: ReadableStream<Uint8Array> | null,
  limit = API_BODY_LIMIT_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!stream) return new Uint8Array();

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > limit) throw new PayloadTooLargeError();
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readLimitedText(request: Request, limit = API_BODY_LIMIT_BYTES): Promise<string> {
  if (declaredLengthOverLimit(request.headers.get("content-length"), limit)) {
    throw new PayloadTooLargeError();
  }
  const bytes = await readLimitedBytes(request.body, limit);
  return new TextDecoder().decode(bytes);
}

export async function readLimitedJson(request: Request, limit = API_BODY_LIMIT_BYTES): Promise<unknown> {
  const text = await readLimitedText(request, limit);
  return JSON.parse(text);
}

export async function readLimitedFormData(request: Request, limit = API_BODY_LIMIT_BYTES): Promise<FormData> {
  const length = request.headers.get("content-length");
  if (!length?.trim() || declaredLengthOverLimit(length, limit)) {
    throw new PayloadTooLargeError();
  }
  const bytes = await readLimitedBytes(request.body, limit);
  return new Response(bytes, { headers: request.headers }).formData();
}

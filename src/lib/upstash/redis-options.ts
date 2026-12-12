export const UPSTASH_REQUEST_TIMEOUT_MS = 3_000;

export function upstashRequestOptions(timeoutMs = UPSTASH_REQUEST_TIMEOUT_MS) {
  const boundedTimeout = Number.isSafeInteger(timeoutMs) ? Math.min(30_000, Math.max(1, timeoutMs)) : UPSTASH_REQUEST_TIMEOUT_MS;
  return {
    signal: () => AbortSignal.timeout(boundedTimeout),
    retry: { retries: 1, backoff: () => 50 },
  } as const;
}

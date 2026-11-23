import { PayloadTooLargeError, readLimitedJson } from "./limits";

export async function readProductBody(request: Request): Promise<
  | { ok: true; body: unknown }
  | { ok: false; status: 413 | 400; error: "payload_too_large" | "invalid_body" }
> {
  try {
    return { ok: true, body: await readLimitedJson(request) };
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return { ok: false, status: 413, error: "payload_too_large" };
    }
    return { ok: false, status: 400, error: "invalid_body" };
  }
}

import "server-only";

import { jsonResponse } from "./respond";
import { productGate } from "./product-gate";
import { readProductBody } from "./product-body";

export async function openProductGet(request: Request) {
  return productGate(request);
}

export async function openProduct(request: Request): Promise<
  | { ok: true; headers: Headers; body: unknown }
  | { ok: false; response: Response }
> {
  const gate = await productGate(request);
  if (!gate.ok) return gate;
  const parsed = await readProductBody(request);
  if (!parsed.ok) {
    return {
      ok: false,
      response: jsonResponse(
        { error: parsed.error },
        { status: parsed.status, headers: gate.headers },
      ),
    };
  }
  return { ok: true, headers: gate.headers, body: parsed.body };
}

export function productJson(body: unknown, status: number, headers: Headers) {
  return jsonResponse(body, { status, headers });
}

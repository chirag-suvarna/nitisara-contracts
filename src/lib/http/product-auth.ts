import "server-only";

import { requireAdmin, requireAdvisor } from "@/lib/auth/admins";
import { requireSession } from "@/lib/auth/session";

import { productJson } from "./gated";

export async function sessionOrResponse(headers: Headers) {
  const session = await requireSession();
  if (!session.ok) {
    return { ok: false as const, response: productJson({ error: session.error }, session.status, headers) };
  }
  return session;
}

export async function adminOrResponse(headers: Headers) {
  const session = await requireAdmin();
  if (!session.ok) {
    return { ok: false as const, response: productJson({ error: session.error }, session.status, headers) };
  }
  return session;
}

export async function advisorOrResponse(headers: Headers) {
  const session = await requireAdvisor();
  if (!session.ok) {
    return { ok: false as const, response: productJson({ error: session.error }, session.status, headers) };
  }
  return session;
}

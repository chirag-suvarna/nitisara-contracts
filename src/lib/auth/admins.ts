import "server-only";

import { staffCanReview, staffIsAdmin } from "@/lib/contracts/staff-access";
import { loadStaffAccess } from "@/lib/mongo/store";

import { requireSession, type SessionUser } from "./session";

type RoleError = { ok: false; status: 401 | 403 | 503; error: "unauthorized" | "forbidden" | "auth_unavailable" };
type SessionResult = { ok: true; user: SessionUser } | RoleError;

function accessError(): RoleError {
  return { ok: false, status: 503, error: "auth_unavailable" };
}

export async function requireAdmin(): Promise<SessionResult> {
  const session = await requireSession();
  if (!session.ok) return session;
  const loaded = await loadStaffAccess();
  if (!loaded.ok) return accessError();
  if (!staffIsAdmin(session.user.email, loaded.access)) {
    return { ok: false, status: 403, error: "forbidden" };
  }
  return session;
}

export async function requireAdvisor(): Promise<SessionResult> {
  const session = await requireSession();
  if (!session.ok) return session;
  const loaded = await loadStaffAccess();
  if (!loaded.ok) return accessError();
  if (!staffCanReview(session.user.email, loaded.access)) {
    return { ok: false, status: 403, error: "forbidden" };
  }
  return session;
}

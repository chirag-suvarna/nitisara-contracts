import { canGenerate } from "./plans";
import type { AccountState, Plan } from "./types";

const SAFE_ID = /^[A-Za-z0-9-]{1,80}$/;

export function safeId(value: string): boolean {
  return SAFE_ID.test(value);
}

export function contractObjectKey(userId: string, contractId: string): string | null {
  if (!safeId(userId) || !safeId(contractId)) return null;
  return `contracts/${userId}/${contractId}.pdf`;
}

export function generationAccess(input: {
  acct: AccountState;
  plan: Plan | null;
  used: number;
}): "ok" | "account_inactive" | "quota" {
  if (input.acct !== "active") return "account_inactive";
  if (!canGenerate(input.plan, input.used)) return "quota";
  return "ok";
}

/** Bucket unset keeps metadata only. A bucket without a client fails closed. */
export function storageChoice(
  bucketConfigured: boolean,
  clientConfigured: boolean,
): "memory" | "put" | "storage_unavailable" {
  if (!bucketConfigured) return "memory";
  if (!clientConfigured) return "storage_unavailable";
  return "put";
}

export function safeNextUrl(value: string | null, origin: string): URL {
  const home = new URL("/", origin);
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://") || /[\t\r\n]/.test(value)) {
    return home;
  }
  const next = new URL(value, home);
  return next.origin === home.origin ? next : home;
}

const ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Active means last seen within seven days. Older profiles are Idle. */
export function activityStatus(lastActiveIso: string, now: Date): "Active" | "Idle" {
  const then = new Date(lastActiveIso).getTime();
  if (Number.isNaN(then)) return "Idle";
  return now.getTime() - then <= ACTIVE_WINDOW_MS ? "Active" : "Idle";
}

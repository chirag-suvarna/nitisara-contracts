import type { Db } from "mongodb";

import type { BillingProvider } from "@/lib/billing/types";

export type ProviderWebhookEvent = {
  _id: string;
  provider: BillingProvider;
  eventId: string;
  receivedAt: Date;
  expiresAt: Date;
  state: "processing" | "failed" | "completed";
  attemptCount: number;
  leaseId?: string;
  leaseUntil?: Date;
  lastError?: string;
  completedAt?: Date;
};

const WEBHOOK_EVENT_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const WEBHOOK_EVENT_LEASE_MS = 2 * 60 * 1000;

function duplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error
    && (error as { code?: unknown }).code === 11000;
}

function eventKey(provider: BillingProvider, eventId: string): string {
  return `${provider}:${eventId}`;
}

export async function claimProviderWebhookEvent(db: Db, provider: BillingProvider, eventId: string, now: Date) {
  const events = db.collection<ProviderWebhookEvent>("billingWebhookEvents");
  const id = eventKey(provider, eventId);
  const leaseId = crypto.randomUUID();
  let claimed: ProviderWebhookEvent | null;
  try {
    claimed = await events.findOneAndUpdate({
      _id: id,
      $or: [
        { state: "failed" },
        { state: "processing", leaseUntil: { $lte: now } },
      ],
    }, {
      $set: {
        provider,
        eventId,
        state: "processing",
        leaseId,
        leaseUntil: new Date(now.getTime() + WEBHOOK_EVENT_LEASE_MS),
      },
      $setOnInsert: {
        receivedAt: now,
        expiresAt: new Date(now.getTime() + WEBHOOK_EVENT_RETENTION_MS),
      },
      $inc: { attemptCount: 1 },
      $unset: { completedAt: "", lastError: "" },
    }, { upsert: true, returnDocument: "after" });
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    claimed = null;
  }
  if (claimed) return { ok: true as const, claimed: true as const, leaseId };
  const current = await events.findOne({ _id: id });
  if (!current) throw new Error("webhook_event_state_missing");
  return { ok: true as const, claimed: false as const, completed: current.state === "completed" };
}

export async function completeProviderWebhookEvent(db: Db, provider: BillingProvider, eventId: string, leaseId: string, now: Date) {
  const result = await db.collection<ProviderWebhookEvent>("billingWebhookEvents").updateOne(
    { _id: eventKey(provider, eventId), state: "processing", leaseId },
    { $set: { state: "completed", completedAt: now }, $unset: { leaseId: "", leaseUntil: "", lastError: "" } },
  );
  return { ok: true as const, updated: result.matchedCount === 1 };
}

export async function failProviderWebhookEvent(db: Db, provider: BillingProvider, eventId: string, leaseId: string, reason: string) {
  const lastError = /^[a-z0-9_]{1,80}$/u.test(reason) ? reason : "processing_failed";
  const result = await db.collection<ProviderWebhookEvent>("billingWebhookEvents").updateOne(
    { _id: eventKey(provider, eventId), state: "processing", leaseId },
    { $set: { state: "failed", lastError }, $unset: { leaseId: "", leaseUntil: "" } },
  );
  return { ok: true as const, updated: result.matchedCount === 1 };
}

import assert from "node:assert/strict";
import test from "node:test";
import type { Db } from "mongodb";

import {
  claimProviderWebhookEvent,
  completeProviderWebhookEvent,
  failProviderWebhookEvent,
  type ProviderWebhookEvent,
} from "../../src/lib/mongo/webhook-events";

function fixture(initial: ProviderWebhookEvent[] = []) {
  const records = new Map<string, ProviderWebhookEvent>();
  for (const event of initial) records.set(event._id, structuredClone(event));
  let claimOptions: Record<string, unknown> | undefined;
  const db = {
    collection(name: string) {
      assert.equal(name, "billingWebhookEvents");
      return {
        async findOneAndUpdate(filter: Record<string, unknown>, update: Record<string, unknown>, options: Record<string, unknown>) {
          claimOptions = structuredClone(options);
          const id = String(filter._id);
          const current = records.get(id);
          const branches = filter.$or as Record<string, unknown>[];
          const matches = !current || branches?.some((branch) => {
            if (branch.state === "failed") return current.state === "failed";
            const expiry = (branch.leaseUntil as { $lte?: Date } | undefined)?.$lte;
            return branch.state === "processing" && current.state === "processing"
              && expiry instanceof Date && current.leaseUntil !== undefined && current.leaseUntil <= expiry;
          });
          if (current && !matches) throw Object.assign(new Error("duplicate key"), { code: 11000 });
          const set = update.$set as Record<string, unknown>;
          const setOnInsert = update.$setOnInsert as Record<string, unknown>;
          const next = {
            ...(current ?? setOnInsert),
            ...set,
            _id: id,
            attemptCount: (current?.attemptCount ?? 0) + Number((update.$inc as Record<string, unknown>).attemptCount),
          } as ProviderWebhookEvent;
          const unset = update.$unset as Record<string, unknown>;
          for (const key of Object.keys(unset)) delete (next as unknown as Record<string, unknown>)[key];
          records.set(id, next);
          return structuredClone(next);
        },
        async findOne(filter: Record<string, unknown>) {
          const row = records.get(String(filter._id));
          return row ? structuredClone(row) : null;
        },
        async updateOne(filter: Record<string, unknown>, update: Record<string, unknown>) {
          const row = records.get(String(filter._id));
          if (!row || row.state !== filter.state || row.leaseId !== filter.leaseId) return { matchedCount: 0 };
          Object.assign(row, update.$set);
          for (const key of Object.keys(update.$unset as Record<string, unknown>)) {
            delete (row as unknown as Record<string, unknown>)[key];
          }
          return { matchedCount: 1 };
        },
      };
    },
  } as unknown as Db;
  return { db, records, getClaimOptions: () => claimOptions };
}

test("webhook claims deduplicate active and completed deliveries and fence expired workers", async () => {
  const state = fixture();
  const received = new Date("2026-12-02T00:00:00.000Z");
  const first = await claimProviderWebhookEvent(state.db, "stripe", "evt_123", received);
  assert.equal(first.ok, true);
  assert.equal(first.claimed, true);
  if (!first.claimed) return;
  const firstRecord = state.records.get("stripe:evt_123");
  assert.equal(firstRecord?.leaseId, first.leaseId);
  assert.equal(firstRecord?.leaseUntil?.getTime(), received.getTime() + 120_000);
  assert.deepEqual(state.getClaimOptions(), { upsert: true, returnDocument: "after" });

  const duplicate = await claimProviderWebhookEvent(state.db, "stripe", "evt_123", received);
  assert.deepEqual(duplicate, { ok: true, claimed: false, completed: false });
  assert.equal(state.records.get("stripe:evt_123")?.attemptCount, 1);

  const beforeExpiry = await claimProviderWebhookEvent(state.db, "stripe", "evt_123", new Date(received.getTime() + 119_999));
  assert.deepEqual(beforeExpiry, { ok: true, claimed: false, completed: false });

  const retryTime = new Date(received.getTime() + 120_000);
  const retry = await claimProviderWebhookEvent(state.db, "stripe", "evt_123", retryTime);
  assert.equal(retry.claimed, true);
  if (!retry.claimed) return;
  assert.equal((await completeProviderWebhookEvent(state.db, "stripe", "evt_123", first.leaseId, retryTime)).updated, false);
  assert.equal((await completeProviderWebhookEvent(state.db, "stripe", "evt_123", retry.leaseId, retryTime)).updated, true);
  const completed = state.records.get("stripe:evt_123");
  assert.equal(completed?.state, "completed");
  assert.equal(completed?.completedAt?.getTime(), retryTime.getTime());
  assert.equal(completed?.leaseId, undefined);
  assert.equal(completed?.leaseUntil, undefined);

  const completedDuplicate = await claimProviderWebhookEvent(state.db, "stripe", "evt_123", retryTime);
  assert.deepEqual(completedDuplicate, { ok: true, claimed: false, completed: true });
  assert.equal(state.records.get("stripe:evt_123")?.attemptCount, 2);
  assert.equal(state.records.get("stripe:evt_123")?.expiresAt.getTime(), received.getTime() + 180 * 24 * 60 * 60 * 1000);
});

test("failed webhook processing is retryable and error details are reduced to safe codes", async () => {
  const state = fixture();
  const now = new Date("2026-12-02T00:00:00.000Z");
  const first = await claimProviderWebhookEvent(state.db, "razorpay", "delivery_1", now);
  assert.equal(first.claimed, true);
  if (!first.claimed) return;
  assert.equal((await failProviderWebhookEvent(state.db, "razorpay", "delivery_1", first.leaseId, "database unavailable")).updated, true);
  const failed = state.records.get("razorpay:delivery_1");
  assert.equal(failed?.state, "failed");
  assert.equal(failed?.lastError, "processing_failed");
  assert.equal(failed?.leaseId, undefined);
  assert.equal(failed?.leaseUntil, undefined);
  const retry = await claimProviderWebhookEvent(state.db, "razorpay", "delivery_1", now);
  assert.equal(retry.claimed, true);
  if (!retry.claimed) return;
  assert.equal((await failProviderWebhookEvent(state.db, "razorpay", "delivery_1", first.leaseId, "stale_failure")).updated, false);
  assert.equal(state.records.get("razorpay:delivery_1")?.attemptCount, 2);
  assert.equal(state.records.get("razorpay:delivery_1")?.state, "processing");
  assert.equal(state.records.get("razorpay:delivery_1")?.lastError, undefined);
  assert.equal(state.records.has("paypal:delivery_1"), false);
});

test("a retry clears stale completion and failure fields while preserving original receipt time", async () => {
  const received = new Date("2026-12-01T00:00:00.000Z");
  const retryTime = new Date("2026-12-02T00:00:00.000Z");
  const state = fixture([{
    _id: "stripe:evt_retry",
    provider: "stripe",
    eventId: "evt_retry",
    receivedAt: received,
    expiresAt: new Date("2027-05-30T00:00:00.000Z"),
    state: "failed",
    attemptCount: 1,
    completedAt: received,
    lastError: "previous_failure",
  }]);

  const retry = await claimProviderWebhookEvent(state.db, "stripe", "evt_retry", retryTime);
  assert.equal(retry.claimed, true);
  const record = state.records.get("stripe:evt_retry");
  assert.equal(record?.receivedAt.getTime(), received.getTime());
  assert.equal(record?.expiresAt.getTime(), new Date("2027-05-30T00:00:00.000Z").getTime());
  assert.equal(record?.completedAt, undefined);
  assert.equal(record?.lastError, undefined);
});

test("only duplicate-key claims are converted to an existing-event lookup", async () => {
  for (const failure of [null, "storage_unavailable", new Error("read failed"), Object.assign(new Error("other duplicate"), { code: 11001 })]) {
    const db = {
      collection() {
        return {
          async findOneAndUpdate() {
            throw failure;
          },
        };
      },
    } as unknown as Db;
    const result = await claimProviderWebhookEvent(db, "stripe", "evt_error", new Date("2026-12-02T00:00:00.000Z")).then(
      () => ({ rejected: false as const }),
      (error: unknown) => ({ rejected: true as const, error }),
    );
    assert.equal(result.rejected, true);
    if (result.rejected) assert.equal(result.error, failure);
  }
});

test("a duplicate claim whose event is missing fails with the ledger state error", async () => {
  const db = {
    collection() {
      return {
        async findOneAndUpdate() {
          throw Object.assign(new Error("duplicate key"), { code: 11000 });
        },
        async findOne() {
          return null;
        },
      };
    },
  } as unknown as Db;

  await assert.rejects(
    claimProviderWebhookEvent(db, "paypal", "evt_missing", new Date("2026-12-02T00:00:00.000Z")),
    /webhook_event_state_missing/u,
  );
});

test("bounded lowercase webhook error codes are preserved and overlong values are normalized", async () => {
  const state = fixture();
  const now = new Date("2026-12-02T00:00:00.000Z");
  const first = await claimProviderWebhookEvent(state.db, "stripe", "evt_safe_error", now);
  assert.equal(first.claimed, true);
  if (!first.claimed) return;
  assert.equal((await failProviderWebhookEvent(state.db, "stripe", "evt_safe_error", first.leaseId, "charge_refused_2")).updated, true);
  assert.equal(state.records.get("stripe:evt_safe_error")?.lastError, "charge_refused_2");

  const retry = await claimProviderWebhookEvent(state.db, "stripe", "evt_safe_error", now);
  assert.equal(retry.claimed, true);
  if (!retry.claimed) return;
  assert.equal((await failProviderWebhookEvent(state.db, "stripe", "evt_safe_error", retry.leaseId, "a".repeat(81))).updated, true);
  assert.equal(state.records.get("stripe:evt_safe_error")?.lastError, "processing_failed");
});

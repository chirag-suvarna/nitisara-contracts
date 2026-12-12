import { createHash, randomUUID } from "node:crypto";

import type { Db } from "mongodb";

export const CONTRACT_OPERATION_STATES = [
  "CREATED",
  "PDF_GENERATING",
  "PDF_READY",
  "OBJECT_UPLOAD_PENDING",
  "OBJECT_UPLOADED",
  "DB_COMMIT_PENDING",
  "COMMITTED",
  "RECONCILIATION_REQUIRED",
  "FAILED",
] as const;

export type ContractOperationState = (typeof CONTRACT_OPERATION_STATES)[number];

export type ContractOperation = {
  _id: string;
  userId: string;
  keyHash: string;
  requestDigest: string;
  state: ContractOperationState;
  createdAt: Date;
  updatedAt: Date;
  attemptCount: number;
  leaseId?: string;
  leaseUntil?: Date;
  fileKey?: string;
  lastError?: string;
  nextAttemptAt?: Date;
  expiresAt?: Date;
};

export type ContractOperationClaim =
  | { kind: "claimed"; operation: ContractOperation; leaseId: string }
  | { kind: "committed"; operation: ContractOperation }
  | { kind: "in_progress"; retryAt: Date | null }
  | { kind: "retry_later"; retryAt: Date }
  | { kind: "conflict" }
  | { kind: "reconciliation_required" }
  | { kind: "failed"; error: string };

const LEASE_MS = 5 * 60 * 1000;
export const CONTRACT_OPERATION_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 15 * 60 * 1000;
const STALE_MS = 15 * 60 * 1000;
const RECOVERY_BATCH_SIZE = 25;
const INCOMPLETE_STATES: readonly ContractOperationState[] = [
  "CREATED", "PDF_GENERATING", "PDF_READY", "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", "DB_COMMIT_PENDING",
];

const TRANSITIONS: Readonly<Record<ContractOperationState, readonly ContractOperationState[]>> = {
  CREATED: ["PDF_GENERATING", "DB_COMMIT_PENDING", "FAILED", "RECONCILIATION_REQUIRED"],
  PDF_GENERATING: ["PDF_READY", "FAILED", "RECONCILIATION_REQUIRED"],
  PDF_READY: ["OBJECT_UPLOAD_PENDING", "DB_COMMIT_PENDING", "FAILED", "RECONCILIATION_REQUIRED"],
  OBJECT_UPLOAD_PENDING: ["OBJECT_UPLOADED", "FAILED", "RECONCILIATION_REQUIRED"],
  OBJECT_UPLOADED: ["DB_COMMIT_PENDING", "RECONCILIATION_REQUIRED"],
  DB_COMMIT_PENDING: ["COMMITTED", "FAILED", "RECONCILIATION_REQUIRED"],
  COMMITTED: [],
  RECONCILIATION_REQUIRED: [],
  FAILED: ["CREATED"],
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function duplicateKey(error: unknown): boolean {
  return record(error) && error.code === 11000;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!record(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
}

export function contractRequestDigest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex");
}

export function contractIdempotencyHash(userId: string, key: string): string | null {
  if (!/^[A-Za-z0-9._~-]{16,128}$/u.test(key)) return null;
  return createHash("sha256").update(userId).update("\0").update(key).digest("hex");
}

export function canTransitionContractOperation(from: ContractOperationState, to: ContractOperationState): boolean {
  return TRANSITIONS[from].includes(to);
}

export function contractRetryDelayMs(attemptCount: number, random = 0.5): number {
  const exponent = Math.max(0, Math.min(20, Math.floor(attemptCount) - 1));
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** exponent));
  const boundedRandom = Number.isFinite(random) ? Math.min(1, Math.max(0, random)) : 0.5;
  return Math.min(RETRY_MAX_MS, Math.round(base * (0.875 + boundedRandom * 0.25)));
}

export type ContractTransactionFailure = "unknown_commit_result" | "transient_transaction_error" | "definitive_rejection" | "unclassified_outcome";

export function classifyContractTransactionFailure(error: unknown): ContractTransactionFailure {
  if (!record(error)) return "unclassified_outcome";
  const labels = Array.isArray(error.errorLabels) ? error.errorLabels : [];
  const hasLabel = (label: string) => labels.includes(label)
    || (typeof error.hasErrorLabel === "function" && (error.hasErrorLabel as (this: Record<string, unknown>, name: string) => boolean).call(error, label));
  if (hasLabel("UnknownTransactionCommitResult")) return "unknown_commit_result";
  if (hasLabel("TransientTransactionError")) return "transient_transaction_error";
  if (error.code === 121 || error.code === 11000) return "definitive_rejection";
  return "unclassified_outcome";
}

function terminalExpiry(now: Date): Date {
  return new Date(now.getTime() + CONTRACT_OPERATION_RETENTION_MS);
}

export async function readContractOperation(
  db: Db,
  userId: string,
  keyHash: string,
): Promise<ContractOperation | null> {
  return db.collection<ContractOperation>("contractOperations").findOne(
    { userId, keyHash },
    { projection: { _id: 1, userId: 1, keyHash: 1, requestDigest: 1, state: 1, createdAt: 1, updatedAt: 1,
      attemptCount: 1, leaseId: 1, leaseUntil: 1, fileKey: 1, lastError: 1, nextAttemptAt: 1, expiresAt: 1 },
    },
  );
}

export async function claimContractOperation(
  db: Db,
  userId: string,
  keyHash: string,
  requestDigest: string,
  now: Date,
): Promise<ContractOperationClaim> {
  const operations = db.collection<ContractOperation>("contractOperations");
  let operation = await readContractOperation(db, userId, keyHash);
  if (!operation) {
    const id = randomUUID();
    try {
      await operations.insertOne({
        _id: id, userId, keyHash, requestDigest, state: "CREATED", createdAt: now, updatedAt: now, attemptCount: 0,
      });
    } catch (error) {
      if (!duplicateKey(error)) {
        // An insert acknowledgement can be lost; look up the unique owner/key row before failing.
        operation = await readContractOperation(db, userId, keyHash);
        if (!operation) throw error;
      }
    }
    operation ??= await readContractOperation(db, userId, keyHash);
    if (!operation) throw new Error("contract_operation_insert_unconfirmed");
  }

  if (operation.requestDigest !== requestDigest) return { kind: "conflict" };
  if (operation.state === "COMMITTED") return { kind: "committed", operation };
  if (operation.state === "RECONCILIATION_REQUIRED") return { kind: "reconciliation_required" };
  if (operation.leaseUntil && operation.leaseUntil > now) return { kind: "in_progress", retryAt: operation.leaseUntil };
  if (operation.nextAttemptAt && operation.nextAttemptAt > now) return { kind: "retry_later", retryAt: operation.nextAttemptAt };
  if (operation.state === "FAILED" && operation.lastError === "retry_limit_reached") {
    return { kind: "failed", error: "retry_limit_reached" };
  }
  if (operation.attemptCount >= MAX_ATTEMPTS) {
    const beforeUpload = operation.state === "CREATED" || operation.state === "PDF_GENERATING" || operation.state === "PDF_READY" || operation.state === "FAILED";
    const nextState = beforeUpload ? "FAILED" : "RECONCILIATION_REQUIRED";
    await operations.updateOne(
      {
        _id: operation._id,
        userId,
        state: operation.state,
        attemptCount: operation.attemptCount,
        updatedAt: operation.updatedAt,
        $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
      },
      {
        $set: {
          state: nextState,
          updatedAt: now,
          lastError: "retry_limit_reached",
          ...(beforeUpload ? { expiresAt: terminalExpiry(now) } : {}),
        },
        $unset: { leaseId: "", leaseUntil: "", nextAttemptAt: "", ...(!beforeUpload ? { expiresAt: "" } : {}) },
      },
    );
    return beforeUpload ? { kind: "failed", error: "retry_limit_reached" } : { kind: "reconciliation_required" };
  }
  const leaseId = randomUUID();
  const priorState = operation.state;
  const nextState = priorState === "FAILED" ? "CREATED" : priorState;
  if (priorState === "FAILED" && !canTransitionContractOperation(priorState, nextState)) {
    throw new Error("contract_operation_transition_invalid");
  }
  const claimed = await operations.findOneAndUpdate(
    {
      _id: operation._id,
      userId,
      requestDigest,
      state: priorState,
      updatedAt: operation.updatedAt,
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
    },
    {
      $set: { state: nextState, leaseId, leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now },
      $inc: { attemptCount: 1 },
      $unset: { expiresAt: "", lastError: "", nextAttemptAt: "" },
    },
    { returnDocument: "after" },
  );
  if (claimed) return { kind: "claimed", operation: claimed, leaseId };

  operation = await readContractOperation(db, userId, keyHash);
  if (!operation) throw new Error("contract_operation_state_missing");
  if (operation.requestDigest !== requestDigest) return { kind: "conflict" };
  if (operation.state === "COMMITTED") return { kind: "committed", operation };
  if (operation.state === "RECONCILIATION_REQUIRED") return { kind: "reconciliation_required" };
  if (operation.nextAttemptAt && operation.nextAttemptAt > now) return { kind: "retry_later", retryAt: operation.nextAttemptAt };
  if (operation.state === "FAILED") {
    if (operation.lastError === "retry_limit_reached") return { kind: "failed", error: "retry_limit_reached" };
    return claimContractOperation(db, userId, keyHash, requestDigest, now);
  }
  return { kind: "in_progress", retryAt: operation.leaseUntil ?? null };
}

export async function transitionContractOperation(
  db: Db,
  input: {
    id: string; userId: string; leaseId: string; from: ContractOperationState; to: ContractOperationState; now: Date;
    fileKey?: string; clearFileKey?: boolean; error?: string;
  },
): Promise<boolean> {
  if (!canTransitionContractOperation(input.from, input.to)) throw new Error("contract_operation_transition_invalid");
  const set: Record<string, unknown> = {
    state: input.to,
    updatedAt: input.now,
    ...(input.to === "COMMITTED" || input.to === "FAILED" ? { expiresAt: terminalExpiry(input.now) } : {}),
    ...(input.fileKey === undefined ? {} : { fileKey: input.fileKey }),
    ...(input.error === undefined ? {} : { lastError: input.error }),
  };
  const unset: Record<string, ""> = {};
  if (input.to === "COMMITTED" || input.to === "FAILED" || input.to === "RECONCILIATION_REQUIRED") {
    unset.leaseId = "";
    unset.leaseUntil = "";
    if (input.clearFileKey) unset.fileKey = "";
  } else {
    set.leaseUntil = new Date(input.now.getTime() + LEASE_MS);
    unset.expiresAt = "";
    unset.lastError = "";
    unset.nextAttemptAt = "";
  }
  const result = await db.collection<ContractOperation>("contractOperations").updateOne(
    { _id: input.id, userId: input.userId, state: input.from, leaseId: input.leaseId },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
  );
  return result.matchedCount === 1;
}

export async function releaseContractOperation(
  db: Db,
  input: { id: string; userId: string; leaseId: string; state: ContractOperationState; error: string; now: Date; random?: number },
): Promise<boolean> {
  if (input.state === "COMMITTED" || input.state === "FAILED" || input.state === "RECONCILIATION_REQUIRED") return false;
  const attempt = await db.collection<ContractOperation>("contractOperations").findOne(
    { _id: input.id, userId: input.userId, state: input.state, leaseId: input.leaseId },
    { projection: { attemptCount: 1 } },
  );
  if (!attempt) return false;
  if (attempt.attemptCount >= MAX_ATTEMPTS && (input.state === "OBJECT_UPLOAD_PENDING" || input.state === "OBJECT_UPLOADED" || input.state === "DB_COMMIT_PENDING")) {
    const marked = await db.collection<ContractOperation>("contractOperations").updateOne(
      { _id: input.id, userId: input.userId, state: input.state, leaseId: input.leaseId },
      { $set: { state: "RECONCILIATION_REQUIRED", updatedAt: input.now, lastError: "retry_limit_reached" }, $unset: { leaseId: "", leaseUntil: "", expiresAt: "" } },
    );
    return marked.matchedCount === 1;
  }
  const nextAttemptAt = new Date(input.now.getTime() + contractRetryDelayMs(attempt.attemptCount, input.random));
  const result = await db.collection<ContractOperation>("contractOperations").updateOne(
    { _id: input.id, userId: input.userId, state: input.state, leaseId: input.leaseId },
    { $set: { updatedAt: input.now, lastError: input.error, nextAttemptAt }, $unset: { leaseId: "", leaseUntil: "" } },
  );
  return result.matchedCount === 1;
}

export async function recoverStaleContractOperations(db: Db, now: Date, limit = RECOVERY_BATCH_SIZE) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > RECOVERY_BATCH_SIZE) throw new Error("contract_operation_recovery_limit_invalid");
  const cutoff = new Date(now.getTime() - STALE_MS);
  const collection = db.collection<ContractOperation>("contractOperations");
  const candidates = await collection.find(
    { state: { $in: [...INCOMPLETE_STATES] }, updatedAt: { $lte: cutoff } },
    { projection: { _id: 1, userId: 1, state: 1, updatedAt: 1, attemptCount: 1 } },
  ).sort({ updatedAt: 1, _id: 1 }).limit(limit).maxTimeMS(5_000).toArray();

  const result = { examined: candidates.length, committed: 0, failed: 0, reconciliationRequired: 0 };
  for (const candidate of candidates) {
    const exhaustedBeforeUpload = candidate.state === "CREATED" || candidate.state === "PDF_GENERATING" || candidate.state === "PDF_READY";
    if (candidate.attemptCount >= MAX_ATTEMPTS) {
      const state = exhaustedBeforeUpload ? "FAILED" : "RECONCILIATION_REQUIRED";
      const updated = await collection.updateOne(
        {
          _id: candidate._id,
          userId: candidate.userId,
          state: candidate.state,
          updatedAt: candidate.updatedAt,
          attemptCount: candidate.attemptCount,
          $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
        },
        {
          $set: {
            state,
            updatedAt: now,
            lastError: "retry_limit_reached",
            ...(exhaustedBeforeUpload ? { expiresAt: terminalExpiry(now) } : {}),
          },
          $unset: { leaseId: "", leaseUntil: "", nextAttemptAt: "", ...(!exhaustedBeforeUpload ? { expiresAt: "" } : {}) },
        },
      );
      if (updated.matchedCount === 1) {
        if (exhaustedBeforeUpload) result.failed += 1;
        else result.reconciliationRequired += 1;
      }
      continue;
    }

    const leaseId = randomUUID();
    const claimed = await collection.findOneAndUpdate(
      {
        _id: candidate._id,
        userId: candidate.userId,
        state: candidate.state,
        updatedAt: candidate.updatedAt,
        $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
      },
      { $set: { leaseId, leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now }, $inc: { attemptCount: 1 } },
      { returnDocument: "after" },
    );
    if (!claimed) continue;

    const contract = await db.collection<{ _id: string; userId: string }>("contracts").findOne(
      { _id: claimed._id, userId: claimed.userId },
      { projection: { _id: 1 }, maxTimeMS: 5_000 },
    );
    if (contract) {
      const updated = await collection.updateOne(
        { _id: claimed._id, userId: claimed.userId, state: claimed.state, leaseId },
        { $set: { state: "COMMITTED", updatedAt: now, expiresAt: terminalExpiry(now) }, $unset: { leaseId: "", leaseUntil: "", lastError: "", nextAttemptAt: "" } },
      );
      if (updated.matchedCount === 1) result.committed += 1;
      continue;
    }

    const beforeUpload = claimed.state === "CREATED" || claimed.state === "PDF_GENERATING" || claimed.state === "PDF_READY";
    const state = beforeUpload ? "FAILED" : "RECONCILIATION_REQUIRED";
    const updated = await collection.updateOne(
      { _id: claimed._id, userId: claimed.userId, state: claimed.state, leaseId },
      {
        $set: {
          state,
          updatedAt: now,
          lastError: beforeUpload ? "process_interrupted_before_upload" : "object_or_commit_uncertain",
          ...(beforeUpload ? { expiresAt: terminalExpiry(now), nextAttemptAt: now } : {}),
        },
        $unset: { leaseId: "", leaseUntil: "", ...(!beforeUpload ? { expiresAt: "", nextAttemptAt: "" } : {}) },
      },
    );
    if (updated.matchedCount === 1) {
      if (beforeUpload) result.failed += 1;
      else result.reconciliationRequired += 1;
    }
  }
  return result;
}

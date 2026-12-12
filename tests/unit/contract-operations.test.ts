import assert from "node:assert/strict";
import test from "node:test";
import type { Db } from "mongodb";

import {
  canTransitionContractOperation,
  claimContractOperation,
  classifyContractTransactionFailure,
  CONTRACT_OPERATION_RETENTION_MS,
  CONTRACT_OPERATION_STATES,
  contractIdempotencyHash,
  contractRequestDigest,
  contractRetryDelayMs,
  recoverStaleContractOperations,
  releaseContractOperation,
  transitionContractOperation,
  type ContractOperation,
  type ContractOperationState,
} from "../../src/lib/mongo/contract-operations";

type Doc = Record<string, unknown>;

function equalValue(left: unknown, right: unknown): boolean {
  if (left instanceof Date && right instanceof Date) return left.getTime() === right.getTime();
  return left === right;
}

function matches(row: Doc, filter: Doc): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "$or") {
      if (!Array.isArray(expected) || !expected.some((branch) => matches(row, branch as Doc))) return false;
      continue;
    }
    const actual = row[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date) && !Array.isArray(expected)) {
      for (const [operator, value] of Object.entries(expected)) {
        if (operator === "$in" && (!Array.isArray(value) || !value.includes(actual))) return false;
        if (operator === "$exists" && Boolean(value) !== (actual !== undefined)) return false;
        if (operator === "$lte" && (!(actual instanceof Date) || !(value instanceof Date) || actual > value)) return false;
      }
      continue;
    }
    if (!equalValue(actual, expected)) return false;
  }
  return true;
}

function fixture(options: {
  loseInsertAcknowledgment?: boolean;
  failContractLookup?: boolean;
  duplicateInsertWithoutRow?: boolean;
  insertError?: unknown;
} = {}) {
  const operations = new Map<string, ContractOperation>();
  const contracts = new Map<string, Doc>();
  const recoveryQueries: Array<{ filter: Doc; options: Doc; sort?: Doc; limit?: number; maxTimeMS?: number }> = [];
  const operationReads: Array<{ filter: Doc; options: Doc }> = [];
  const contractReads: Array<{ filter: Doc; options: Doc }> = [];
  const insertAttempts: ContractOperation[] = [];
  const claimWrites: Array<{ filter: Doc; update: Doc; options: Doc }> = [];
  const updateWrites: Array<{ filter: Doc; update: Doc }> = [];
  let loseInsertAcknowledgment = options.loseInsertAcknowledgment ?? false;
  let failContractLookup = options.failContractLookup ?? false;
  let duplicateInsertWithoutRow = options.duplicateInsertWithoutRow ?? false;
  let insertError = options.insertError;
  let dropNextLeaseUpdate = false;
  let dropNextUpdate = false;
  let beforeClaimUpdate: (() => Promise<void>) | null = null;
  const db = {
    collection(name: string) {
      if (name === "contractOperations") {
        return {
          async findOne(filter: Doc, findOptions: Doc = {}) {
            operationReads.push({ filter: structuredClone(filter), options: structuredClone(findOptions) });
            return [...operations.values()].find((row) => matches(row as unknown as Doc, filter)) ?? null;
          },
          async insertOne(row: ContractOperation) {
            insertAttempts.push(structuredClone(row));
            if (insertError !== undefined) {
              const error = insertError;
              insertError = undefined;
              throw error;
            }
            if (duplicateInsertWithoutRow) {
              duplicateInsertWithoutRow = false;
              throw Object.assign(new Error("duplicate unrelated unique key"), { code: 11000 });
            }
            if ([...operations.values()].some((current) => current.userId === row.userId && current.keyHash === row.keyHash)) {
              throw Object.assign(new Error("duplicate"), { code: 11000 });
            }
            operations.set(row._id, structuredClone(row));
            if (loseInsertAcknowledgment) {
              loseInsertAcknowledgment = false;
              throw new Error("acknowledgment lost");
            }
            return { acknowledged: true };
          },
          async findOneAndUpdate(filter: Doc, update: Doc, options: Doc = {}) {
            claimWrites.push({ filter: structuredClone(filter), update: structuredClone(update), options: structuredClone(options) });
            if (Object.hasOwn(filter, "requestDigest") && beforeClaimUpdate) await beforeClaimUpdate();
            const row = [...operations.values()].find((current) => matches(current as unknown as Doc, filter));
            if (!row) return null;
            const before = structuredClone(row);
            apply(row as unknown as Doc, update);
            return structuredClone(options.returnDocument === "after" ? row : before);
          },
          async updateOne(filter: Doc, update: Doc) {
            updateWrites.push({ filter: structuredClone(filter), update: structuredClone(update) });
            if (dropNextUpdate) {
              dropNextUpdate = false;
              return { matchedCount: 0 };
            }
            if (dropNextLeaseUpdate && Object.hasOwn(filter, "leaseId")) {
              dropNextLeaseUpdate = false;
              return { matchedCount: 0 };
            }
            const row = [...operations.values()].find((current) => matches(current as unknown as Doc, filter));
            if (!row) return { matchedCount: 0 };
            apply(row as unknown as Doc, update);
            return { matchedCount: 1 };
          },
          find(filter: Doc, options: Doc) {
            let rows = [...operations.values()].filter((row) => matches(row as unknown as Doc, filter));
            const query = { filter: structuredClone(filter), options: structuredClone(options), sort: undefined as Doc | undefined,
              limit: undefined as number | undefined, maxTimeMS: undefined as number | undefined };
            recoveryQueries.push(query);
            return {
              sort(sort: Doc) {
                query.sort = structuredClone(sort);
                rows = rows.sort((left, right) => {
                  const byDate = left.updatedAt.getTime() - right.updatedAt.getTime();
                  if (byDate !== 0) return byDate;
                  return left._id.localeCompare(right._id);
                });
                return this;
              },
              limit(max: number) { query.limit = max; rows = rows.slice(0, max); return this; },
              maxTimeMS(max: number) { query.maxTimeMS = max; return this; },
              async toArray() { return structuredClone(rows); },
            };
          },
        };
      }
      assert.equal(name, "contracts");
      return {
        async findOne(filter: Doc, findOptions: Doc = {}) {
          contractReads.push({ filter: structuredClone(filter), options: structuredClone(findOptions) });
          if (failContractLookup) {
            failContractLookup = false;
            throw new Error("simulated worker interruption");
          }
          const row = contracts.get(String(filter._id));
          return row && matches(row, filter) ? structuredClone(row) : null;
        },
      };
    },
  } as unknown as Db;
  return {
    db,
    operations,
    contracts,
    recoveryQueries,
    operationReads,
    contractReads,
    insertAttempts,
    claimWrites,
    updateWrites,
    setBeforeClaimUpdate(hook: (() => Promise<void>) | null) { beforeClaimUpdate = hook; },
    dropNextLeaseUpdate() { dropNextLeaseUpdate = true; },
    dropNextUpdate() { dropNextUpdate = true; },
  };
}

function apply(row: Doc, update: Doc): void {
  Object.assign(row, structuredClone((update.$set as Doc | undefined) ?? {}));
  for (const [key, value] of Object.entries((update.$inc as Doc | undefined) ?? {})) {
    row[key] = Number(row[key] ?? 0) + Number(value);
  }
  for (const key of Object.keys((update.$unset as Doc | undefined) ?? {})) delete row[key];
}

async function move(
  db: Db,
  operation: ContractOperation,
  leaseId: string,
  from: ContractOperationState,
  to: ContractOperationState,
  now: Date,
  fileKey?: string,
) {
  assert.equal(await transitionContractOperation(db, {
    id: operation._id, userId: operation.userId, leaseId, from, to, now,
    ...(fileKey ? { fileKey } : {}),
  }), true);
}

const now = new Date("2026-12-08T00:00:00.000Z");

test("idempotency digests are stable, owner scoped, and reject invalid keys", () => {
  assert.equal(contractRequestDigest({ b: 2, a: { y: 1, x: 0 } }), contractRequestDigest({ a: { x: 0, y: 1 }, b: 2 }));
  assert.notEqual(contractRequestDigest({ list: [1, 2] }), contractRequestDigest({ list: [2, 1] }));
  assert.notEqual(contractRequestDigest({ list: [1, 2] }), contractRequestDigest({ list: { "0": 1, "1": 2 } }));
  assert.doesNotThrow(() => contractRequestDigest({ nullable: null }));
  assert.notEqual(contractIdempotencyHash("owner-a", "0123456789abcdef"), contractIdempotencyHash("owner-b", "0123456789abcdef"));
  assert.notEqual(contractIdempotencyHash("x", `0${"1".repeat(16)}`), contractIdempotencyHash("x0", "1".repeat(16)));
  assert.equal(contractIdempotencyHash("owner-a", "short"), null);
  assert.equal(contractIdempotencyHash("owner-a", "x".repeat(15)), null);
  assert.ok(contractIdempotencyHash("owner-a", "x".repeat(16)));
  assert.ok(contractIdempotencyHash("owner-a", "x".repeat(128)));
  assert.equal(contractIdempotencyHash("owner-a", "x".repeat(129)), null);
  assert.equal(contractIdempotencyHash("owner-a", "0123456789abcde/"), null);
  assert.equal(CONTRACT_OPERATION_RETENTION_MS, 180 * 24 * 60 * 60 * 1000);
});

test("same idempotency key claims once, rejects changed payload, and permits a backed-off retry", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const first = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  assert.equal("body" in first.operation, false);
  assert.equal("contract" in first.operation, false);
  assert.equal("request" in first.operation, false);

  const duplicate = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.deepEqual(duplicate, { kind: "in_progress", retryAt: new Date(now.getTime() + 5 * 60 * 1000) });
  assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({ title: "Changed" }), now), { kind: "conflict" });

  assert.equal(await releaseContractOperation(state.db, {
    id: first.operation._id, userId: "owner-a", leaseId: first.leaseId, state: "CREATED", error: "pdf_busy", now, random: 0,
  }), true);
  const beforeRetry = await claimContractOperation(state.db, "owner-a", key, digest, new Date(now.getTime() + 1_700));
  assert.equal(beforeRetry.kind, "retry_later");
  const retry = await claimContractOperation(state.db, "owner-a", key, digest, new Date(now.getTime() + 1_750));
  assert.equal(retry.kind, "claimed");
  if (retry.kind === "claimed") {
    assert.equal(retry.operation._id, first.operation._id);
    assert.equal(retry.operation.attemptCount, 2);
    assert.equal(retry.operation.state, "CREATED");
  }
});

test("an insert acknowledgement loss is resolved by the owner-key read", async () => {
  const state = fixture({ loseInsertAcknowledgment: true });
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const first = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.equal(first.kind, "claimed");
  assert.equal(state.operations.size, 1);
  const replay = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.deepEqual(replay.kind === "in_progress" ? replay : null, {
    kind: "in_progress", retryAt: new Date(now.getTime() + 5 * 60 * 1000),
  });
});

test("a duplicate insert with no visible owner-key row fails closed", async () => {
  const state = fixture({ duplicateInsertWithoutRow: true });
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  await assert.rejects(
    claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now),
    /contract_operation_insert_unconfirmed/u,
  );
  assert.equal(state.operations.size, 0);
});

test("concurrent first requests resolve the unique owner-key insert race", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const claims = await Promise.all([
    claimContractOperation(state.db, "owner-a", key, digest, now),
    claimContractOperation(state.db, "owner-a", key, digest, now),
  ]);
  assert.equal(claims.filter((claim) => claim.kind === "claimed").length, 1);
  assert.deepEqual(claims.find((claim) => claim.kind === "in_progress"), {
    kind: "in_progress", retryAt: new Date(now.getTime() + 5 * 60 * 1000),
  });
  assert.equal(state.operations.size, 1);
});

test("claim queries remain owner scoped even when callers reuse a key hash", async () => {
  const state = fixture();
  const sharedHash = "a".repeat(64);
  const digest = contractRequestDigest({ title: "Agreement" });
  const ownerA = await claimContractOperation(state.db, "owner-a", sharedHash, digest, now);
  const ownerB = await claimContractOperation(state.db, "owner-b", sharedHash, digest, now);
  assert.equal(ownerA.kind, "claimed");
  assert.equal(ownerB.kind, "claimed");
  if (ownerA.kind !== "claimed" || ownerB.kind !== "claimed") return;
  assert.notEqual(ownerA.operation._id, ownerB.operation._id);
  assert.equal(state.operations.get(ownerA.operation._id)?.userId, "owner-a");
  assert.equal(state.operations.get(ownerB.operation._id)?.userId, "owner-b");
  assert.equal((await claimContractOperation(state.db, "owner-b", sharedHash, contractRequestDigest({ changed: true }), now)).kind, "conflict");
});

test("claim returns the post-compare-and-set operation snapshot", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  assert.equal(claim.operation.state, "CREATED");
  assert.equal(claim.operation.leaseId, claim.leaseId);
  assert.equal(claim.operation.attemptCount, 1);
  assert.equal(claim.operation.leaseUntil?.getTime(), now.getTime() + 5 * 60 * 1000);
});

test("claim uses owner, digest, state, version, and lease bounds in its compare-and-set", async () => {
  const state = fixture();
  const ownerId = "owner-a";
  const key = contractIdempotencyHash(ownerId, "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const first = await claimContractOperation(state.db, ownerId, key, digest, now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;

  assert.equal(state.insertAttempts.length, 1);
  assert.deepEqual(state.operationReads[0].filter, { userId: ownerId, keyHash: key });
  assert.deepEqual(state.operationReads[0].options, {
    projection: {
      _id: 1, userId: 1, keyHash: 1, requestDigest: 1, state: 1, createdAt: 1, updatedAt: 1,
      attemptCount: 1, leaseId: 1, leaseUntil: 1, fileKey: 1, lastError: 1, nextAttemptAt: 1, expiresAt: 1,
    },
  });
  assert.deepEqual(state.claimWrites[0], {
    filter: {
      _id: first.operation._id,
      userId: ownerId,
      requestDigest: digest,
      state: "CREATED",
      updatedAt: now,
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
    },
    update: {
      $set: {
        state: "CREATED",
        leaseId: first.leaseId,
        leaseUntil: new Date(now.getTime() + 5 * 60 * 1000),
        updatedAt: now,
      },
      $inc: { attemptCount: 1 },
      $unset: { expiresAt: "", lastError: "", nextAttemptAt: "" },
    },
    options: { returnDocument: "after" },
  });

  const activeRetry = await claimContractOperation(state.db, ownerId, key, digest, new Date(now.getTime() + 60_000));
  assert.deepEqual(activeRetry, { kind: "in_progress", retryAt: first.operation.leaseUntil });
  assert.equal(state.insertAttempts.length, 1, "an active owner/key row must not trigger another unique insert");
  assert.equal(state.claimWrites.length, 1, "an active lease must short-circuit before another lease CAS");

  const expiredAt = first.operation.leaseUntil;
  assert.ok(expiredAt);
  const reclaimed = await claimContractOperation(state.db, ownerId, key, digest, expiredAt);
  assert.equal(reclaimed.kind, "claimed");
  if (reclaimed.kind === "claimed") {
    assert.equal(reclaimed.operation.attemptCount, 2);
    assert.notEqual(reclaimed.leaseId, first.leaseId);
  }
  assert.deepEqual(state.claimWrites[1].filter.$or, [
    { leaseUntil: { $exists: false } },
    { leaseUntil: { $lte: expiredAt } },
  ]);
});

test("a non-duplicate operation insert error is rethrown when no row exists", async () => {
  const failure = new Error("local storage unavailable");
  const state = fixture({ insertError: failure });
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  await assert.rejects(
    claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now),
    (error: unknown) => error === failure,
  );
  assert.equal(state.operations.size, 0);
  assert.equal(state.insertAttempts.length, 1);
});

test("concurrent same-key claims yield one lease and an in-progress response", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const initial = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.equal(initial.kind, "claimed");
  if (initial.kind !== "claimed") return;
  const row = state.operations.get(initial.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);

  const claims = await Promise.all([
    claimContractOperation(state.db, "owner-a", key, digest, now),
    claimContractOperation(state.db, "owner-a", key, digest, now),
  ]);
  assert.equal(claims.filter((claim) => claim.kind === "claimed").length, 1);
  assert.deepEqual(claims.find((claim) => claim.kind === "in_progress"), {
    kind: "in_progress", retryAt: new Date(now.getTime() + 5 * 60 * 1000),
  });
  assert.equal(state.operations.size, 1);
});

test("an expired lease can be reassigned once without changing the operation identity", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({ title: "Agreement" });
  const first = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const retry = await claimContractOperation(state.db, "owner-a", key, digest, new Date(now.getTime() + 5 * 60 * 1000));
  assert.equal(retry.kind, "claimed");
  if (retry.kind === "claimed") {
    assert.equal(retry.operation._id, first.operation._id);
    assert.notEqual(retry.leaseId, first.leaseId);
    assert.equal(retry.operation.attemptCount, 2);
  }
});

test("reclaiming an expired lease keeps its existing processing stage", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  await move(state.db, first.operation, first.leaseId, "CREATED", "PDF_GENERATING", now);
  const row = state.operations.get(first.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);
  const reclaimed = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(reclaimed.kind, "claimed");
  if (reclaimed.kind === "claimed") {
    assert.equal(reclaimed.operation.state, "PDF_GENERATING");
    assert.equal(reclaimed.operation.attemptCount, 2);
  }
});

test("the state machine rejects backward transitions and bounds exponential retries", () => {
  const allowed: Record<ContractOperationState, readonly ContractOperationState[]> = {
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
  for (const from of CONTRACT_OPERATION_STATES) {
    for (const to of CONTRACT_OPERATION_STATES) {
      assert.equal(canTransitionContractOperation(from, to), allowed[from].includes(to), `${from} -> ${to}`);
    }
  }
  assert.equal(contractRetryDelayMs(1, 0), 1_750);
  assert.equal(contractRetryDelayMs(100, 1), 900_000);
});

test("retry jitter clamps its random input and preserves the delay bounds", () => {
  assert.equal(contractRetryDelayMs(1, 0.5), 2_000);
  assert.equal(contractRetryDelayMs(1, 1), 2_250);
  assert.equal(contractRetryDelayMs(1, -1), 1_750);
  assert.equal(contractRetryDelayMs(1, 2), 2_250);
  assert.equal(contractRetryDelayMs(1, Number.NaN), 2_000);
  assert.equal(contractRetryDelayMs(1, Number.POSITIVE_INFINITY), 2_000);
  assert.equal(contractRetryDelayMs(-4, 0.5), 2_000);
  assert.equal(contractRetryDelayMs(20, 1), 900_000);
});

test("terminal claims return committed or reconciliation status without issuing another lease", async () => {
  const committedState = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(committedState.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  await move(committedState.db, first.operation, first.leaseId, "CREATED", "DB_COMMIT_PENDING", now);
  await move(committedState.db, first.operation, first.leaseId, "DB_COMMIT_PENDING", "COMMITTED", now);
  const committed = await claimContractOperation(committedState.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(committed.kind, "committed");
  assert.equal(committedState.operations.get(first.operation._id)?.leaseId, undefined);

  const reconcileState = fixture();
  const reconcileKey = contractIdempotencyHash("owner-a", "fedcba9876543210");
  assert.ok(reconcileKey);
  const pending = await claimContractOperation(reconcileState.db, "owner-a", reconcileKey, contractRequestDigest({}), now);
  assert.equal(pending.kind, "claimed");
  if (pending.kind !== "claimed") return;
  await move(reconcileState.db, pending.operation, pending.leaseId, "CREATED", "RECONCILIATION_REQUIRED", now);
  const required = await claimContractOperation(reconcileState.db, "owner-a", reconcileKey, contractRequestDigest({}), now);
  assert.deepEqual(required, { kind: "reconciliation_required" });
  assert.equal(reconcileState.operations.get(pending.operation._id)?.leaseId, undefined);
});

test("a claim that loses its compare-and-set rereads a competing terminal result", async () => {
  for (const finalState of ["COMMITTED", "RECONCILIATION_REQUIRED"] as const) {
    const state = fixture();
    const key = contractIdempotencyHash("owner-a", finalState === "COMMITTED" ? "0123456789abcdef" : "fedcba9876543210");
    assert.ok(key);
    const initial = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(initial.kind, "claimed");
    if (initial.kind !== "claimed") continue;
    const row = state.operations.get(initial.operation._id);
    assert.ok(row);
    row.updatedAt = new Date(now.getTime() - 1);
    row.leaseUntil = new Date(now.getTime() - 1);
    state.setBeforeClaimUpdate(async () => {
      state.setBeforeClaimUpdate(null);
      if (finalState === "COMMITTED") {
        assert.equal(await transitionContractOperation(state.db, {
          id: row._id, userId: row.userId, leaseId: initial.leaseId, from: "CREATED", to: "DB_COMMIT_PENDING", now,
        }), true);
        assert.equal(await transitionContractOperation(state.db, {
          id: row._id, userId: row.userId, leaseId: initial.leaseId, from: "DB_COMMIT_PENDING", to: "COMMITTED", now,
        }), true);
      } else {
        assert.equal(await transitionContractOperation(state.db, {
          id: row._id, userId: row.userId, leaseId: initial.leaseId, from: "CREATED", to: "RECONCILIATION_REQUIRED", now,
        }), true);
      }
    });
    const replay = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(replay.kind, finalState === "COMMITTED" ? "committed" : "reconciliation_required");
  }
});

test("a claim that races with retry release observes the newly scheduled backoff", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const row = state.operations.get(first.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);
  const retryNow = new Date(now.getTime() + 10 * 60 * 1000);
  state.setBeforeClaimUpdate(async () => {
    state.setBeforeClaimUpdate(null);
    assert.equal(await releaseContractOperation(state.db, {
      id: row._id, userId: row.userId, leaseId: first.leaseId, state: "CREATED", error: "pdf_busy", now: retryNow, random: 0,
    }), true);
  });
  const retry = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), retryNow);
  assert.deepEqual(retry, { kind: "retry_later", retryAt: new Date(retryNow.getTime() + 1_750) });
  assert.equal(row.attemptCount, 1);
  assert.equal(row.leaseId, undefined);
});

test("a retry becomes claimable exactly at its nextAttemptAt boundary", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  assert.equal(await releaseContractOperation(state.db, {
    id: first.operation._id,
    userId: "owner-a",
    leaseId: first.leaseId,
    state: "CREATED",
    error: "pdf_busy",
    now,
    random: 0,
  }), true);

  const retryAt = new Date(now.getTime() + 1_750);
  assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), new Date(retryAt.getTime() - 1)), {
    kind: "retry_later", retryAt,
  });
  const atBoundary = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), retryAt);
  assert.equal(atBoundary.kind, "claimed");
  if (atBoundary.kind === "claimed") assert.equal(atBoundary.operation.attemptCount, 2);
});

test("a claim that races with a retryable failure immediately reclaims the failed operation", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const row = state.operations.get(first.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);
  state.setBeforeClaimUpdate(async () => {
    state.setBeforeClaimUpdate(null);
    assert.equal(await transitionContractOperation(state.db, {
      id: row._id, userId: row.userId, leaseId: first.leaseId, from: "CREATED", to: "FAILED", now, error: "worker_failed",
    }), true);
  });
  const retry = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(retry.kind, "claimed");
  if (retry.kind === "claimed") {
    assert.equal(retry.operation.state, "CREATED");
    assert.equal(retry.operation.attemptCount, 2);
  }
});

test("a claim that races with retry exhaustion returns the terminal failure", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const row = state.operations.get(first.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);
  state.setBeforeClaimUpdate(async () => {
    state.setBeforeClaimUpdate(null);
    assert.equal(await transitionContractOperation(state.db, {
      id: row._id,
      userId: row.userId,
      leaseId: first.leaseId,
      from: "CREATED",
      to: "FAILED",
      now,
      error: "retry_limit_reached",
    }), true);
  });
  assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now), {
    kind: "failed", error: "retry_limit_reached",
  });
});

test("a compare-and-set fallback rejects a changed digest and fails closed if the row disappeared", async () => {
  const conflictState = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const originalDigest = contractRequestDigest({ original: true });
  const first = await claimContractOperation(conflictState.db, "owner-a", key, originalDigest, now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const conflictRow = conflictState.operations.get(first.operation._id);
  assert.ok(conflictRow);
  conflictRow.updatedAt = new Date(now.getTime() - 1);
  conflictRow.leaseUntil = new Date(now.getTime() - 1);
  conflictState.setBeforeClaimUpdate(async () => {
    conflictState.setBeforeClaimUpdate(null);
    conflictRow.requestDigest = contractRequestDigest({ changed: true });
  });
  assert.deepEqual(await claimContractOperation(conflictState.db, "owner-a", key, originalDigest, now), { kind: "conflict" });

  const missingState = fixture();
  const missingKey = contractIdempotencyHash("owner-a", "fedcba9876543210");
  assert.ok(missingKey);
  const existing = await claimContractOperation(missingState.db, "owner-a", missingKey, originalDigest, now);
  assert.equal(existing.kind, "claimed");
  if (existing !== undefined && existing.kind === "claimed") {
    const row = missingState.operations.get(existing.operation._id);
    assert.ok(row);
    row.updatedAt = new Date(now.getTime() - 1);
    row.leaseUntil = new Date(now.getTime() - 1);
    missingState.setBeforeClaimUpdate(async () => {
      missingState.setBeforeClaimUpdate(null);
      missingState.operations.delete(row._id);
    });
    await assert.rejects(claimContractOperation(missingState.db, "owner-a", missingKey, originalDigest, now), /contract_operation_state_missing/u);
  }
});

test("a compare-and-set loser without an active lease returns a retryable in-progress state", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const digest = contractRequestDigest({});
  const initial = await claimContractOperation(state.db, "owner-a", key, digest, now);
  assert.equal(initial.kind, "claimed");
  if (initial.kind !== "claimed") return;
  const row = state.operations.get(initial.operation._id);
  assert.ok(row);
  row.updatedAt = new Date(now.getTime() - 1);
  row.leaseUntil = new Date(now.getTime() - 1);
  state.setBeforeClaimUpdate(async () => {
    state.setBeforeClaimUpdate(null);
    row.updatedAt = new Date(now.getTime() + 1);
    delete row.leaseId;
    delete row.leaseUntil;
  });

  assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, digest, now), {
    kind: "in_progress", retryAt: null,
  });
});

test("a stale lease cannot transition or clear the current operation object reference", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claimed = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claimed.kind, "claimed");
  if (claimed.kind !== "claimed") return;
  await move(state.db, claimed.operation, claimed.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(state.db, claimed.operation, claimed.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(state.db, claimed.operation, claimed.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/contract.pdf");
  assert.equal(await transitionContractOperation(state.db, {
    id: claimed.operation._id, userId: "owner-a", leaseId: "stale-lease", from: "OBJECT_UPLOAD_PENDING",
    to: "FAILED", now, clearFileKey: true,
  }), false);
  assert.equal(await transitionContractOperation(state.db, {
    id: claimed.operation._id, userId: "owner-b", leaseId: claimed.leaseId, from: "OBJECT_UPLOAD_PENDING",
    to: "FAILED", now, clearFileKey: true,
  }), false);
  assert.equal(await releaseContractOperation(state.db, {
    id: claimed.operation._id, userId: "owner-b", leaseId: claimed.leaseId, state: "OBJECT_UPLOAD_PENDING", error: "wrong_owner", now,
  }), false);
  assert.equal(state.operations.get(claimed.operation._id)?.state, "OBJECT_UPLOAD_PENDING");
  assert.equal(state.operations.get(claimed.operation._id)?.leaseId, claimed.leaseId);
  assert.equal(state.operations.get(claimed.operation._id)?.fileKey, "contracts/owner-a/contract.pdf");
  assert.equal(await transitionContractOperation(state.db, {
    id: claimed.operation._id, userId: "owner-a", leaseId: claimed.leaseId, from: "OBJECT_UPLOAD_PENDING",
    to: "FAILED", now, clearFileKey: true,
  }), true);
  assert.equal(state.operations.get(claimed.operation._id)?.fileKey, undefined);
  const expiresAt = state.operations.get(claimed.operation._id)?.expiresAt;
  assert.ok(expiresAt instanceof Date);
  assert.equal(expiresAt.getTime(), now.getTime() + CONTRACT_OPERATION_RETENTION_MS);
  await assert.rejects(transitionContractOperation(state.db, {
    id: claimed.operation._id, userId: "owner-a", leaseId: claimed.leaseId, from: "FAILED", to: "COMMITTED", now,
  }), /contract_operation_transition_invalid/u);
});

test("a failed transition stores its error and exact terminal retention deadline", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  assert.equal(await transitionContractOperation(state.db, {
    id: claim.operation._id,
    userId: "owner-a",
    leaseId: claim.leaseId,
    from: "CREATED",
    to: "FAILED",
    now,
    error: "pdf_rejected",
  }), true);
  const row = state.operations.get(claim.operation._id);
  assert.equal(row?.lastError, "pdf_rejected");
  assert.equal((state.updateWrites.at(-1)?.update.$set as Doc | undefined)?.lastError, "pdf_rejected");
  assert.equal(row?.expiresAt?.getTime(), now.getTime() + CONTRACT_OPERATION_RETENTION_MS);
  assert.equal(row?.expiresAt?.getTime(), now.getTime() + 180 * 24 * 60 * 60 * 1000);
});

test("committed transitions expire terminal markers and ordinary terminal transitions preserve file references by default", async () => {
  const committedState = fixture();
  const committedKey = contractIdempotencyHash("owner-a", "0000000000000001");
  assert.ok(committedKey);
  const committed = await claimContractOperation(committedState.db, "owner-a", committedKey, contractRequestDigest({}), now);
  assert.equal(committed.kind, "claimed");
  if (committed.kind !== "claimed") return;
  assert.equal(await transitionContractOperation(committedState.db, {
    id: committed.operation._id, userId: "owner-a", leaseId: committed.leaseId, from: "CREATED", to: "PDF_GENERATING", now,
  }), true);
  assert.equal(committedState.operations.get(committed.operation._id)?.expiresAt, undefined);
  assert.equal(await transitionContractOperation(committedState.db, {
    id: committed.operation._id, userId: "owner-a", leaseId: committed.leaseId, from: "PDF_GENERATING", to: "PDF_READY", now,
  }), true);
  assert.equal(await transitionContractOperation(committedState.db, {
    id: committed.operation._id, userId: "owner-a", leaseId: committed.leaseId, from: "PDF_READY", to: "DB_COMMIT_PENDING", now,
  }), true);
  assert.equal(await transitionContractOperation(committedState.db, {
    id: committed.operation._id, userId: "owner-a", leaseId: committed.leaseId, from: "DB_COMMIT_PENDING", to: "COMMITTED", now,
  }), true);
  const committedRow = committedState.operations.get(committed.operation._id);
  assert.equal(committedRow?.expiresAt?.getTime(), now.getTime() + CONTRACT_OPERATION_RETENTION_MS);
  assert.equal(committedRow?.leaseId, undefined);
  assert.equal(committedRow?.leaseUntil, undefined);

  const fileState = fixture();
  const fileKey = contractIdempotencyHash("owner-a", "0000000000000002");
  assert.ok(fileKey);
  const fileClaim = await claimContractOperation(fileState.db, "owner-a", fileKey, contractRequestDigest({}), now);
  assert.equal(fileClaim.kind, "claimed");
  if (fileClaim.kind !== "claimed") return;
  await move(fileState.db, fileClaim.operation, fileClaim.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(fileState.db, fileClaim.operation, fileClaim.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(fileState.db, fileClaim.operation, fileClaim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/retained.pdf");
  assert.equal(await transitionContractOperation(fileState.db, {
    id: fileClaim.operation._id, userId: "owner-a", leaseId: fileClaim.leaseId,
    from: "OBJECT_UPLOAD_PENDING", to: "FAILED", now,
  }), true);
  assert.equal(fileState.operations.get(fileClaim.operation._id)?.fileKey, "contracts/owner-a/retained.pdf");
});

test("nonterminal transitions renew leases and clear stale terminal metadata while reconciliation retains no TTL", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0000000000000003");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  const row = state.operations.get(claim.operation._id);
  assert.ok(row);
  row.expiresAt = new Date(now.getTime() + 60_000);
  row.lastError = "old_error";
  row.nextAttemptAt = new Date(now.getTime() + 30_000);
  const transitionAt = new Date(now.getTime() + 4 * 60 * 1000);
  assert.equal(await transitionContractOperation(state.db, {
    id: row._id, userId: "owner-a", leaseId: claim.leaseId, from: "CREATED", to: "PDF_GENERATING", now: transitionAt,
  }), true);
  assert.equal(row.leaseUntil?.getTime(), transitionAt.getTime() + 5 * 60 * 1000);
  assert.equal(row.expiresAt, undefined);
  assert.equal(row.lastError, undefined);
  assert.equal(row.nextAttemptAt, undefined);

  const uncertain = fixture();
  const uncertainKey = contractIdempotencyHash("owner-a", "0000000000000004");
  assert.ok(uncertainKey);
  const uncertainClaim = await claimContractOperation(uncertain.db, "owner-a", uncertainKey, contractRequestDigest({}), now);
  assert.equal(uncertainClaim.kind, "claimed");
  if (uncertainClaim.kind !== "claimed") return;
  assert.equal(await transitionContractOperation(uncertain.db, {
    id: uncertainClaim.operation._id, userId: "owner-a", leaseId: uncertainClaim.leaseId,
    from: "CREATED", to: "RECONCILIATION_REQUIRED", now,
  }), true);
  assert.equal(uncertain.operations.get(uncertainClaim.operation._id)?.expiresAt, undefined);
});

test("release refuses stale leases and terminal operations", async () => {
  const staleState = fixture();
  const staleKey = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(staleKey);
  const active = await claimContractOperation(staleState.db, "owner-a", staleKey, contractRequestDigest({}), now);
  assert.equal(active.kind, "claimed");
  if (active !== undefined && active.kind === "claimed") {
    assert.equal(await releaseContractOperation(staleState.db, {
      id: active.operation._id, userId: "owner-a", leaseId: "stale-lease", state: "CREATED", error: "pdf_busy", now,
    }), false);
    assert.equal(staleState.operations.get(active.operation._id)?.leaseId, active.leaseId);
  }

  const terminalStates = ["FAILED", "COMMITTED", "RECONCILIATION_REQUIRED"] as const;
  for (const terminal of terminalStates) {
    const state = fixture();
    const key = contractIdempotencyHash("owner-a", terminal === "FAILED" ? "0000000000000001" : terminal === "COMMITTED" ? "0000000000000002" : "0000000000000003");
    assert.ok(key);
    const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(claim.kind, "claimed");
    if (claim.kind !== "claimed") continue;
    if (terminal === "FAILED") await move(state.db, claim.operation, claim.leaseId, "CREATED", "FAILED", now);
    if (terminal === "COMMITTED") {
      await move(state.db, claim.operation, claim.leaseId, "CREATED", "DB_COMMIT_PENDING", now);
      await move(state.db, claim.operation, claim.leaseId, "DB_COMMIT_PENDING", "COMMITTED", now);
    }
    if (terminal === "RECONCILIATION_REQUIRED") {
      await move(state.db, claim.operation, claim.leaseId, "CREATED", "RECONCILIATION_REQUIRED", now);
    }
    assert.equal(await releaseContractOperation(state.db, {
      id: claim.operation._id, userId: "owner-a", leaseId: claim.leaseId, state: terminal, error: "ignored", now,
    }), false);
  }
});

test("transaction errors distinguish commit uncertainty, transient retries, and definitive rejection", () => {
  assert.equal(classifyContractTransactionFailure({ errorLabels: ["UnknownTransactionCommitResult"] }), "unknown_commit_result");
  assert.equal(classifyContractTransactionFailure({ hasErrorLabel: (label: string) => label === "TransientTransactionError" }), "transient_transaction_error");
  assert.equal(classifyContractTransactionFailure({ code: 121 }), "definitive_rejection");
  assert.equal(classifyContractTransactionFailure({ code: 11000 }), "definitive_rejection");
  assert.equal(classifyContractTransactionFailure(null), "unclassified_outcome");
  assert.equal(classifyContractTransactionFailure(new Error("connection failed")), "unclassified_outcome");
});

test("recovery marks a pre-upload crash retryable and does not touch object storage", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovered, { examined: 1, committed: 0, failed: 1, reconciliationRequired: 0 });
  assert.equal(state.operations.get(claim.operation._id)?.state, "FAILED");
  assert.equal(state.operations.get(claim.operation._id)?.lastError, "process_interrupted_before_upload");
  assert.equal(state.operations.get(claim.operation._id)?.attemptCount, 2);
  assert.equal(state.operations.get(claim.operation._id)?.nextAttemptAt?.getTime(), now.getTime() + 16 * 60 * 1000);
  assert.equal(state.operations.get(claim.operation._id)?.expiresAt?.getTime(), now.getTime() + 16 * 60 * 1000 + CONTRACT_OPERATION_RETENTION_MS);
  const retry = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), new Date(now.getTime() + 16 * 60 * 1000));
  assert.equal(retry.kind, "claimed");
  if (retry.kind === "claimed") {
    assert.equal(retry.operation.state, "CREATED");
    assert.equal(retry.operation.attemptCount, 3);
  }
});

test("recovery considers an operation stale at exactly fifteen minutes", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  assert.deepEqual(await recoverStaleContractOperations(state.db, new Date(now.getTime() + 14 * 60 * 1000 + 59_000)), {
    examined: 0, committed: 0, failed: 0, reconciliationRequired: 0,
  });
  assert.deepEqual(await recoverStaleContractOperations(state.db, new Date(now.getTime() + 15 * 60 * 1000)), {
    examined: 1, committed: 0, failed: 1, reconciliationRequired: 0,
  });
});

test("recovery classifies every intermediate PDF and object stage conservatively", async () => {
  const cases: Array<{ state: "PDF_GENERATING" | "PDF_READY" | "OBJECT_UPLOADED"; final: "FAILED" | "RECONCILIATION_REQUIRED" }> = [
    { state: "PDF_GENERATING", final: "FAILED" },
    { state: "PDF_READY", final: "FAILED" },
    { state: "OBJECT_UPLOADED", final: "RECONCILIATION_REQUIRED" },
  ];
  for (const [index, item] of cases.entries()) {
    const state = fixture();
    const rawKey = index === 0 ? "0000000000000011" : index === 1 ? "0000000000000012" : "0000000000000013";
    const key = contractIdempotencyHash("owner-a", rawKey);
    assert.ok(key);
    const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(claim.kind, "claimed");
    if (claim.kind !== "claimed") continue;
    await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
    if (item.state !== "PDF_GENERATING") await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
    if (item.state === "OBJECT_UPLOADED") {
      await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/recovery.pdf");
      await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", now);
    }
    const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
    assert.equal(state.operations.get(claim.operation._id)?.state, item.final);
    if (item.final === "FAILED") assert.equal(recovered.failed, 1);
    else {
      assert.equal(recovered.reconciliationRequired, 1);
      assert.equal(state.operations.get(claim.operation._id)?.fileKey, "contracts/owner-a/recovery.pdf");
    }
  }
});

test("recovery protects uploaded objects when MongoDB has no matching owner contract", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/id.pdf");
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", now);
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOADED", "DB_COMMIT_PENDING", now);
  const pending = state.operations.get(claim.operation._id);
  assert.ok(pending);
  pending.expiresAt = new Date(now.getTime() + 60_000);
  pending.nextAttemptAt = new Date(now.getTime() + 30_000);

  const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovered, { examined: 1, committed: 0, failed: 0, reconciliationRequired: 1 });
  assert.equal(state.operations.get(claim.operation._id)?.state, "RECONCILIATION_REQUIRED");
  assert.equal(state.operations.get(claim.operation._id)?.fileKey, "contracts/owner-a/id.pdf");
  assert.equal(state.operations.get(claim.operation._id)?.lastError, "object_or_commit_uncertain");
  assert.equal(state.operations.get(claim.operation._id)?.expiresAt, undefined);
  assert.equal(state.operations.get(claim.operation._id)?.nextAttemptAt, undefined);
  assert.deepEqual(state.contractReads[0], {
    filter: { _id: claim.operation._id, userId: "owner-a" },
    options: { projection: { _id: 1 }, maxTimeMS: 5_000 },
  });
  assert.equal(state.contracts.size, 0);
});

test("recovery never commits an operation from another owner's contract", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/owned.pdf");
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", now);
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOADED", "DB_COMMIT_PENDING", now);
  state.contracts.set(claim.operation._id, { _id: claim.operation._id, userId: "owner-b" });

  const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovered, { examined: 1, committed: 0, failed: 0, reconciliationRequired: 1 });
  assert.equal(state.operations.get(claim.operation._id)?.state, "RECONCILIATION_REQUIRED");
  assert.equal(state.operations.get(claim.operation._id)?.fileKey, "contracts/owner-a/owned.pdf");
});

test("recovery reconciles a committed owner contract and is idempotent", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  await move(state.db, claim.operation, claim.leaseId, "CREATED", "DB_COMMIT_PENDING", now);
  state.contracts.set(claim.operation._id, { _id: claim.operation._id, userId: "owner-a" });

  const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovered, { examined: 1, committed: 1, failed: 0, reconciliationRequired: 0 });
  assert.equal(state.operations.get(claim.operation._id)?.state, "COMMITTED");
  assert.ok(state.operations.get(claim.operation._id)?.expiresAt instanceof Date);
  assert.deepEqual(await recoverStaleContractOperations(state.db, new Date(now.getTime() + 32 * 60 * 1000)), {
    examined: 0, committed: 0, failed: 0, reconciliationRequired: 0,
  });
});

test("recovery crash after lease claim can be reclaimed and remains owner scoped", async () => {
  const state = fixture({ failContractLookup: true });
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const first = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(first.kind, "claimed");
  if (first.kind !== "claimed") return;
  const firstRecoveryAt = new Date(now.getTime() + 16 * 60 * 1000);
  await assert.rejects(recoverStaleContractOperations(state.db, firstRecoveryAt), /simulated worker interruption/u);
  const row = state.operations.get(first.operation._id);
  assert.equal(row?.state, "CREATED");
  assert.equal(row?.leaseId ? true : false, true);
  const recovery = await recoverStaleContractOperations(state.db, new Date(firstRecoveryAt.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovery, { examined: 1, committed: 0, failed: 1, reconciliationRequired: 0 });
  assert.equal(row?.state, "FAILED");
});

test("recovery batch size is capped", async () => {
  for (const invalid of [0, -1, 26, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(recoverStaleContractOperations(fixture().db, now, invalid), /contract_operation_recovery_limit_invalid/u);
  }
  assert.equal((await recoverStaleContractOperations(fixture().db, now, 1)).examined, 0);
  assert.equal((await recoverStaleContractOperations(fixture().db, now, 25)).examined, 0);
});

test("recovery uses the complete bounded query, projection, order, and deadline", async () => {
  const state = fixture();
  await recoverStaleContractOperations(state.db, now);
  assert.deepEqual(state.recoveryQueries[0], {
    filter: {
      state: { $in: ["CREATED", "PDF_GENERATING", "PDF_READY", "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", "DB_COMMIT_PENDING"] },
      updatedAt: { $lte: new Date(now.getTime() - 15 * 60 * 1000) },
    },
    options: { projection: { _id: 1, userId: 1, state: 1, updatedAt: 1, attemptCount: 1 } },
    sort: { updatedAt: 1, _id: 1 },
    limit: 25,
    maxTimeMS: 5_000,
  });
});

test("recovery leases use owner, state, version, and expiry CAS and count only a matching resolution", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const initial = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(initial.kind, "claimed");
  if (initial.kind !== "claimed") return;
  const staleAt = new Date(now.getTime() - 1);
  const row = state.operations.get(initial.operation._id);
  assert.ok(row);
  row.updatedAt = staleAt;
  delete row.leaseId;
  delete row.leaseUntil;

  const recoveryAt = new Date(now.getTime() + 16 * 60 * 1000);
  state.dropNextLeaseUpdate();
  const result = await recoverStaleContractOperations(state.db, recoveryAt);
  assert.deepEqual(result, { examined: 1, committed: 0, failed: 0, reconciliationRequired: 0 });

  const leaseCas = state.claimWrites[1];
  assert.deepEqual(leaseCas.filter, {
    _id: initial.operation._id,
    userId: "owner-a",
    state: "CREATED",
    updatedAt: staleAt,
    $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: recoveryAt } }],
  });
  assert.deepEqual(leaseCas.options, { returnDocument: "after" });
  assert.deepEqual(leaseCas.update.$inc, { attemptCount: 1 });
  const leaseSet = leaseCas.update.$set as Doc;
  assert.deepEqual(leaseSet, {
    leaseId: leaseSet.leaseId,
    leaseUntil: new Date(recoveryAt.getTime() + 5 * 60 * 1000),
    updatedAt: recoveryAt,
  });
  assert.equal(typeof leaseSet.leaseId, "string");

  assert.deepEqual(state.updateWrites.at(-1)?.filter, {
    _id: initial.operation._id,
    userId: "owner-a",
    state: "CREATED",
    leaseId: leaseSet.leaseId,
  });
  assert.equal(row.state, "CREATED", "a recovery worker that loses the final CAS must not claim resolution");
  assert.equal(row.attemptCount, 2);
  assert.equal(row.leaseId, leaseSet.leaseId);
});

test("concurrent recovery runs claim and resolve a stale operation only once", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  const recoveredAt = new Date(now.getTime() + 16 * 60 * 1000);
  const results = await Promise.all([
    recoverStaleContractOperations(state.db, recoveredAt),
    recoverStaleContractOperations(state.db, recoveredAt),
  ]);
  assert.deepEqual(results.map((result) => result.examined), [1, 1]);
  assert.equal(results.reduce((sum, result) => sum + result.failed, 0), 1);
  assert.equal(results.reduce((sum, result) => sum + result.committed + result.reconciliationRequired, 0), 0);
  assert.equal(state.operations.get(claim.operation._id)?.state, "FAILED");
  assert.equal(state.operations.get(claim.operation._id)?.attemptCount, 2);
});

test("recovery exhausts the retry budget without incrementing past eight", async () => {
  const cases: Array<{ state: ContractOperationState; fileKey?: string; final: "FAILED" | "RECONCILIATION_REQUIRED" }> = [
    { state: "CREATED", final: "FAILED" },
    { state: "OBJECT_UPLOAD_PENDING", fileKey: "contracts/owner-a/contract.pdf", final: "RECONCILIATION_REQUIRED" },
  ];
  for (const item of cases) {
    const state = fixture();
    const key = contractIdempotencyHash("owner-a", item.state === "CREATED" ? "0123456789abcdef" : "fedcba9876543210");
    assert.ok(key);
    const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(claim.kind, "claimed");
    if (claim.kind !== "claimed") continue;
    const row = state.operations.get(claim.operation._id);
    assert.ok(row);
    if (item.state === "OBJECT_UPLOAD_PENDING") {
      await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
      await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
      await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, item.fileKey);
    }
    row.attemptCount = 8;
    row.updatedAt = new Date(now.getTime() - 16 * 60 * 1000);
    row.leaseUntil = new Date(now.getTime() - 10 * 60 * 1000);
    const recoveredAt = new Date(now.getTime() + 16 * 60 * 1000);
    const result = await recoverStaleContractOperations(state.db, recoveredAt);
    assert.equal(row.state, item.final);
    assert.equal(row.attemptCount, 8);
    assert.equal(row.lastError, "retry_limit_reached");
    assert.equal(row.leaseId, undefined);
    assert.equal(row.leaseUntil, undefined);
    if (item.final === "FAILED") {
      assert.equal(result.failed, 1);
      assert.ok(row.expiresAt instanceof Date);
      assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), recoveredAt), {
        kind: "failed", error: "retry_limit_reached",
      });
    } else {
      assert.equal(result.reconciliationRequired, 1);
      assert.equal(row.fileKey, item.fileKey);
      assert.equal(row.expiresAt, undefined);
      assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), recoveredAt), {
        kind: "reconciliation_required",
      });
    }
  }
});

test("recovery retry exhaustion uses an owner, state, version, attempt, and expired-lease CAS for every stage", async () => {
  const cases: Array<{ state: ContractOperationState; final: "FAILED" | "RECONCILIATION_REQUIRED"; fileKey?: string }> = [
    { state: "CREATED", final: "FAILED" },
    { state: "PDF_GENERATING", final: "FAILED" },
    { state: "PDF_READY", final: "FAILED" },
    { state: "OBJECT_UPLOAD_PENDING", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/recovery-cap.pdf" },
    { state: "OBJECT_UPLOADED", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/recovery-cap.pdf" },
    { state: "DB_COMMIT_PENDING", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/recovery-cap.pdf" },
  ];
  for (const [index, item] of cases.entries()) {
    const state = fixture();
    const userId = "owner-a";
    const key = contractIdempotencyHash(userId, String(index).padStart(16, "0"));
    assert.ok(key);
    const initial = await claimContractOperation(state.db, userId, key, contractRequestDigest({}), now);
    assert.equal(initial.kind, "claimed");
    if (initial.kind !== "claimed") continue;
    const row = state.operations.get(initial.operation._id);
    assert.ok(row);
    const staleAt = new Date(now.getTime() - 16 * 60 * 1000);
    const recoveryAt = new Date(now.getTime() + 16 * 60 * 1000);
    row.state = item.state;
    row.attemptCount = 8;
    row.updatedAt = staleAt;
    row.leaseId = "expired-lease";
    row.leaseUntil = new Date(recoveryAt.getTime() - 1);
    row.nextAttemptAt = staleAt;
    row.expiresAt = new Date(recoveryAt.getTime() + 60_000);
    row.lastError = "temporary_failure";
    if (item.fileKey) row.fileKey = item.fileKey;

    const result = await recoverStaleContractOperations(state.db, recoveryAt);
    assert.equal(result.examined, 1);
    assert.equal(result.failed, item.final === "FAILED" ? 1 : 0);
    assert.equal(result.reconciliationRequired, item.final === "RECONCILIATION_REQUIRED" ? 1 : 0);
    assert.deepEqual(state.updateWrites[0].filter, {
      _id: row._id,
      userId,
      state: item.state,
      updatedAt: staleAt,
      attemptCount: 8,
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: recoveryAt } }],
    });
    assert.equal(row.state, item.final);
    assert.equal(row.attemptCount, 8);
    assert.equal(row.lastError, "retry_limit_reached");
    assert.equal(row.leaseId, undefined);
    assert.equal(row.leaseUntil, undefined);
    assert.equal(row.nextAttemptAt, undefined);
    if (item.final === "FAILED") assert.equal(row.expiresAt?.getTime(), recoveryAt.getTime() + CONTRACT_OPERATION_RETENTION_MS);
    else {
      assert.equal(row.expiresAt, undefined);
      assert.equal(row.fileKey, item.fileKey);
    }
  }
});

test("recovery retry exhaustion does not count a lost terminal-state CAS", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "fedcba9876543210");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  const row = state.operations.get(claim.operation._id);
  assert.ok(row);
  const staleAt = new Date(now.getTime() - 16 * 60 * 1000);
  const recoveryAt = new Date(now.getTime() + 16 * 60 * 1000);
  row.attemptCount = 8;
  row.updatedAt = staleAt;
  row.leaseUntil = new Date(recoveryAt.getTime() - 1);
  state.dropNextUpdate();

  assert.deepEqual(await recoverStaleContractOperations(state.db, recoveryAt), {
    examined: 1, committed: 0, failed: 0, reconciliationRequired: 0,
  });
  assert.deepEqual(state.updateWrites.at(-1)?.filter, {
    _id: row._id,
    userId: "owner-a",
    state: "CREATED",
    updatedAt: staleAt,
    attemptCount: 8,
    $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: recoveryAt } }],
  });
  assert.equal(row.state, "CREATED");
  assert.equal(row.attemptCount, 8);
  assert.equal(row.leaseId, claim.leaseId);
});

test("a lost final recovery compare-and-set is not counted and a later lease safely reconciles the committed contract", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/recovery-commit.pdf");
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", now);
  await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOADED", "DB_COMMIT_PENDING", now);
  state.contracts.set(claim.operation._id, { _id: claim.operation._id, userId: "owner-a" });

  const recoveryAt = new Date(now.getTime() + 16 * 60 * 1000);
  state.dropNextLeaseUpdate();
  const lost = await recoverStaleContractOperations(state.db, recoveryAt);
  assert.deepEqual(lost, { examined: 1, committed: 0, failed: 0, reconciliationRequired: 0 });
  const pending = state.operations.get(claim.operation._id);
  assert.equal(pending?.state, "DB_COMMIT_PENDING");
  assert.equal(pending?.attemptCount, 2);
  assert.equal(pending?.fileKey, "contracts/owner-a/recovery-commit.pdf");
  assert.equal(typeof pending?.leaseId, "string");
  assert.deepEqual(state.updateWrites.at(-1)?.filter, {
    _id: claim.operation._id,
    userId: "owner-a",
    state: "DB_COMMIT_PENDING",
    leaseId: pending?.leaseId,
  });

  const recovered = await recoverStaleContractOperations(state.db, new Date(recoveryAt.getTime() + 16 * 60 * 1000));
  assert.deepEqual(recovered, { examined: 1, committed: 1, failed: 0, reconciliationRequired: 0 });
  assert.equal(pending?.state, "COMMITTED");
  assert.equal(pending?.leaseId, undefined);
  assert.equal(pending?.leaseUntil, undefined);
  assert.equal(pending?.lastError, undefined);
  assert.equal(pending?.nextAttemptAt, undefined);
  assert.equal(pending?.expiresAt?.getTime(), recoveryAt.getTime() + 16 * 60 * 1000 + CONTRACT_OPERATION_RETENTION_MS);
});

test("recovery examines no more than 25 stale records in one pass", async () => {
  const state = fixture();
  const digest = contractRequestDigest({});
  for (let index = 0; index < 30; index += 1) {
    const rawKey = String(index).padStart(16, "0");
    const key = contractIdempotencyHash(`owner-${index}`, rawKey);
    assert.ok(key);
    const claim = await claimContractOperation(state.db, `owner-${index}`, key, digest, now);
    assert.equal(claim.kind, "claimed");
  }
  const recovered = await recoverStaleContractOperations(state.db, new Date(now.getTime() + 16 * 60 * 1000));
  assert.equal(recovered.examined, 25);
  assert.equal(recovered.failed, 25);
  assert.equal([...state.operations.values()].filter((operation) => operation.state === "CREATED").length, 5);
});

test("retry cap stops pre-upload work and sends possible object work to reconciliation", async () => {
  const state = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claimed = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claimed.kind, "claimed");
  if (claimed.kind !== "claimed") return;
  const row = state.operations.get(claimed.operation._id);
  assert.ok(row);
  row.attemptCount = 8;
  row.leaseUntil = new Date(now.getTime() - 1);
  row.updatedAt = new Date(now.getTime() - 1);
  const stopped = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
  assert.deepEqual(stopped, { kind: "failed", error: "retry_limit_reached" });
  assert.equal(state.operations.get(claimed.operation._id)?.state, "FAILED");
  assert.deepEqual(await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now), {
    kind: "failed", error: "retry_limit_reached",
  });

  const uploadedState = fixture();
  const uploadedKey = contractIdempotencyHash("owner-a", "fedcba9876543210");
  assert.ok(uploadedKey);
  const uploaded = await claimContractOperation(uploadedState.db, "owner-a", uploadedKey, contractRequestDigest({}), now);
  assert.equal(uploaded.kind, "claimed");
  if (uploaded.kind !== "claimed") return;
  await move(uploadedState.db, uploaded.operation, uploaded.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(uploadedState.db, uploaded.operation, uploaded.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(uploadedState.db, uploaded.operation, uploaded.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/contract.pdf");
  const uploadedRow = uploadedState.operations.get(uploaded.operation._id);
  assert.ok(uploadedRow);
  uploadedRow.attemptCount = 8;
  uploadedRow.leaseUntil = new Date(now.getTime() - 1);
  uploadedRow.updatedAt = new Date(now.getTime() - 1);
  assert.deepEqual(await claimContractOperation(uploadedState.db, "owner-a", uploadedKey, contractRequestDigest({}), now), {
    kind: "reconciliation_required",
  });
  assert.equal(uploadedRow.state, "RECONCILIATION_REQUIRED");
  assert.equal(uploadedRow.fileKey, "contracts/owner-a/contract.pdf");
});

test("claim retry exhaustion uses an owner, state, version, and expired-lease CAS for every operation stage", async () => {
  const cases: Array<{ state: ContractOperationState; final: "FAILED" | "RECONCILIATION_REQUIRED"; fileKey?: string }> = [
    { state: "CREATED", final: "FAILED" },
    { state: "PDF_GENERATING", final: "FAILED" },
    { state: "PDF_READY", final: "FAILED" },
    { state: "FAILED", final: "FAILED" },
    { state: "OBJECT_UPLOAD_PENDING", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/claim-cap.pdf" },
    { state: "OBJECT_UPLOADED", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/claim-cap.pdf" },
    { state: "DB_COMMIT_PENDING", final: "RECONCILIATION_REQUIRED", fileKey: "contracts/owner-a/claim-cap.pdf" },
  ];
  for (const [index, item] of cases.entries()) {
    const state = fixture();
    const userId = "owner-a";
    const key = contractIdempotencyHash(userId, String(index).padStart(16, "0"));
    assert.ok(key);
    const initial = await claimContractOperation(state.db, userId, key, contractRequestDigest({}), now);
    assert.equal(initial.kind, "claimed");
    if (initial.kind !== "claimed") continue;
    const row = state.operations.get(initial.operation._id);
    assert.ok(row);
    const staleAt = new Date(now.getTime() - 1);
    const expiredLease = new Date(now.getTime() - 2);
    row.state = item.state;
    row.attemptCount = 8;
    row.updatedAt = staleAt;
    row.leaseId = "old-lease";
    row.leaseUntil = expiredLease;
    row.nextAttemptAt = staleAt;
    row.expiresAt = new Date(now.getTime() + 60_000);
    row.lastError = "temporary_failure";
    if (item.fileKey) row.fileKey = item.fileKey;

    const result = await claimContractOperation(state.db, userId, key, contractRequestDigest({}), now);
    assert.deepEqual(result, item.final === "FAILED"
      ? { kind: "failed", error: "retry_limit_reached" }
      : { kind: "reconciliation_required" });
    assert.deepEqual(state.updateWrites[0].filter, {
      _id: row._id,
      userId,
      state: item.state,
      attemptCount: 8,
      updatedAt: staleAt,
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
    });
    assert.equal(row.state, item.final);
    assert.equal(row.attemptCount, 8);
    assert.equal(row.lastError, "retry_limit_reached");
    assert.equal(row.leaseId, undefined);
    assert.equal(row.leaseUntil, undefined);
    assert.equal(row.nextAttemptAt, undefined);
    if (item.final === "FAILED") assert.equal(row.expiresAt?.getTime(), now.getTime() + CONTRACT_OPERATION_RETENTION_MS);
    else {
      assert.equal(row.expiresAt, undefined);
      assert.equal(row.fileKey, item.fileKey);
    }
  }
});

test("retry release below the cap backs off, while a lost retry-limit CAS is not reported as applied", async () => {
  const belowCap = fixture();
  const key = contractIdempotencyHash("owner-a", "0123456789abcdef");
  assert.ok(key);
  const claim = await claimContractOperation(belowCap.db, "owner-a", key, contractRequestDigest({}), now);
  assert.equal(claim.kind, "claimed");
  if (claim.kind !== "claimed") return;
  await move(belowCap.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(belowCap.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(belowCap.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/release-cap.pdf");
  const row = belowCap.operations.get(claim.operation._id);
  assert.ok(row);
  row.attemptCount = 7;
  assert.equal(await releaseContractOperation(belowCap.db, {
    id: row._id, userId: row.userId, leaseId: claim.leaseId, state: "OBJECT_UPLOAD_PENDING", error: "upload_retry", now, random: 0,
  }), true);
  assert.equal(row.state, "OBJECT_UPLOAD_PENDING");
  assert.equal(row.attemptCount, 7);
  assert.equal(row.lastError, "upload_retry");
  assert.equal(row.nextAttemptAt?.getTime(), now.getTime() + contractRetryDelayMs(7, 0));
  assert.equal(row.fileKey, "contracts/owner-a/release-cap.pdf");
  assert.equal(row.leaseId, undefined);
  assert.deepEqual(belowCap.updateWrites.at(-1)?.filter, {
    _id: row._id, userId: "owner-a", state: "OBJECT_UPLOAD_PENDING", leaseId: claim.leaseId,
  });
  assert.deepEqual(belowCap.operationReads.at(-1), {
    filter: { _id: row._id, userId: "owner-a", state: "OBJECT_UPLOAD_PENDING", leaseId: claim.leaseId },
    options: { projection: { attemptCount: 1 } },
  });

  const preUploadAtCap = fixture();
  const preUploadKey = contractIdempotencyHash("owner-a", "0000000000000006");
  assert.ok(preUploadKey);
  const preUpload = await claimContractOperation(preUploadAtCap.db, "owner-a", preUploadKey, contractRequestDigest({}), now);
  assert.equal(preUpload.kind, "claimed");
  if (preUpload.kind !== "claimed") return;
  const preUploadRow = preUploadAtCap.operations.get(preUpload.operation._id);
  assert.ok(preUploadRow);
  preUploadRow.attemptCount = 8;
  assert.equal(await releaseContractOperation(preUploadAtCap.db, {
    id: preUploadRow._id, userId: "owner-a", leaseId: preUpload.leaseId, state: "CREATED", error: "pdf_busy", now, random: 0,
  }), true);
  assert.equal(preUploadRow.state, "CREATED");
  assert.equal(preUploadRow.lastError, "pdf_busy");
  assert.equal(preUploadRow.nextAttemptAt?.getTime(), now.getTime() + contractRetryDelayMs(8, 0));

  const normalLostCas = fixture();
  const normalLostKey = contractIdempotencyHash("owner-a", "0000000000000005");
  assert.ok(normalLostKey);
  const normalLost = await claimContractOperation(normalLostCas.db, "owner-a", normalLostKey, contractRequestDigest({}), now);
  assert.equal(normalLost.kind, "claimed");
  if (normalLost.kind !== "claimed") return;
  normalLostCas.dropNextLeaseUpdate();
  assert.equal(await releaseContractOperation(normalLostCas.db, {
    id: normalLost.operation._id, userId: "owner-a", leaseId: normalLost.leaseId, state: "CREATED", error: "pdf_busy", now,
  }), false);
  assert.equal(normalLostCas.operations.get(normalLost.operation._id)?.leaseId, normalLost.leaseId);

  const lostCas = fixture();
  const lostKey = contractIdempotencyHash("owner-a", "fedcba9876543210");
  assert.ok(lostKey);
  const pending = await claimContractOperation(lostCas.db, "owner-a", lostKey, contractRequestDigest({}), now);
  assert.equal(pending.kind, "claimed");
  if (pending.kind !== "claimed") return;
  await move(lostCas.db, pending.operation, pending.leaseId, "CREATED", "PDF_GENERATING", now);
  await move(lostCas.db, pending.operation, pending.leaseId, "PDF_GENERATING", "PDF_READY", now);
  await move(lostCas.db, pending.operation, pending.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/lost-release.pdf");
  const pendingRow = lostCas.operations.get(pending.operation._id);
  assert.ok(pendingRow);
  pendingRow.attemptCount = 8;
  lostCas.dropNextLeaseUpdate();
  assert.equal(await releaseContractOperation(lostCas.db, {
    id: pendingRow._id, userId: pendingRow.userId, leaseId: pending.leaseId, state: "OBJECT_UPLOAD_PENDING", error: "upload_uncertain", now,
  }), false);
  assert.equal(pendingRow.state, "OBJECT_UPLOAD_PENDING");
  assert.equal(pendingRow.leaseId, pending.leaseId);
  assert.equal(pendingRow.fileKey, "contracts/owner-a/lost-release.pdf");
});

test("a post-upload retry release at the cap preserves the object for reconciliation", async () => {
  const states = ["OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", "DB_COMMIT_PENDING"] as const;
  for (const [index, finalState] of states.entries()) {
    const state = fixture();
    const key = contractIdempotencyHash("owner-a", `000000000000002${index}`);
    assert.ok(key);
    const claim = await claimContractOperation(state.db, "owner-a", key, contractRequestDigest({}), now);
    assert.equal(claim.kind, "claimed");
    if (claim.kind !== "claimed") continue;
    await move(state.db, claim.operation, claim.leaseId, "CREATED", "PDF_GENERATING", now);
    await move(state.db, claim.operation, claim.leaseId, "PDF_GENERATING", "PDF_READY", now);
    await move(state.db, claim.operation, claim.leaseId, "PDF_READY", "OBJECT_UPLOAD_PENDING", now, "contracts/owner-a/contract.pdf");
    if (finalState === "OBJECT_UPLOADED" || finalState === "DB_COMMIT_PENDING") {
      await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", now);
    }
    if (finalState === "DB_COMMIT_PENDING") await move(state.db, claim.operation, claim.leaseId, "OBJECT_UPLOADED", "DB_COMMIT_PENDING", now);
    const row = state.operations.get(claim.operation._id);
    assert.ok(row);
    row.attemptCount = 8;
    assert.equal(await releaseContractOperation(state.db, {
      id: row._id, userId: row.userId, leaseId: claim.leaseId, state: finalState, error: "upload_uncertain", now,
    }), true);
    assert.equal(row.state, "RECONCILIATION_REQUIRED");
    assert.equal(row.attemptCount, 8);
    assert.equal(row.fileKey, "contracts/owner-a/contract.pdf");
    assert.equal(row.lastError, "retry_limit_reached");
    assert.equal(row.leaseId, undefined);
    assert.equal(row.expiresAt, undefined);
  }
});

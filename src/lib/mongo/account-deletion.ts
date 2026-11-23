import "server-only";

import { contractObjectKey } from "@/lib/contracts/access";
import { deleteContractObject } from "@/lib/cloudflare/objects";
import { createAdminClient } from "@/lib/supabase/admin";
import { lockBillingProfile, storeConfigured, withDb } from "./store";

type Job = { _id: string; queued: boolean; requestedAt: Date };

export function accountDeletion(userId: string) {
  return withDb(async (db) => ({
    ok: true as const,
    exists: Boolean(await db.collection<Job>("accountDeletions").findOne({ _id: userId }, { projection: { _id: 1 } })),
  }));
}

export function queueDeletion(userId: string, requireProfile = false) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const profile = await lockBillingProfile(db, session, userId);
    if (requireProfile && !profile && !await db.collection<Job>("accountDeletions").findOne({ _id: userId, queued: true }, { session })) {
      return { ok: false as const, error: "not_found" as const };
    }
    const current = await db.collection("billingSubscriptions").findOne({ userId, current: true }, { session });
    const open = await db.collection("billingCheckouts").findOne({ userId, status: { $in: ["starting", "pending"] } }, { session });
    if (current || open) return { ok: false as const, error: "open_billing" as const };
    await db.collection<Job>("accountDeletions").updateOne({ _id: userId }, {
      $setOnInsert: { requestedAt: new Date(), queued: true },
    }, { session, upsert: true });
    await db.collection<{ _id: string; acct: string }>("profiles").updateOne({ _id: userId }, { $set: { acct: "blocked" } }, { session });
    return { ok: true as const };
  }, { writeConcern: { w: "majority" }, readConcern: { level: "snapshot" } })));
}

/** A completed marker also blocks previously issued JWTs for the deleted identity. */
export async function processDeletion(userId: string) {
  return withDb(async (db) => {
    const jobs = db.collection<Job>("accountDeletions");
    if (!await jobs.findOne({ _id: userId, queued: true })) return { ok: true as const, completed: true };
    const contracts = db.collection<{ _id: string; userId: string; fileKey?: string | null }>("contracts");
    // shortcut: 20 sequential R2 deletes per daily sweep; batch deletion if account archives outgrow this throughput.
    const archives = await contracts.find({ userId, fileKey: { $type: "string", $ne: "" } })
      .project<{ _id: string; fileKey: string }>({ fileKey: 1 }).limit(20).toArray();
    for (const row of archives) {
      if (contractObjectKey(userId, row._id) !== row.fileKey || !await deleteContractObject(row.fileKey)) {
        return { ok: false as const, error: "storage_unavailable" as const };
      }
      await contracts.deleteOne({ _id: row._id, userId, fileKey: row.fileKey });
    }
    if (archives.length === 20) return { ok: true as const, completed: false };
    const { error } = await createAdminClient().auth.admin.deleteUser(userId);
    if (error && error.code !== "user_not_found") return { ok: false as const, error: "auth_unavailable" as const };
    await db.client.withSession((session) => session.withTransaction(async () => {
      for (const name of ["contracts", "templates", "billingCheckouts", "billingSubscriptions"]) {
        await db.collection(name).deleteMany({ userId }, { session });
      }
      await db.collection<{ _id: string }>("profiles").deleteOne({ _id: userId }, { session });
      await jobs.updateOne({ _id: userId }, { $set: { queued: false } }, { session });
    }));
    return { ok: true as const, completed: true };
  });
}

export async function sweepAccountDeletions() {
  if (!storeConfigured()) return true;
  const pending = await withDb(async (db) => ({
    ok: true as const,
    // Keep each cron run bounded while prioritizing the oldest deletion requests.
    jobs: await db.collection<Job>("accountDeletions").find({ queued: true }).sort({ requestedAt: 1 }).limit(4).toArray(),
  }));
  if (!pending.ok) return false;
  const results = await Promise.allSettled(pending.jobs.map((job) => processDeletion(job._id)));
  return results.every((result) => result.status === "fulfilled" && result.value.ok);
}

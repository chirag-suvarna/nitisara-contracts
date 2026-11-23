import "server-only";

import type { ClientSession, Db } from "mongodb";

import { activePlan, SANDBOX_RECURRING } from "@/lib/billing/terms";
import type { SubscriptionCharge, SubscriptionStatus, SubscriptionTerms, SubscriptionView } from "@/lib/billing/subscription-terms";
import type { BillingProvider, BillingRedirect } from "@/lib/billing/types";
import { checkoutPlanKey } from "@/lib/contracts/checkout";

import { lockBillingPayment, lockBillingProfile, withDb, type BillingOrder } from "./store";

export type BillingSubscription = Omit<SubscriptionTerms, "id"> & {
  _id: string;
  userId: string;
  createdAt: string;
  status: SubscriptionStatus;
  current: boolean;
  lease?: string;
  leaseUntil?: string;
  reference?: string;
  url?: string;
  subscription?: string;
  paidThrough?: string;
};

const transactionOptions = {
  readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
} as const;

function subscriptions(db: Db) {
  return db.collection<BillingSubscription>("billingSubscriptions");
}

export function subscriptionView(order: BillingSubscription): SubscriptionView {
  return {
    id: order._id, provider: order.provider, cycle: order.cycle, status: order.status,
    paidThrough: order.paidThrough ?? null,
    url: order.current && order.status === "pending" && !order.paidThrough ? order.url ?? null : null,
  };
}

export function currentSubscription(userId: string, now: Date) {
  return withDb(async (db) => {
    const collection = subscriptions(db);
    const current = await collection.findOne({ userId, current: true });
    if (current) return { ok: true as const, order: current };
    const recentlyCancelled = await collection.findOne(
      { userId, paidThrough: { $gt: now.toISOString() } }, { sort: { paidThrough: -1 } },
    );
    return { ok: true as const, order: recentlyCancelled };
  });
}

export function readSubscription(userId: string, id: string) {
  return withDb(async (db) => ({ ok: true as const, order: await subscriptions(db).findOne({ _id: id, userId }) }));
}

export function lookupSubscription(provider: BillingProvider, reference: string, checkout?: string) {
  return withDb(async (db) => ({
    ok: true as const, order: await subscriptions(db).findOne(
      checkout ? { provider, _id: checkout } : { provider, subscription: reference },
    ),
  }));
}

export function reserveSubscription(terms: SubscriptionTerms, userId: string, now: Date) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const collection = subscriptions(db);
    const profile = await lockBillingProfile(db, session, userId);
    if (!profile || ![profile.first, profile.last, profile.dob].every((value) => typeof value === "string" && value.trim())) {
      return { ok: false as const, error: "profile_required" as const };
    }
    if (profile.acct !== "active") return { ok: false as const, error: "account_inactive" as const };
    const id = terms.id;
    const existing = await collection.findOne({ _id: id, userId }, { session });
    if (existing && (existing.provider !== terms.provider || existing.cycle !== terms.cycle)) {
      return { ok: false as const, error: "checkout_conflict" as const };
    }
    if (existing?.status !== "starting" && existing) return { ok: true as const, order: existing, lease: null };

    const stamp = now.toISOString();
    const leaseUntil = new Date(now.getTime() + 120_000).toISOString();
    const lease = crypto.randomUUID();
    if (existing) {
      if (existing.leaseUntil && existing.leaseUntil > stamp) return { ok: true as const, order: existing, lease: null };
      await collection.updateOne({ _id: id, userId, status: "starting" }, { $set: { leaseUntil, lease } }, { session });
      return { ok: true as const, order: existing, lease };
    }

    const paid = activePlan(String(profile.plan ?? ""), String(profile.subState ?? ""), String(profile.paidThrough ?? ""), now.getTime(), true);
    if (paid !== "free") return { ok: false as const, error: "billing_in_progress" as const };
    await collection.updateOne(
      { userId, current: true, status: "starting", leaseUntil: { $lte: stamp } },
      { $set: { current: false, status: "closed" }, $unset: { lease: "", leaseUntil: "" } }, { session },
    );
    if (await collection.findOne({ userId, current: true }, { session })
      || await db.collection<BillingOrder>("billingCheckouts").findOne({ userId, status: { $in: ["starting", "pending"] } }, { session })) {
      return { ok: false as const, error: "billing_in_progress" as const };
    }
    const order: BillingSubscription = {
      _id: id, userId, provider: terms.provider, cycle: terms.cycle, currency: terms.currency,
      amountMinor: terms.amountMinor, planId: terms.planId, status: "starting", current: true, lease, leaseUntil, createdAt: stamp,
    };
    await collection.insertOne(order, { session });
    return { ok: true as const, order, lease };
  }, transactionOptions)));
}

export function commitSubscriptionRedirect(order: BillingSubscription, lease: string, redirect: BillingRedirect) {
  return withDb(async (db) => ({
    ok: true as const, order: await subscriptions(db).findOneAndUpdate(
      { _id: order._id, userId: order.userId, status: "starting", lease },
      { $set: { ...redirect, status: "pending", ...(order.provider !== "stripe" ? { subscription: redirect.reference } : {}) },
        $unset: { lease: "", leaseUntil: "" } },
      { returnDocument: "after" },
    ),
  }));
}

export function closeUnissuedSubscription(order: BillingSubscription) {
  return withDb(async (db) => ({
    ok: true as const, order: await subscriptions(db).findOneAndUpdate(
      { _id: order._id, userId: order.userId, status: "starting" },
      { $set: { status: "closed", current: false }, $unset: { lease: "", leaseUntil: "" } },
      { returnDocument: "after" },
    ),
  }));
}

export function updateSubscriptionState(order: BillingSubscription, status: SubscriptionStatus, providerId?: string) {
  return withDb(async (db) => {
    const collection = subscriptions(db);
    const identity = { _id: order._id, userId: order.userId };
    if (status === "closed" || status === "canceling") {
      const updated = await collection.findOneAndUpdate(
        { ...identity, status: { $ne: "closed" } },
        { $set: { status, current: status !== "closed", ...(providerId ? { subscription: providerId } : {}) } },
        { returnDocument: "after" },
      );
      if (updated) return { ok: true as const, order: updated };
    } else if (order.status !== "closed" && order.status !== "canceling") {
      const updated = await collection.findOneAndUpdate(
        { ...identity, status: order.status },
        { $set: { status, ...(providerId ? { subscription: providerId } : {}) } }, { returnDocument: "after" },
      );
      if (updated) return { ok: true as const, order: updated };
    }
    return { ok: true as const, order: await collection.findOne(identity) };
  });
}

export async function recomputeRecurringAccess(db: Db, session: ClientSession, userId: string, now: Date, subscriptionId?: string) {
  const profile = await lockBillingProfile(db, session, userId);
  if (!profile) return;
  const orders = db.collection<BillingOrder>("billingCheckouts");
  const paid = { userId, status: "paid" as const, reversedAt: { $exists: false } };
  if (subscriptionId) {
    const latest = await orders.findOne({ ...paid, subscriptionId }, { session, sort: { paidThrough: -1 } });
    await subscriptions(db).updateOne({ _id: subscriptionId, userId },
      latest?.paidThrough ? { $set: { paidThrough: latest.paidThrough } } : { $unset: { paidThrough: "" } }, { session });
  }
  const previousPlan = activePlan(String(profile.plan ?? ""), String(profile.subState ?? ""), String(profile.paidThrough ?? ""), now.getTime(), true);
  if (profile.subState !== SANDBOX_RECURRING && previousPlan !== "free") return;
  const latest = await orders.findOne(
    { ...paid, subscriptionId: { $exists: true }, paidThrough: { $gt: now.toISOString() } },
    { session, sort: { paidThrough: -1 } },
  );
  if (!latest && profile.subState !== SANDBOX_RECURRING) return;
  await db.collection<{ _id: string } & Record<string, unknown>>("profiles").updateOne({ _id: userId }, { $set: {
    plan: latest ? checkoutPlanKey(latest.cycle) : "free", subState: latest ? SANDBOX_RECURRING : "",
    paidThrough: latest?.paidThrough ?? "",
  } }, { session });
}

export function recordSubscriptionCharge(order: BillingSubscription, charge: SubscriptionCharge, now: Date) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const payments = db.collection<BillingOrder>("billingCheckouts");
    const state = await lockBillingPayment(db, session, order.provider, charge.receipt);
    const previous = await payments.findOne({ provider: order.provider, receipt: charge.receipt }, { session });
    if (previous) return { ok: previous.subscriptionId === order._id, duplicate: true };
    const terminal = state.reversal;
    const reversed = terminal && terminal.currency === order.currency && terminal.amountMinor === order.amountMinor;
    await payments.insertOne({
      _id: crypto.randomUUID(), userId: order.userId, provider: order.provider, cycle: order.cycle, currency: order.currency,
      amountMinor: order.amountMinor, createdAt: charge.paidAt, status: "paid", subscriptionId: order._id, ...charge,
      ...(reversed ? { reversedAt: terminal.at, reversalReason: terminal.reason } : {}),
    }, { session });
    await recomputeRecurringAccess(db, session, order.userId, now, order._id);
    return { ok: true as const, duplicate: false };
  }, transactionOptions)));
}

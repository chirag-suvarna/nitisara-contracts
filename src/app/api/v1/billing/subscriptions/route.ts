import { currencyFor, sandboxOrigin, sandboxProviders, subscriptionPlanId } from "@/lib/billing/config";
import { sweepPrepaidOrders } from "@/lib/billing/prepaid-settlement";
import { startSubscription } from "@/lib/billing/subscription-providers";
import { refreshSubscription } from "@/lib/billing/subscription-settlement";
import { subscriptionInput } from "@/lib/billing/subscription-terms";
import { checkoutPrice } from "@/lib/billing/terms";
import { checkoutPlanKey } from "@/lib/contracts/checkout";
import { planByKey } from "@/lib/contracts/plans";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { storeConfigured } from "@/lib/mongo/store";
import { loadBillingCatalog } from "@/lib/mongo/store";
import {
  commitSubscriptionRedirect, currentSubscription, readSubscription, reserveSubscription, subscriptionView,
} from "@/lib/mongo/subscription-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const gated = await openProductGet(request);
  if (!gated.ok) return gated.response;
  const session = await sessionOrResponse(gated.headers);
  if (!session.ok) return session.response;
  gated.headers.set("Cache-Control", "private, no-store");
  const configured = storeConfigured();
  const enabled = configured ? sandboxProviders(process.env) : [];
  const providers = {
    monthly: enabled.filter((provider) => subscriptionPlanId(process.env, provider, "monthly") !== null),
    annual: enabled.filter((provider) => subscriptionPlanId(process.env, provider, "annual") !== null),
  };
  if (!configured) return productJson({ providers, subscription: null }, 200, gated.headers);
  const result = await currentSubscription(session.user.id, new Date());
  if (!result.ok) return productJson({ error: result.error }, 503, gated.headers);
  return productJson({ providers, subscription: result.order ? subscriptionView(result.order) : null }, 200, gated.headers);
}

export async function POST(request: Request) {
  const gated = await openProduct(request);
  if (!gated.ok) return gated.response;
  gated.headers.set("Cache-Control", "private, no-store");
  const reply = (body: object, status = 200) => productJson(body, status, gated.headers);
  const input = subscriptionInput(gated.body);
  if (!input) return reply({ error: "invalid_body" }, 400);
  const origin = sandboxOrigin(process.env);
  if (!origin || !storeConfigured()) return reply({ error: "payments_unavailable" }, 503);
  const from = request.headers.get("origin");
  if (from && from !== origin) return reply({ error: "forbidden" }, 403);
  const session = await sessionOrResponse(gated.headers);
  if (!session.ok) return session.response;
  const owner = session.user.id;
  try {
    if (input.action !== "start") {
      const found = await readSubscription(owner, input.id);
      if (!found.ok) return reply({ error: found.error }, 503);
      if (!found.order) return reply({ error: "not_found" }, 404);
      if (!sandboxProviders(process.env).includes(found.order.provider)) return reply({ error: "payments_unavailable" }, 503);
      const result = await refreshSubscription(found.order, input.action === "cancel");
      if (!result.ok) return reply({ error: result.error }, 503);
      return result.order ? reply({ subscription: subscriptionView(result.order) }) : reply({ error: "checkout_conflict" }, 409);
    }
    const planId = subscriptionPlanId(process.env, input.provider, input.cycle);
    if (planId === null) return reply({ error: "payments_unavailable" }, 503);
    const catalog = await loadBillingCatalog();
    if (!catalog.ok) return reply({ error: "payments_unavailable" }, 503);
    const plan = planByKey(catalog.plans, checkoutPlanKey(input.cycle));
    if (!plan || !Number.isSafeInteger(plan.price * 100) || plan.price <= 0) return reply({ error: "payments_unavailable" }, 503);
    const now = new Date();
    const reviewed = await sweepPrepaidOrders(sandboxProviders(process.env), now, { userId: owner });
    if (!reviewed) return reply({ error: "payments_unavailable" }, 503);
    const reserved = await reserveSubscription({
      id: input.id, provider: input.provider, cycle: input.cycle,
      planId, currency: currencyFor(input.provider), amountMinor: checkoutPrice(input.cycle, Math.round(plan.price * 100)),
    }, owner, now);
    if (!reserved?.ok) {
      const error = reserved?.error ?? "store_unavailable";
      return reply({ error }, error === "store_unavailable" ? 503 : error === "account_inactive" ? 403 : 409);
    }
    const order = reserved.order;
    if (order.status === "pending" && order.url) return reply({ subscription: subscriptionView(order) });
    if (!reserved.lease) return reply({ error: "checkout_conflict" }, 409);
    const redirect = await startSubscription({ ...order, id: order._id }, origin);
    const stored = await commitSubscriptionRedirect(order, reserved.lease, redirect);
    if (!stored.ok) return reply({ error: stored.error }, 503);
    if (!stored.order) return reply({ error: "checkout_conflict" }, 409);
    return reply({ subscription: subscriptionView(stored.order) });
  } catch {
    return reply({ error: "payments_unavailable" }, 503);
  }
}

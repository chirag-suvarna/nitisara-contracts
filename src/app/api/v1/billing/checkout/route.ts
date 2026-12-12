import { currencyFor, sandboxOrigin, sandboxProviders } from "@/lib/billing/config";
import { settlePrepaidOrder, sweepPrepaidOrders } from "@/lib/billing/prepaid-settlement";
import { sandboxCheckoutProviders } from "@/lib/billing/providers";
import { sandboxReceiptPdf } from "@/lib/billing/receipt";
import { checkoutId, sandboxCheckout } from "@/lib/billing/terms";
import { CYCLE_META } from "@/lib/contracts/checkout";
import { checkoutRefusal } from "@/lib/contracts/flows";
import { normalizePromoCode } from "@/lib/contracts/promos";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { ownerPaymentsScope, readPageRequest } from "@/lib/mongo/pagination";
import { listPaymentReceipts, prepareBillingOrder, readBillingOrder, readPaymentReceipt, storeBillingRedirect, storeConfigured } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const { headers } = opened;
  const params = new URL(request.url).searchParams;
  const receiptId = params.get("receipt");
  if (params.get("history") === "1" || receiptId !== null) {
    const session = await sessionOrResponse(headers);
    if (!session.ok) return session.response;
    headers.set("Cache-Control", "private, no-store");
    if (receiptId !== null) {
      if (!checkoutId(receiptId)) return productJson({ error: "not_found" }, 404, headers);
      const result = await readPaymentReceipt(session.user.id, receiptId);
      if (!result.ok) return productJson({ error: result.error }, 503, headers);
      if (!result.payment) return productJson({ error: "not_found" }, 404, headers);
      const file = sandboxReceiptPdf(result.payment.receipt, result.payment.reference);
      headers.set("Content-Type", "application/pdf");
      headers.set("Content-Disposition", `attachment; filename="sandbox-receipt-${receiptId}.pdf"`);
      return new Response(Buffer.from(file), { headers });
    }
    const before = params.get("before");
    if (before !== null && params.has("cursor")) return productJson({ error: "invalid_body" }, 400, headers);
    if (before !== null && !checkoutId(before)) return productJson({ error: "invalid_body" }, 400, headers);
    const paging = new URLSearchParams(params);
    if (!paging.has("limit")) paging.set("limit", "20");
    const page = readPageRequest(paging, ownerPaymentsScope(session.user.id), 20);
    if (!page.ok) return productJson({ error: page.error }, 400, headers);
    const result = await listPaymentReceipts(session.user.id, before, page.page);
    if (!result.ok) return productJson({ error: result.error }, 503, headers);
    return productJson({ items: result.receipts, receipts: result.receipts, next: result.next, pageInfo: result.pageInfo }, 200, headers);
  }
  const providers = storeConfigured() ? sandboxProviders(process.env) : [];
  return productJson({ providers }, 200, headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const reply = (body: object, status = 200) => productJson(body, status, opened.headers);
  const origin = sandboxOrigin(process.env);
  const enabled = sandboxProviders(process.env);
  if (!origin || !enabled.length || !storeConfigured()) {
    if (sandboxCheckout(opened.body)) return reply({ error: "payments_unavailable" }, 503);
    const refused = checkoutRefusal(opened.body);
    return reply(refused.body, refused.status);
  }
  const requestOrigin = request.headers.get("origin");
  if (requestOrigin && requestOrigin !== origin) return reply({ error: "forbidden" }, 403);
  const input = sandboxCheckout(opened.body);
  if (!input) return reply({ error: "invalid_body" }, 400);
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  try {
    if (input.action === "start") {
      if (!enabled.includes(input.provider)) return reply({ error: "payments_unavailable" }, 503);
      const promoCode = normalizePromoCode(input.code);
      const now = new Date();
      await sweepPrepaidOrders(enabled, now, { userId, promoCode });
      const currency = currencyFor(input.provider);
      const result = await prepareBillingOrder({
        _id: input.id, userId, provider: input.provider, cycle: input.cycle, currency, promoCode,
        expectedAmountMinor: input.expectedAmountMinor,
      }, now);
      if (!result.ok) {
        if (result.error === "store_unavailable") return reply({ error: result.error }, 503);
        if (result.error === "invalid_promo") return reply({ error: result.error, message: result.message }, 400);
        if (result.error === "account_inactive" || result.error === "forbidden") return reply({ error: result.error }, 403);
        return reply({ error: result.error }, 409);
      }
      const order = result.order;
      if (order.provider !== input.provider || order.cycle !== input.cycle || order.currency !== currency
        || (order.promoCode ?? "") !== promoCode
        || (input.expectedAmountMinor !== undefined && input.expectedAmountMinor !== order.amountMinor)) {
        return reply({ error: "checkout_conflict" }, 409);
      }
      if (order.status === "pending" && order.url) return reply({ url: order.url });
      if (order.status !== "starting") return reply({ error: "checkout_closed" }, 409);

      const returnUrl = new URL("/", origin);
      returnUrl.searchParams.set("checkout", order._id);
      const cancelUrl = new URL(returnUrl);
      cancelUrl.searchParams.set("checkout_cancel", "1");
      const redirect = await sandboxCheckoutProviders[input.provider].start({
        id: order._id, currency, amountMinor: order.amountMinor, title: CYCLE_META[input.cycle].billName,
        returnUrl: returnUrl.href, cancelUrl: cancelUrl.href,
      });
      const stored = await storeBillingRedirect(order, redirect, new Date());
      if (!stored.ok) return reply({ error: stored.error }, 503);
      if (stored.order?.status !== "pending" || !stored.order.url) return reply({ error: "checkout_closed" }, 409);
      return reply({ url: stored.order.url });
    }

    const lookup = await readBillingOrder(userId, input.id);
    if (!lookup.ok) return reply({ error: lookup.error }, 503);
    const order = lookup.order;
    if (!order) return reply({ error: "not_found" }, 404);
    if (order.status === "pending" && !enabled.includes(order.provider)) return reply({ error: "payments_unavailable" }, 503);
    const outcome = await settlePrepaidOrder(order, new Date());
    if (!outcome.ok) return reply({ error: outcome.error }, outcome.error === "store_unavailable" ? 503 : 409);
    return reply(outcome.status === "paid" ? { status: "paid", paidThrough: outcome.paidThrough } : { status: outcome.status });
  } catch {
    return reply({ error: "payments_unavailable" }, 503);
  }
}

import assert from "node:assert/strict";
import test from "node:test";

import { contractObjectKey, safeNextUrl } from "../../src/lib/contracts/access";
import { niceDate } from "../../src/lib/contracts/dates";
import { readAccountPatch, readAdminPlanPatch, readAdminUserDeletion, readGenerateInput, readQuoteInput, readReviewInput } from "../../src/lib/contracts/input";
import { markOverviewViewer, overviewReport, subInfo } from "../../src/lib/contracts/overview";
import { BUILTIN_PLANS } from "../../src/lib/contracts/plans";
import { ADMIN_GRANT } from "../../src/lib/billing/terms";
import { EMPTY_DRAFT_ERROR, blankReview, markReviewed, reopenReview, requestReview, saveAdvisorDraft } from "../../src/lib/contracts/review";
import { PROMO_MAX_USES_ERROR, PROMO_SCHEDULE_ERROR, validatePromoDraft } from "../../src/lib/contracts/validate";
import type { UserProfile } from "../../src/lib/contracts/types";

test("OAuth redirects keep valid local paths and reject unsafe destinations", () => {
  const app = "https://example.invalid";
  assert.equal(safeNextUrl("/auth/../?mode=templates#start", app).href, `${app}/?mode=templates#start`);
  assert.equal(safeNextUrl(null, app).href, `${app}/`);
  assert.equal(safeNextUrl("//example.com/path", app).href, `${app}/`);
  assert.equal(safeNextUrl("/account\t/settings", app).href, `${app}/`);
});

test("contract file keys identify both the owner and the saved record", () => {
  assert.equal(contractObjectKey("user-1", "contract-1"), "contracts/user-1/contract-1.pdf");
  assert.equal(contractObjectKey("user-1/other", "contract-1"), null);
  assert.equal(contractObjectKey("user-1", ""), null);
});

test("generation input rejects a dangerous own key and ignores extra fields", () => {
  const polluted: Record<string, unknown> = Object.create(null);
  Object.defineProperty(polluted, "__proto__", { value: { admin: true }, enumerable: true });
  polluted.templateId = "nda";
  assert.equal(readGenerateInput(polluted), null);
  const parsed = readGenerateInput({ templateId: "nda", plan: "yearly", acct: "blocked", notes: "Keep this." });
  assert.equal(parsed?.templateId, "nda");
  assert.equal(parsed?.notes, "Keep this.");
  assert.equal(parsed?.opts.disp, true);
  assert.equal("plan" in (parsed ?? {}), false);
  assert.equal(readGenerateInput({ templateId: "nda", notes: "x".repeat(4001) }), null);
  assert.equal(readQuoteInput({ cycle: "annual", code: "FLAT100" })?.cycle, "annual");
  assert.equal(readQuoteInput({ cycle: "weekly", code: "FLAT100" }), null);
  assert.equal(readAccountPatch({ userId: "user-1", acct: "suspended", role: "admin" })?.acct, "suspended");
  assert.equal(readAccountPatch({ userId: "user-1", acct: "deleted" }), null);
  assert.deepEqual(readAdminPlanPatch({ userId: "user-1", plan: "yearly" }), { userId: "user-1", plan: "yearly" });
  assert.equal(readAdminPlanPatch({ userId: "user-1", plan: "yearly", acct: "active" }), null);
  assert.equal(readAdminPlanPatch({ userId: "../other", plan: "yearly" }), null);
  assert.deepEqual(readAdminUserDeletion({ userId: "user-1", confirmation: "DELETE" }), { userId: "user-1" });
  assert.equal(readAdminUserDeletion({ userId: "user-1", confirmation: "delete" }), null);
  assert.equal(readReviewInput({ action: "request", contractId: "c1" })?.action, "request");
  assert.equal(readReviewInput({ action: "delete", contractId: "c1" }), null);
});

test("administrator plan grants do not appear as recurring revenue", () => {
  const user: UserProfile = {
    id: "user-2", first: "Plan", last: "Grant", email: "grant@example.invalid", phone: "",
    plan: "yearly", acct: "active", memberSince: "2026-01-01", lastActive: "2026-01-01", contracts: 2,
    status: "Idle", subState: ADMIN_GRANT, subEnd: "", paidThrough: "", prevPlan: "",
  };
  const report = overviewReport([user], new Date("2026-01-10T00:00:00Z"));
  assert.equal(report.proCount, 1);
  assert.equal(report.paidUsers, 1);
  assert.equal(report.mrr, 0);
  assert.equal(subInfo(user, BUILTIN_PLANS, new Date("2026-01-10T00:00:00Z")), null);
  assert.equal(markOverviewViewer([user], user.id)[0]?.isYou, true);
  assert.equal(markOverviewViewer([user], "another-user")[0]?.isYou, false);
});

test("generation dates accept blanks and real calendar dates", () => {
  const input = { templateId: "nda" };
  assert.equal(readGenerateInput({ ...input, date: "" })?.date, "");
  assert.equal(readGenerateInput({ ...input, date: "2028-02-29" })?.date, "2028-02-29");
  assert.equal(readGenerateInput({ ...input, date: "2026-02-29" }), null);
  assert.equal(readGenerateInput({ ...input, date: "11/16/2026" }), null);
  assert.equal(niceDate("2026-02-29"), "");
});

test("review moves through pending, reviewed, and reopened without an empty draft", () => {
  const requested = requestReview(blankReview(), "2026-11-16T10:00:00.000Z", [{ h: "1. Terms", p: "Original wording" }]);
  assert.equal(requested?.status, "pending");
  assert.equal(requested?.draft[0]?.p, "Original wording");
  assert.equal(requestReview(requested ?? blankReview(), "later", []), null);
  const empty = saveAdvisorDraft(requested ?? blankReview(), [{ h: " ", p: "" }], "note");
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.error, EMPTY_DRAFT_ERROR);
  const saved = saveAdvisorDraft(requested ?? blankReview(), [{ h: "1. Terms", p: "Advisor wording" }], "Checked");
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  const reviewed = markReviewed(saved.state, "2026-11-16T12:00:00.000Z");
  assert.equal(reviewed?.status, "reviewed");
  assert.equal(reviewed?.reviewed[0]?.p, "Advisor wording");
  assert.equal(reviewed?.draft[0]?.p, "Advisor wording");
  const reopened = reopenReview(reviewed ?? saved.state);
  assert.equal(reopened.status, "pending");
  assert.equal(reopened.reviewedAt, null);
  assert.equal(reopened.draft[0]?.p, "Advisor wording");
});

test("a paid user marked ended on a free plan still follows the stored previous plan", () => {
  const user: UserProfile = {
    id: "user-2",
    first: "Dev",
    last: "Rao",
    email: "dev@example.com",
    phone: "",
    memberSince: "2025-01-10",
    plan: "pro",
    contracts: 4,
    acct: "active",
    lastActive: "2026-11-01",
    status: "Idle",
    subState: "ended",
  };
  const now = new Date(2026, 10, 16, 15, 0, 0);
  const info = subInfo(user, BUILTIN_PLANS, now);
  assert.equal(info?.state, "active");
  const report = overviewReport([user], now, BUILTIN_PLANS);
  assert.equal(report.proCount, 1);
  assert.equal(report.paying, 1);
  assert.equal(report.activity.idle, 1);
  assert.equal(report.topTemplate, null);
});

test("promo schedule and max-use edits fail closed", () => {
  const inverted = validatePromoDraft({
    code: "SAVE25",
    type: "flat",
    value: "50",
    scope: "all",
    startsAt: "2026-12-01",
    expiresAt: "2026-11-01",
    existingCodes: [],
  });
  assert.equal(inverted.ok, false);
  if (!inverted.ok) assert.equal(inverted.errors.schedule, PROMO_SCHEDULE_ERROR);
  const lowered = validatePromoDraft({
    code: "SAVE25",
    type: "flat",
    value: "50",
    scope: "all",
    maxUses: "1",
    editing: { code: "SAVE25", uses: 4, active: true },
    existingCodes: ["SAVE25"],
  });
  assert.equal(lowered.ok, false);
  if (!lowered.ok) assert.equal(lowered.errors.maxUses, PROMO_MAX_USES_ERROR);
});

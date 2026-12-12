import assert from "node:assert/strict";
import test from "node:test";
import { Worker } from "node:worker_threads";

import { activityStatus, contractObjectKey, generationAccess, safeId, safeNextUrl, storageChoice } from "../../src/lib/contracts/access";
import { adminEmails, isAdminEmail } from "../../src/lib/contracts/admins";
import { catalogTemplates, countLine, filterTemplates, formatUses, templateById } from "../../src/lib/contracts/catalog";
import {
  CYCLE_META,
  capturePayment,
  checkoutAmounts,
  quotePromo,
} from "../../src/lib/contracts/checkout";
import { clauseTitle, sections } from "../../src/lib/contracts/document";
import { COUNTRIES } from "../../src/lib/contracts/countries";
import { displayName, initialsOf, overviewReport, subChargeInMonth, subInfo } from "../../src/lib/contracts/overview";
import { addOverviewUser, createOverviewAccumulator, finishOverviewAccumulator } from "../../src/lib/contracts/overview-stream";
import { parseTemplateText, templateFromText } from "../../src/lib/contracts/parse-template";
import { buildPdf, layoutPdf, UnsupportedPdfTextError } from "../../src/lib/contracts/pdf";
import {
  PdfCapacityError,
  PdfRenderAbortedError,
  PdfWorkerPool,
} from "../../src/lib/contracts/pdf-worker";
import {
  BUILTIN_PLANS,
  canGenerate,
  contractsLeft,
  isPaidPlan,
  mergePlans,
  planAllowance,
  planBadgeClass,
  planByKey,
  planPriceText,
  tagHex,
  usageNote,
  usageRing,
} from "../../src/lib/contracts/plans";
import { BUILTIN_PROMOS, mergePromos, promoByCode, promoDiscountFor, promoEligibility, promoStatus } from "../../src/lib/contracts/promos";
import { phoneError, searchCountries } from "../../src/lib/contracts/phone";
import {
  blankReview,
  canDecideReview,
  canRequestReview,
  ensureDraft,
  markReviewed,
  ownerReview,
  reopenReview,
  requestReview,
  reviewBadge,
  reviewedModel,
  saveAdvisorDraft,
} from "../../src/lib/contracts/review";
import { risksFor } from "../../src/lib/contracts/risks";
import { DOB_ERROR, validateDateOfBirth, validatePromoDraft } from "../../src/lib/contracts/validate";
import { buildRtf } from "../../src/lib/contracts/word";
import type { DocumentModel, UserProfile } from "../../src/lib/contracts/types";

const TODAY = new Date(2026, 10, 16, 15, 30, 0);
const TODAY_ISO = "2026-11-16";

function profile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: "user-1",
    first: "Asha",
    last: "Nair",
    email: "asha@example.com",
    phone: "+91 9876543210",
    memberSince: "2024-03-15",
    plan: "free",
    contracts: 0,
    acct: "active",
    lastActive: TODAY_ISO,
    status: "Active",
    ...overrides,
  };
}

function sla(overrides: Partial<DocumentModel> = {}): DocumentModel {
  return {
    tpl: templateById("service-level-agreement"),
    title: "Service Level Agreement",
    pa: "Priya Mehta",
    pb: "Arun Shah",
    date: "2026-01-15",
    term: "12 months",
    amount: "1000",
    city: "Mumbai",
    extra: "pricing",
    notes: "",
    ...overrides,
  };
}

test("catalogue contains only the SLA and keeps the category filter", () => {
  const templates = catalogTemplates();
  assert.deepEqual(templates.map(({ id }) => id), ["service-level-agreement"]);
  assert.deepEqual(filterTemplates(templates, { q: " Service Level " }).map(({ id }) => id), ["service-level-agreement"]);
  assert.deepEqual(filterTemplates(templates, { q: "SLA", cat: "Finance" }), []);
  assert.equal(countLine(0, templates.length, "All", " <unknown> "), `Showing 0 of ${templates.length} templates matching “<unknown>”`);
});

test("newest sorting puts recent uploads ahead of older uploads and the built-in catalogue", () => {
  const templates = catalogTemplates();
  const builtin = templateById("service-level-agreement", templates);
  const older = { ...builtin, id: "older", uploaded: true, added: 1700000000000 };
  const newer = { ...builtin, id: "newer", uploaded: true, added: 1710000000000 };
  const sorted = filterTemplates([builtin, older, newer], { sort: "newest" });
  assert.deepEqual(sorted.map(({ id }) => id), ["newer", "older", "service-level-agreement"]);
});

test("clause titles use the first three words, so the longer employee key never matches", () => {
  assert.equal(clauseTitle("The Employee will not join a competitor for one year."), "Duties");
  assert.equal(clauseTitle("The Employee will keep ordinary hours."), "Duties");
  assert.equal(clauseTitle("Something entirely new here."), "Key Term");
});

test("builtin promo math matches the checkout amounts", () => {
  const promos = mergePromos([]);
  const flat = promoByCode(promos, "flat100");
  const welcome = promoByCode(promos, "WELCOME10");
  assert.ok(flat);
  assert.ok(welcome);
  assert.equal(promoDiscountFor(flat, 499), 100);
  assert.equal(promoDiscountFor(flat, 1), 0);
  assert.equal(promoDiscountFor(welcome, 499), 50);
  const flatQuote = checkoutAmounts("monthly", flat, TODAY_ISO, BUILTIN_PLANS);
  assert.equal(flatQuote.disc, 100);
  assert.equal(flatQuote.due, 399);
  assert.equal(flatQuote.meta.amtNum, 499);
  const welcomeQuote = checkoutAmounts("monthly", welcome, TODAY_ISO, BUILTIN_PLANS);
  assert.equal(welcomeQuote.disc, 50);
  assert.equal(welcomeQuote.due, 449);
  const updated = BUILTIN_PLANS.map((plan) => plan.key === "pro" ? { ...plan, price: 777 } : plan);
  const databasePrice = checkoutAmounts("monthly", welcome, TODAY_ISO, updated);
  assert.equal(databasePrice.meta.amtNum, 777);
  assert.equal(databasePrice.disc, 78);
  assert.equal(databasePrice.due, 699);
  assert.equal(CYCLE_META.annual.amtNum, 4990);
  assert.equal(CYCLE_META.annual.then, "₹4,990 / year");
  assert.equal(quotePromo("  ", "monthly", promos, TODAY_ISO, BUILTIN_PLANS).reason, "Enter a promo code first.");
  assert.deepEqual(capturePayment(), { error: "payments_unavailable" });
});

test("promo expiry day stays live and eligibility copy uses the mockup punctuation", () => {
  const welcome = BUILTIN_PROMOS[0];
  assert.ok(welcome);
  assert.equal(promoStatus({ ...welcome, expiresAt: TODAY_ISO }, TODAY_ISO).label, "Live");
  assert.equal(promoStatus({ ...welcome, expiresAt: "2026-11-15" }, TODAY_ISO).label, "Expired");
  const missing = promoEligibility(null, "pro", TODAY_ISO, BUILTIN_PLANS);
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.reason, "That code isn’t valid — check it and try again.");
    assert.ok(missing.reason.includes("\u2019"));
    assert.ok(missing.reason.includes("\u2014"));
  }
});

test("date of birth rejects impossible, current, underage, and over-120 dates", () => {
  assert.equal(validateDateOfBirth("2000-02-31", TODAY).ok, false);
  assert.equal(validateDateOfBirth(TODAY_ISO, TODAY).ok, false);
  assert.equal(validateDateOfBirth("2008-11-17", TODAY).ok, false);
  assert.equal(validateDateOfBirth("1905-11-16", TODAY).ok, false);
  const adult = validateDateOfBirth("2008-11-16", TODAY);
  const oldest = validateDateOfBirth("1906-11-16", TODAY);
  assert.equal(adult.ok, true);
  assert.equal(oldest.ok, true);
  assert.equal(DOB_ERROR.includes("18 or older"), true);
});

test("an empty admin list makes nobody an admin", () => {
  assert.deepEqual(adminEmails(""), []);
  assert.deepEqual(adminEmails(" , "), []);
  assert.equal(isAdminEmail("admin@example.com", []), false);
  assert.equal(isAdminEmail(null, adminEmails("admin@example.com")), false);
  assert.equal(isAdminEmail(undefined, adminEmails("admin@example.com")), false);
  assert.equal(isAdminEmail("", adminEmails("admin@example.com")), false);
  assert.equal(isAdminEmail(" Admin@Example.com ", adminEmails("admin@example.com, other@example.com")), true);
});

test("pdf and rtf share the document and leave the risk warning out", () => {
  const model = sla();
  const advice = risksFor(model).at(-1)?.text ?? "";
  assert.match(advice, /not legal advice/);
  const pdf = new TextDecoder().decode(buildPdf(model));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.match(pdf, /Times-Bold/);
  assert.match(pdf, /BaseFont \/Times-Roman/);
  assert.match(pdf, /1 0\.302 0\.051 rg/);
  const pages = layoutPdf(model);
  const instructions = pages.flat();
  const centeredTitle = instructions.find((instruction) => instruction.kind === "text" && instruction.text === model.title.toUpperCase());
  assert.ok(centeredTitle?.kind === "text");
  assert.ok(Math.abs(centeredTitle.x + centeredTitle.width / 2 - 595.28 / 2) < 0.01);
  assert.equal(instructions.filter((instruction) => instruction.kind === "line").length, 2);
  assert.match(pdf, /xref/);
  assert.match(pdf, /Priya Mehta/);
  assert.equal(pdf.includes("not legal advice"), false);
  assert.equal([...buildPdf(model)].every((byte) => byte <= 0x7e), true);
  const rtf = new TextDecoder().decode(buildRtf(model));
  assert.ok(rtf.startsWith("{\\rtf1"));
  assert.match(rtf, /Priya Mehta/);
  assert.match(rtf, /\\u8377\?/);
  assert.equal(rtf.includes("not legal advice"), false);
  const section = sections(model)[1]?.p ?? "";
  assert.match(section, /\u201cParty A\u201d/);
});

test("a reviewed document skips the generated preamble and does not mutate the original", () => {
  const model = sla();
  const reviewed = reviewedModel(model, [{ h: "1. Edited", p: "Only this wording" }], "Edited title");
  assert.equal(model.reviewedParsed, undefined);
  assert.equal(reviewed.title, "Edited title");
  const pdf = new TextDecoder().decode(buildPdf(reviewed));
  assert.equal(pdf.includes("This Agreement is entered into"), false);
  assert.match(pdf, /Only this wording/);
});

test("PDF retains Western accents and refuses unsupported text while RTF preserves it", () => {
  const accented = { ...sla(), pa: "Jose\u0301 García" };
  const pdf = new TextDecoder().decode(buildPdf(accented));
  assert.ok(pdf.includes("Jos\\351 Garc\\355a"));
  assert.ok(pdf.includes("/Encoding /WinAnsiEncoding"));

  const unicode = { ...sla(), pa: "कि 🌹" };
  assert.throws(() => buildPdf(unicode), UnsupportedPdfTextError);
  const rtf = new TextDecoder().decode(buildRtf(unicode));
  assert.ok(rtf.includes("\\u2325?\\u2367? \\u-10180?\\u-8391?"));
});

test("PDF wraps long words by their printed width and preserves them across pages", () => {
  const text = "W".repeat(4000);
  const model = { ...sla(), pa: "José García", notes: text };
  const pdf = new TextDecoder().decode(buildPdf(model));
  const words = Array.from(pdf.matchAll(/\((W+)\) Tj/g), ([, word]) => word);
  assert.equal(words.join(""), text);
  const pages = layoutPdf(model);
  assert.ok(pages.length > 1);
  assert.match(pdf, new RegExp(`/Count ${pages.length} `));
  assert.ok(pages.flat().some((instruction) => instruction.kind === "text" && instruction.text.includes("José García")));
  for (const instruction of pages.flat()) {
    if (instruction.kind !== "text") continue;
    assert.ok(instruction.width <= 595.28 - 112);
    const pdfY = (841.89 - instruction.y).toFixed(2);
    assert.ok(pdf.includes(`${instruction.size} Tf ${instruction.x.toFixed(2)} ${pdfY} Td (${instruction.pdf}) Tj ET`));
  }
});

test("large bounded PDFs retain section text and valid cross-reference offsets", () => {
  const paragraph = "Payment obligations apply to each accepted milestone and remain subject to the agreed terms. ".repeat(42).slice(0, 4000);
  const model = sla({
    savedSections: Array.from({ length: 48 }, (_, index) => ({ h: `Section ${index + 1}`, p: paragraph })),
  });
  const bytes = buildPdf(model);
  const pdf = new TextDecoder().decode(bytes);
  assert.ok(bytes.byteLength > 150_000);
  assert.match(pdf, /Section 1/);
  assert.match(pdf, /Section 48/);
  assert.match(pdf, /Payment obligations apply to each accepted milestone/);

  const xrefStart = pdf.lastIndexOf("xref\n0 ");
  assert.ok(xrefStart > 0);
  const xrefLines = pdf.slice(xrefStart).split("\n");
  const objectCount = Number(xrefLines[1]?.split(" ")[1]);
  assert.ok(objectCount > 1);
  for (let number = 1; number < objectCount; number += 1) {
    const offset = Number(xrefLines[number + 2]?.slice(0, 10));
    assert.ok(Number.isSafeInteger(offset));
    assert.ok(pdf.slice(offset).startsWith(`${number} 0 obj\n`));
  }
});

test("worker PDF output matches the synchronous legal document renderer", async () => {
  const model = sla({
    savedSections: Array.from({ length: 48 }, (_, index) => ({
      h: `Section ${index + 1}`,
      p: "Payment obligations apply to each accepted milestone and remain subject to the agreed terms. ".repeat(42).slice(0, 4000),
    })),
  });
  const pool = new PdfWorkerPool({ concurrency: 1, queueLimit: 0 });
  const [workerBytes] = await Promise.all([pool.render(model)]);
  assert.deepEqual(workerBytes, buildPdf(model));
  assert.equal(pool.snapshot().completed, 1);
  assert.equal(pool.snapshot().workerRestarts, 0);
  await assert.rejects(pool.render({ ...sla(), pa: "कि 🌹" }), UnsupportedPdfTextError);
});

test("worker PDF pool bounds queued work and cancels queued or active requests", async () => {
  const model = sla({
    savedSections: Array.from({ length: 48 }, (_, index) => ({
      h: `Section ${index + 1}`,
      p: "Payment obligations apply to each accepted milestone and remain subject to the agreed terms. ".repeat(42).slice(0, 4000),
    })),
  });
  const pool = new PdfWorkerPool({ concurrency: 1, queueLimit: 0 });
  const active = pool.render(model);
  await assert.rejects(pool.render(model), PdfCapacityError);
  await active;

  const boundedPool = new PdfWorkerPool({ concurrency: 1, queueLimit: 1 });
  const first = boundedPool.render(model);
  const second = boundedPool.render(model);
  await assert.rejects(boundedPool.render(model), PdfCapacityError);
  await Promise.all([first, second]);
  assert.equal(boundedPool.snapshot().completed, 2);
  assert.equal(boundedPool.snapshot().rejected, 1);
  assert.equal(boundedPool.snapshot().peakQueued, 1);

  const abortPool = new PdfWorkerPool({ concurrency: 1, queueLimit: 2 });
  const activeController = new AbortController();
  const cancelledActive = abortPool.render(model, activeController.signal);
  activeController.abort();
  await assert.rejects(cancelledActive, PdfRenderAbortedError);
  const queuedController = new AbortController();
  const current = abortPool.render(model);
  const cancelledQueued = abortPool.render(model, queuedController.signal);
  queuedController.abort();
  await assert.rejects(cancelledQueued, PdfRenderAbortedError);
  await current;
  assert.equal(abortPool.snapshot().active, 0);
  assert.equal(abortPool.snapshot().queued, 0);
  assert.equal(abortPool.snapshot().workerRestarts, 1);
});

test("cancelled PDF worker slots stay unavailable until termination completes", async () => {
  const originalTerminate = Worker.prototype.terminate;
  let releaseTermination!: () => void;
  const terminationGate = new Promise<void>((resolve) => { releaseTermination = resolve; });
  let terminationStarted = false;
  let queued: Promise<Uint8Array> | undefined;

  Worker.prototype.terminate = function (this: Worker) {
    if (!terminationStarted) {
      terminationStarted = true;
      return terminationGate.then(() => originalTerminate.call(this));
    }
    return originalTerminate.call(this);
  };

  try {
    const pool = new PdfWorkerPool({ concurrency: 1, queueLimit: 1 });
    const controller = new AbortController();
    const cancelled = pool.render(sla(), controller.signal);
    controller.abort();
    await assert.rejects(cancelled, PdfRenderAbortedError);

    queued = pool.render(sla());
    assert.equal(terminationStarted, true);
    assert.equal(pool.snapshot().active, 0);
    assert.equal(pool.snapshot().queued, 1);
    await assert.rejects(pool.render(sla()), PdfCapacityError);

    releaseTermination();
    const bytes = await queued;
    assert.ok(bytes.byteLength > 0);
    assert.equal(pool.snapshot().workerRestarts, 1);
  } finally {
    releaseTermination();
    Worker.prototype.terminate = originalTerminate;
    if (queued) await Promise.allSettled([queued]);
  }
});

test("overview of no users has zero activity and no most-used template", () => {
  const report = overviewReport([], TODAY, BUILTIN_PLANS);
  assert.equal(report.total, 0);
  assert.equal(report.mrr, 0);
  assert.equal(report.conversion, 0);
  assert.equal(report.churn, 0);
  assert.equal(report.growth.t0, TODAY.getTime());
  assert.equal(report.growth.t1, TODAY.getTime() + 30 * 24 * 60 * 60 * 1000);
  assert.equal(report.topTemplate, null);
  assert.equal(report.series.length, 6);
});

test("overview uses persisted membership timestamps and contract counts", () => {
  const now = new Date(2026, 10, 16, 15);
  const user = profile({ plan: "pro", contracts: 4, memberSince: new Date(2026, 8, 21, 12).toISOString() });
  const report = overviewReport([user], now, BUILTIN_PLANS, { name: "NDA", uses: 3 });
  assert.equal(report.growth.last90, 1);
  assert.deepEqual(report.growth.halves, [{ key: "2026 H2", count: 1 }]);
  assert.equal(report.thisRev, 499);
  assert.equal(report.due30Count, 1);
  assert.deepEqual(report.topTemplate, { name: "NDA", uses: 3, share: 75 });
});

test("streamed admin overview matches the existing report beyond two thousand profiles", () => {
  const now = new Date(2026, 10, 16, 15);
  const users = Array.from({ length: 2_505 }, (_, index) => {
    const ageDays = [0, 15, 45, 100, 400, 800][index % 6] ?? 0;
    const plan = ["free", "pro", "yearly"][index % 3] ?? "free";
    const subState = index % 19 === 0 ? "cancelled" : index % 23 === 0 ? "ended" : index % 29 === 0 ? "sandbox" : "active";
    return profile({
      id: `user-${String(index).padStart(4, "0")}`,
      plan,
      contracts: index % 8,
      memberSince: new Date(now.getTime() - ageDays * 86_400_000).toISOString(),
      acct: index % 17 === 0 ? "blocked" : index % 13 === 0 ? "suspended" : "active",
      subState,
      subEnd: subState === "ended" ? new Date(now.getTime() - 2 * 86_400_000).toISOString() : undefined,
      prevPlan: subState === "ended" ? "pro" : "",
    });
  });
  const accumulator = createOverviewAccumulator(now, BUILTIN_PLANS);
  for (const user of users) addOverviewUser(accumulator, user);
  const streamed = finishOverviewAccumulator(accumulator, { name: "SLA", uses: users.length });
  const expected = overviewReport(users, now, BUILTIN_PLANS, { name: "SLA", uses: users.length });

  assert.deepEqual(streamed.report, expected);
  assert.deepEqual(streamed.cohorts["90"], {
    total: expected90(users, now).total,
    paidUsers: expected90(users, now).paidUsers,
    totalContracts: expected90(users, now).totalContracts,
    mrr: expected90(users, now).mrr,
    conversion: expected90(users, now).conversion,
  });
  assert.equal(streamed.leaders.topUsers.length, 6);
  assert.equal(streamed.leaders.latestUsers.length, 6);
  assert.equal(streamed.growthTimeline.reduce((sum, item) => sum + item.count, 0), users.length);
  assert.equal("users" in streamed, false);
});

function expected90(users: UserProfile[], now: Date) {
  const end = now.getTime();
  const inRange = users.filter((user) => {
    const stamp = new Date(user.memberSince).getTime();
    return Number.isFinite(stamp) && stamp <= end && end - stamp <= 90 * 86_400_000;
  });
  const report = overviewReport(inRange, now, BUILTIN_PLANS);
  return { total: report.total, paidUsers: report.paidUsers, totalContracts: report.totalContracts, mrr: report.mrr, conversion: report.conversion };
}

test("yearly plans charge only in the anniversary month and free generation stops at one", () => {
  const yearly = subInfo(profile({ plan: "yearly", contracts: 3 }), BUILTIN_PLANS, TODAY);
  assert.ok(yearly);
  assert.equal(subChargeInMonth(yearly, 2026, 2), 4990);
  assert.equal(subChargeInMonth(yearly, 2026, 3), 0);
  assert.equal(subChargeInMonth(yearly, 2024, 1), 0);
  const cancelled = subInfo(profile({ plan: "pro", subState: "cancelled", memberSince: "2026-06-01" }), BUILTIN_PLANS, TODAY);
  assert.ok(cancelled);
  assert.equal(cancelled.state, "active" === cancelled.state ? "cancelled" : cancelled.state);
  assert.equal(cancelled.state, "cancelled");
  assert.equal(subChargeInMonth(cancelled, 2026, 10), 499);
  assert.equal(canGenerate(planByKey(BUILTIN_PLANS, "yearly"), 100), true);
  assert.equal(canGenerate(planByKey(BUILTIN_PLANS, "free"), 0), true);
  assert.equal(canGenerate(planByKey(BUILTIN_PLANS, "free"), 1), false);
  assert.equal(canGenerate(planByKey(BUILTIN_PLANS, "pro"), 0), true);
  assert.match(usageNote(planByKey(BUILTIN_PLANS, "pro"), 4), /You’re/);
  assert.match(usageRing(planByKey(BUILTIN_PLANS, "pro"), 4), /Pro plan · Unlimited contracts/);
});

test("a usage plan generates only while its stated contract credit remains", () => {
  const usage = {
    key: "usage",
    name: "Usage",
    price: 199,
    period: "month",
    limit: "5 contracts",
    desc: "Metered drafts",
    builtin: false,
    tag: "",
    tagColor: "blue",
    features: ["5 contracts"],
  };
  const unpaid = { ...usage, price: 0, limit: "10 contracts" };
  const open = { ...usage, limit: "Unlimited contracts" };
  assert.equal(canGenerate(usage, 0), true);
  assert.equal(canGenerate(usage, 4), true);
  assert.equal(canGenerate(usage, 5), false);
  assert.equal(contractsLeft(usage, 4), 1);
  assert.equal(canGenerate(unpaid, 9), true);
  assert.equal(canGenerate(unpaid, 10), false);
  assert.equal(canGenerate(open, 1000), true);
  assert.match(usageNote(usage, 1), /Usage includes 5 contracts\. 4 of 5 still left\./);
  assert.equal(usageRing(usage, 1), "Usage · 4 of 5 contracts left");
  assert.match(usageNote(usage, 5), /Usage has no contracts left/);
  assert.equal(generationAccess({ acct: "active", plan: usage, used: 4 }), "ok");
  assert.equal(generationAccess({ acct: "active", plan: usage, used: 5 }), "quota");
  assert.equal(generationAccess({ acct: "active", plan: unpaid, used: 9 }), "ok");
  assert.equal(generationAccess({ acct: "active", plan: unpaid, used: 10 }), "quota");
  assert.equal(generationAccess({ acct: "active", plan: planByKey(BUILTIN_PLANS, "free"), used: 0 }), "ok");
  assert.equal(generationAccess({ acct: "active", plan: planByKey(BUILTIN_PLANS, "free"), used: 1 }), "quota");
  assert.equal(generationAccess({ acct: "active", plan: planByKey(BUILTIN_PLANS, "pro"), used: 40 }), "ok");
  assert.equal(generationAccess({ acct: "active", plan: planByKey(BUILTIN_PLANS, "yearly"), used: 40 }), "ok");
  assert.equal(generationAccess({ acct: "suspended", plan: usage, used: 0 }), "account_inactive");
  assert.equal(generationAccess({ acct: "active", plan: null, used: 0 }), "ok");
  assert.equal(generationAccess({ acct: "active", plan: null, used: 1 }), "quota");
});

test("plan quota fallbacks preserve built-in unlimited and custom paid allowances", () => {
  const free = planByKey(BUILTIN_PLANS, "free");
  const pro = planByKey(BUILTIN_PLANS, "pro");
  const yearly = planByKey(BUILTIN_PLANS, "yearly");
  assert.ok(free && pro && yearly);

  const custom = { ...free, key: "custom", name: "Custom", builtin: false, price: 0, limit: "not configured" };
  assert.equal(planAllowance(null), 1);
  assert.equal(planAllowance(custom), 1);
  assert.equal(planAllowance({ ...free, limit: "not configured" }), 1);
  assert.equal(planAllowance({ ...custom, price: 1 }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...custom, limit: "No Limit" }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...custom, limit: "UNLIMITED generations" }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...custom, limit: "3,000 contracts" }), 3000);
  assert.equal(planAllowance({ ...custom, limit: " 3,000 contracts " }), 3000);
  assert.equal(planAllowance({ ...custom, limit: "0 contracts" }), 0);
  assert.equal(planAllowance({ ...custom, limit: "9007199254740992 contracts" }), 1);
  assert.equal(planAllowance({ ...pro, limit: "not configured" }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...yearly, limit: "not configured" }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...pro, price: 0, limit: "not configured" }), Number.POSITIVE_INFINITY);
  assert.equal(planAllowance({ ...yearly, price: 0, limit: "not configured" }), Number.POSITIVE_INFINITY);
  assert.equal(contractsLeft(free, -1), 1);
  assert.equal(contractsLeft(free, Number.NaN), 0);
  assert.equal(isPaidPlan(null), false);
  assert.equal(isPaidPlan({ ...free, price: 999 }), false);
  assert.equal(isPaidPlan({ ...pro, price: 0 }), true);
  assert.equal(isPaidPlan({ ...yearly, price: 0 }), true);
  assert.equal(isPaidPlan({ ...custom, price: 1 }), true);
  assert.equal(isPaidPlan(custom), false);
});

test("plan pricing and labels render each built-in and custom fallback", () => {
  const free = planByKey(BUILTIN_PLANS, "free");
  const pro = planByKey(BUILTIN_PLANS, "pro");
  const yearly = planByKey(BUILTIN_PLANS, "yearly");
  assert.ok(free && pro && yearly);
  assert.equal(planPriceText(null), "—");
  assert.equal(planPriceText(free), "₹0");
  assert.equal(planPriceText(pro), "₹499 / month");
  assert.equal(planPriceText(yearly), "₹4,990 / year");
  assert.equal(planPriceText({ ...pro, price: 0 }), "₹0");
  assert.equal(planPriceText({ ...pro, period: "forever" }), "₹499");
  const custom = { ...pro, key: "custom", name: "Custom", builtin: false, price: 0, limit: "1 contract" };
  assert.deepEqual(BUILTIN_PLANS.map(({ key, price, period, limit, builtin }) => [key, price, period, limit, builtin]), [
    ["free", 0, "forever", "1 contract in total", true],
    ["pro", 499, "month", "Unlimited contracts", true],
    ["yearly", 4990, "year", "Unlimited contracts", true],
  ]);
  assert.equal(planBadgeClass("free"), "free");
  assert.equal(planBadgeClass("yearly"), "yearly");
  assert.equal(planBadgeClass("pro"), "pro");
  assert.equal(planBadgeClass("custom"), "custom");
  assert.equal(tagHex("rose"), "#d6336c");
  assert.equal(tagHex("not-a-color"), "#ff4d0d");
  assert.equal(usageNote(free, 0), "Your Free plan includes 1 contract in total. 1 of 1 is still left.");
  assert.equal(usageNote(free, 1), "Your Free plan contract is used up. Upgrade to Pro for unlimited contracts.");
  assert.equal(usageNote(null, 0), "Your Free plan includes 1 contract in total. 1 of 1 is still left.");
  assert.equal(usageNote(custom, 0), "Custom includes 1 contract. 1 of 1 still left.");
  assert.equal(usageNote({ ...custom, limit: "Unlimited contracts" }, 0), "You’re on Custom — unlimited contracts.");
  assert.equal(usageNote(yearly, 0), "You’re on Pro — unlimited contracts, with your legal advisor included.");
  assert.equal(usageRing(free, 0), "Free plan · 1 of 1 contract left");
  assert.equal(usageRing(null, 1), "Free plan · 0 of 1 contract left");
  assert.equal(usageRing(yearly, 0), "Pro plan · Unlimited contracts");
  assert.equal(usageRing(custom, 0), "Custom · 1 of 1 contract left");
  assert.equal(usageRing({ ...custom, limit: "Unlimited contracts" }, 0), "Custom · Unlimited contracts");
});

test("contract object authorization binds safe owner and record ids and storage fails closed", () => {
  assert.equal(safeId("owner-1"), true);
  assert.equal(safeId("owner/other"), false);
  assert.equal(safeId("../contract"), false);
  assert.equal(contractObjectKey("owner-1", "contract-1"), "contracts/owner-1/contract-1.pdf");
  assert.equal(contractObjectKey("owner/other", "contract-1"), null);
  assert.equal(contractObjectKey("owner-1", "../contract"), null);
  assert.equal(storageChoice(false, false), "memory");
  assert.equal(storageChoice(true, false), "storage_unavailable");
  assert.equal(storageChoice(true, true), "put");
});

test("OAuth callback accepts only safe same-origin paths and activity status uses the seven-day boundary", () => {
  const origin = "https://app.example";
  assert.equal(safeNextUrl(null, origin).href, "https://app.example/");
  assert.equal(safeNextUrl("/done?from=oauth", origin).href, "https://app.example/done?from=oauth");
  for (const unsafe of ["//attacker.example", "///attacker.example", "/\\attacker.example", "https://attacker.example", "/path\nheader"]) {
    assert.equal(safeNextUrl(unsafe, origin).href, "https://app.example/");
  }

  const now = new Date("2026-11-16T12:00:00.000Z");
  assert.equal(activityStatus("2026-11-09T12:00:00.000Z", now), "Active");
  assert.equal(activityStatus("2026-11-09T11:59:59.999Z", now), "Idle");
  assert.equal(activityStatus("not-a-date", now), "Idle");
});

test("contract review boundaries require owner and paid access, staff decision rights, and hide drafts from owners", () => {
  assert.equal(canRequestReview(false, true), "forbidden");
  assert.equal(canRequestReview(true, false), "advisor_locked");
  assert.equal(canRequestReview(true, true), "ok");
  assert.equal(canDecideReview(false), "forbidden");
  assert.equal(canDecideReview(true), "ok");

  const state = {
    ...blankReview(),
    status: "reviewed" as const,
    requestedAt: "2026-01-01T00:00:00.000Z",
    reviewedAt: "2026-01-02T00:00:00.000Z",
    draft: [{ h: "Draft", p: "Private draft" }],
    reviewed: [{ h: "Published", p: "Approved wording" }],
    draftDocument: "private draft JSON",
    publishedDocument: "published JSON",
    publishedNote: "Approved",
  };
  const visible = ownerReview(state);
  assert.deepEqual(visible.draft, []);
  assert.equal("draftDocument" in visible, false);
  assert.equal("publishedDocument" in visible, false);
  assert.equal(visible.note, "Approved");
});

test("review state transitions clone saved wording and publish only nonempty drafts", () => {
  const fallback = [{ h: "1. Scope", p: "Original wording" }];
  const initial = blankReview();
  assert.equal(reviewBadge("none"), "");
  assert.equal(reviewBadge("pending"), "Awaiting review");
  assert.equal(reviewBadge("reviewed"), "Reviewed");
  assert.equal(ensureDraft(initial, fallback).draft[0]?.p, "Original wording");

  const requested = requestReview(initial, "2026-11-16T12:00:00.000Z", fallback);
  assert.ok(requested);
  assert.equal(requested.status, "pending");
  assert.equal(requested.requestedAt, "2026-11-16T12:00:00.000Z");
  assert.deepEqual(requestReview(requested, "2026-11-16T12:01:00.000Z", fallback), null);

  const empty = saveAdvisorDraft(requested, [{ h: "", p: "  " }], "ignored");
  assert.equal(empty.ok, false);
  const saved = saveAdvisorDraft(requested, [{ h: "1. Scope", p: "Approved wording" }], "  Review note  ");
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.state.note, "Review note");
  assert.equal(requested.draft[0]?.p, "Original wording");

  const published = markReviewed({ ...saved.state, draftDocument: "draft-json" }, "2026-11-17T12:00:00.000Z");
  assert.ok(published);
  assert.equal(published.status, "reviewed");
  assert.equal(published.publishedDocument, "draft-json");
  assert.deepEqual(published.reviewed, [{ h: "1. Scope", p: "Approved wording" }]);
  assert.equal(markReviewed(blankReview(), "2026-11-17T12:00:00.000Z"), null);

  const reopened = reopenReview(published);
  assert.equal(reopened.status, "pending");
  assert.equal(reopened.reviewedAt, null);
  assert.equal(reopened.draftDocument, "draft-json");
  assert.deepEqual(reopened.draft, published.reviewed);
  assert.equal(ownerReview(reopened).draft.length, 0);
  assert.equal(ownerReview({ ...published, publishedNote: undefined }).note, "Review note");
  assert.equal(ownerReview({ ...saved.state, note: "advisor-only note" }).note, "");
});

test("reviewed model keeps empty previews safe and clones optional owner fields", () => {
  const model = sla({ custom: { invoiceReference: "INV-1" }, opts: { conf: true, term: false, disp: true } });
  const reviewed = reviewedModel(model, [], "   ");
  assert.equal(reviewed.title, model.title);
  assert.deepEqual(reviewed.reviewedParsed, [{ h: "", p: "" }]);
  assert.deepEqual(reviewed.custom, { invoiceReference: "INV-1" });
  assert.notEqual(reviewed.custom, model.custom);
  assert.deepEqual(reviewed.opts, { conf: true, term: false, disp: true });
  assert.notEqual(reviewed.opts, model.opts);
});

test("stored subscription fields win over an isYou flag", () => {
  const ended = subInfo(
    { ...profile({ plan: "free", subState: "ended", prevPlan: "pro", subEnd: "2026-01-01" }), isYou: true },
    BUILTIN_PLANS,
    TODAY,
  );
  assert.equal(ended?.state, "ended");
  assert.equal(ended?.plan.key, "pro");
});

test("builtin plans stay in the catalogue when stored rows try to replace them", () => {
  const merged = mergePlans([
    { ...BUILTIN_PLANS[0], name: "Renamed", builtin: false },
    { ...BUILTIN_PLANS[1], key: "team", name: "Team", builtin: true, price: 10 },
  ]);
  assert.deepEqual(
    merged.map((plan) => plan.key),
    ["free", "pro", "yearly", "team"],
  );
  assert.equal(planByKey(merged, "free")?.builtin, true);
  assert.equal(planByKey(merged, "free")?.name, "Renamed");
  assert.equal(planByKey(merged, "team")?.builtin, false);
});

test("merged plan feature lists are isolated from built-in, overlay, and custom inputs", () => {
  const baseFeatures = ["base"];
  const overlayFeatures = ["overlay"];
  const extraFeatures = ["extra"];
  const basePlan = { ...BUILTIN_PLANS[0]!, features: baseFeatures };
  const overlay = { ...basePlan, name: "Overlay", features: overlayFeatures };
  const extra = { ...basePlan, key: "team", name: "Team", features: extraFeatures };
  const merged = mergePlans([overlay, extra], [basePlan]);

  const mergedBase = merged[0];
  const mergedExtra = merged[1];
  assert.ok(mergedBase && mergedExtra);
  assert.notStrictEqual(mergedBase.features, overlayFeatures);
  assert.notStrictEqual(mergedExtra.features, extraFeatures);

  (mergedBase.features as string[]).push("merged only");
  (mergedExtra.features as string[]).push("merged only");
  assert.deepEqual(baseFeatures, ["base"]);
  assert.deepEqual(overlayFeatures, ["overlay"]);
  assert.deepEqual(extraFeatures, ["extra"]);

  const baseOnly = mergePlans([], [basePlan])[0];
  assert.ok(baseOnly);
  assert.notStrictEqual(baseOnly.features, baseFeatures);
  (baseOnly.features as string[]).push("merged only");
  assert.deepEqual(baseFeatures, ["base"]);
});

test("template text splits paragraphs and falls back to list lines", () => {
  assert.deepEqual(parseTemplateText("Intro paragraph.\n\nSecond clause stays."), ["Intro paragraph.", "Second clause stays."]);
  assert.deepEqual(parseTemplateText("1. First promise\n2. Second promise"), ["First promise", "Second promise"]);
  const parsed = templateFromText("Uploaded", "- Keep this\n- And this");
  assert.equal(parsed?.intro, "Keep this");
  assert.deepEqual(parsed?.clauses, ["And this"]);
  assert.equal(templateFromText("Short", "only one"), null);
});

test("promo drafts reject bad codes, percent caps, and use floors", () => {
  const existing = BUILTIN_PROMOS.map((promo) => promo.code);
  const duplicate = validatePromoDraft({
    code: "welcome10",
    type: "percent",
    value: "10",
    scope: "all",
    existingCodes: existing,
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.errors.code, "That code already exists — pick a different one.");
  const tooHigh = validatePromoDraft({
    code: "SAVE25",
    type: "percent",
    value: "91",
    scope: "all",
    existingCodes: existing,
  });
  assert.equal(tooHigh.ok, false);
  if (!tooHigh.ok) assert.equal(tooHigh.errors.value, "Enter a value above 0 — up to 90 for percent codes.");
  const created = validatePromoDraft({
    code: "save 25",
    type: "percent",
    value: "25",
    scope: "include",
    scopePlans: ["pro"],
    maxUses: "",
    existingCodes: existing,
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.equal(created.promo.code, "SAVE25");
    assert.equal(created.promo.maxUses, 0);
    assert.deepEqual(created.promo.scopePlans, ["pro"]);
  }
});

test("country search matches a name or a calling code", () => {
  assert.equal(COUNTRIES.length, 48);
  assert.equal(COUNTRIES[0]?.name, "India");
  assert.equal(COUNTRIES[47]?.code, "+7");
  assert.equal(searchCountries("india")[0]?.code, "+91");
  assert.equal(searchCountries("971").some((country) => country.code === "+971"), true);
  assert.equal(searchCountries("").length, 48);
  assert.match(phoneError(COUNTRIES[0], "123") ?? "", /10-digit/);
  assert.equal(displayName("", "", false), "Logged out");
  assert.equal(displayName("", "", true), "Guest User");
  assert.equal(initialsOf("Asha Nair"), "AN");
  assert.equal(initialsOf(""), "GU");
  assert.equal(formatUses(5120), "5.1k");
  assert.equal(formatUses(1000), "1k");
});

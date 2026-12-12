import { expect, test, type Dialog, type Page, type TestInfo } from "@playwright/test";
import { BUILTIN_PLANS } from "../../src/lib/contracts/plans";
import { BUILTIN_PROMOS } from "../../src/lib/contracts/promos";
import { documentFromInput } from "../../src/lib/contracts/assemble";
import { sections } from "../../src/lib/contracts/document";
import type { GenerateInput } from "../../src/lib/contracts/input";
import { addOverviewUser, createOverviewAccumulator, finishOverviewAccumulator } from "../../src/lib/contracts/overview-stream";
import type { OverviewUser } from "../../src/lib/contracts/overview";
import { contractListItem, type ContractListItem, type PublicContract, type PublicTemplate } from "../../src/lib/contracts/records";
import { agreement, viewer } from "./sample";

const date = "2026-11-21T12:00:00Z";
const uploadedTemplate: PublicTemplate = {
  id: "uploaded-service-schedule",
  createdAt: date,
  name: "Uploaded service schedule",
  intro: "The provider will deliver the services described below.",
  clauses: ["The customer will pay the agreed fees.", "Either party may end this agreement by written notice."],
  settings: { cat: "Business", pa: "Service Provider", pb: "Customer", amt: "Monthly fee", extra: "Services" },
};
const reviewed = {
  ...agreement, id: "00000000-0000-4000-8000-000000000003", title: "Reviewed agreement",
  reviewed: [{ h: "Confidentiality", p: "The revised wording was published." }],
  review: { ...agreement.review, status: "reviewed" as const, reviewedAt: date, publishedAt: date, note: "Revised clause one." },
};
function adminUser(id: string, first: string, last: string, email: string, phone: string, memberSince: string,
  plan: string, contracts: number, status = "Active", acct: OverviewUser["acct"] = "active",
  extra: Pick<OverviewUser, "subState" | "prevPlan" | "subEnd"> = {}): OverviewUser {
  return { id, first, last, email, phone, memberSince, plan, contracts, status, acct, lastActive: memberSince, ...extra };
}

const targetUser = adminUser("00000000-0000-4000-8000-000000000004", "Target", "Account", "target@example.invalid", "+91 98225 90134", "2026-08-21", "free", 1);
const adminUsers: OverviewUser[] = [
  { ...adminUser(viewer.id, "Guest", "User", "", "", "2026-11-21", "free", 0), isYou: true },
  adminUser("00000000-0000-4000-8000-000000000010", "Aarav", "Sharma", "aarav.sharma@example.com", "+91 98765 21011", "2024-03-14", "pro", 18),
  adminUser("00000000-0000-4000-8000-000000000011", "Priya", "Patel", "priya.patel@example.com", "+91 98220 44102", "2024-06-02", "yearly", 34),
  adminUser("00000000-0000-4000-8000-000000000012", "Rohan", "Mehta", "rohan.mehta@example.com", "+91 98110 90344", "2025-01-19", "free", 1, "Active", "active", { subState: "ended", prevPlan: "pro", subEnd: "2026-09-19" }),
  adminUser("00000000-0000-4000-8000-000000000013", "Sneha", "Iyer", "sneha.iyer@example.com", "+91 97420 11876", "2025-02-08", "pro", 12),
  adminUser("00000000-0000-4000-8000-000000000014", "Arjun", "Nair", "arjun.nair@example.com", "+91 98470 55219", "2025-04-23", "free", 1, "Idle", "suspended"),
  adminUser("00000000-0000-4000-8000-000000000015", "Kavya", "Reddy", "kavya.reddy@example.com", "+91 97030 88412", "2025-07-11", "yearly", 27),
  adminUser("00000000-0000-4000-8000-000000000016", "Vikram", "Singh", "vikram.singh@example.com", "+91 98118 73045", "2025-09-05", "pro", 9, "Active", "active", { subState: "cancelled" }),
  adminUser("00000000-0000-4000-8000-000000000017", "Ananya", "Gupta", "ananya.gupta@example.com", "+91 96501 22987", "2026-01-16", "free", 0, "Idle"),
  adminUser("00000000-0000-4000-8000-000000000018", "Kabir", "Malhotra", "kabir.m@example.com", "+91 98187 64023", "2026-05-30", "pro", 7),
  targetUser,
];

test.beforeEach(async ({ page, baseURL }) => {
  let users = adminUsers;
  const overview = () => {
    const accumulator = createOverviewAccumulator(new Date(date), BUILTIN_PLANS);
    for (const user of users) addOverviewUser(accumulator, user);
    return finishOverviewAccumulator(accumulator);
  };
  const contractRecords = new Map([agreement, reviewed].map((item) => [item.id, item]));
  const contractSummaries: ContractListItem[] = [contractListItem(agreement), contractListItem(reviewed)];
  const data: Record<string, unknown> = {
    contracts: { items: contractSummaries, contracts: contractSummaries, truncated: false, pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } },
    "contracts/review": { items: contractSummaries, contracts: contractSummaries, truncated: false, pendingCount: 1, pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } },
    templates: { items: [], templates: [], truncated: false, pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } },
    "admin/overview": overview(),
    "admin/access": { admins: ["reader@example.invalid"], lawyers: ["lawyer@example.invalid"], revision: "00000000-0000-4000-8000-000000000001", currentEmail: "reader@example.invalid" },
    "admin/plans": { plans: BUILTIN_PLANS }, "admin/promos": { promos: BUILTIN_PROMOS },
    "billing/subscriptions": { providers: { monthly: [], yearly: [] }, subscription: null },
    "billing/checkout?history=1": { items: [], receipts: [], next: null, pageInfo: { hasNextPage: false, nextCursor: null, limit: 20 } },
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (!url.pathname.startsWith("/api/v1/")) return route.continue();
    const path = url.pathname.slice("/api/v1/".length);
    const key = path + url.search;
    if ((path === "contracts" || path === "contracts/review") && url.searchParams.has("contractId")) {
      const id = url.searchParams.get("contractId");
      const contract = id ? contractRecords.get(id) : undefined;
      await route.fulfill(contract ? { json: { contract } } : { status: 404, json: { error: "not_found" } });
      return;
    }
    if (key === "contracts" && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as GenerateInput;
      const model = documentFromInput(body);
      const generated: PublicContract = {
        ...agreement,
        id: "00000000-0000-4000-8000-000000000005",
        createdAt: date,
        ...body,
        title: "Persisted uploaded schedule",
        sections: [...sections(model), { h: "Server-confirmed wording", p: "This wording came back from the saved contract record." }],
        review: { ...agreement.review, status: "none" as const, requestedAt: null },
        reviewed: null,
      };
      contractRecords.set(generated.id, generated);
      const current = data.contracts as { contracts: ContractListItem[]; truncated: boolean };
      const summaries = [contractListItem(generated), ...current.contracts];
      data.contracts = { items: summaries, contracts: summaries, truncated: false, pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } };
      await new Promise((resolve) => setTimeout(resolve, 650));
      await route.fulfill({ json: { contract: generated } });
      return;
    }
    if (key === "contracts/file" && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { format: "pdf" | "rtf"; contractId: string };
      expect(body.contractId).toBe("00000000-0000-4000-8000-000000000005");
      await route.fulfill({
        status: 200,
        body: body.format === "pdf" ? "%PDF-1.4 fixture" : "{\\rtf1 fixture}",
        headers: {
          "content-type": body.format === "pdf" ? "application/pdf" : "application/rtf",
          "content-disposition": `attachment; filename="persisted-service-schedule.${body.format === "pdf" ? "pdf" : "rtf"}"`,
        },
      });
      return;
    }
    if (key === "admin/users" && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as { userId: string; plan?: string; acct?: typeof viewer.acct };
      users = users.map((user) => user.id !== body.userId ? user : { ...user, ...(body.plan ? { plan: body.plan } : {}), ...(body.acct ? { acct: body.acct } : {}) });
      data["admin/overview"] = overview();
      await route.fulfill({ json: { ok: true, userId: body.userId, ...(body.plan ? { plan: body.plan } : { acct: body.acct }) } });
      return;
    }
    if (key === "admin/users" && route.request().method() === "DELETE") {
      const body = route.request().postDataJSON() as { userId: string; confirmation: string };
      expect(body.confirmation).toBe("DELETE");
      users = users.filter((user) => user.id !== body.userId);
      data["admin/overview"] = overview();
      await route.fulfill({ json: { completed: true } });
      return;
    }
    if (path === "admin/users" && route.request().method() === "GET") {
      await route.fulfill({ json: { items: users, users, pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } } });
      return;
    }
    if (key === "admin/access" && route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as { admins: string[]; lawyers: string[]; revision: string };
      data[key] = { ...body, revision: "00000000-0000-4000-8000-000000000002", currentEmail: "reader@example.invalid" };
      await route.fulfill({ json: data[key] });
      return;
    }
    expect(route.request().method()).toBe("GET");
    const lookup = Object.keys(data).find((candidate) => candidate === key || (candidate.includes("?") && key.startsWith(candidate + "&"))) ?? path;
    expect(Object.hasOwn(data, lookup), key).toBe(true);
    await route.fulfill({ json: data[lookup] });
  });
});

async function exposeUploadedTemplate(page: Page) {
  await page.route(/\/api\/v1\/templates(?:\?.*)?$/u, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: { items: [uploadedTemplate], templates: [uploadedTemplate], truncated: false,
      pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } } });
  });
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(page.viewportSize()!.width);
  const dialog = page.locator("dialog[open]");
  if (await dialog.count()) {
    // The reference close control protrudes beyond the sheet; check the scrollable content instead.
    expect(await dialog.evaluate((element) => {
      const content = element.querySelector('[class$="__layout"]')
        ?? (element.querySelector('button[aria-label="Close generator"]')
          ? element.querySelector('fieldset > div, [class$="__result"]') : element);
      return content ? content.scrollWidth - content.clientWidth : Number.POSITIVE_INFINITY;
    }), name).toBeLessThanOrEqual(1);
  }
  await page.mouse.move(page.viewportSize()!.width - 2, page.viewportSize()!.height - 2);
  await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
}

test("workspace follows the mockup hero and reveals templates in batches", async ({ page }, info) => {
  const batch: PublicTemplate[] = Array.from({ length: 12 }, (_, index) => ({
    ...uploadedTemplate,
    id: `uploaded-service-schedule-${index + 1}`,
    name: `Uploaded service schedule ${index + 1}`,
  }));
  let releaseTemplates!: () => void;
  const templatesGate = new Promise<void>((resolve) => { releaseTemplates = resolve; });
  await page.route(/\/api\/v1\/templates(?:\?.*)?$/u, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await templatesGate;
    await route.fulfill({ json: { items: batch, templates: batch, truncated: false,
      pageInfo: { hasNextPage: false, nextCursor: null, limit: 25 } } });
  });

  await page.goto("/?role=advisor");
  await expect(page.getByRole("heading", { name: "Describe the deal." })).toBeVisible();
  await expect(page.getByText("Pick a template, set out the work and terms in one paragraph, and read the preliminary risk review — the draft is built from what you write.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse templates" })).toHaveAttribute("href", "#workspace");
  await expect(page.getByRole("img", { name: "Loading agreement preview" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Loading contract templates" })).toBeVisible();
  await capture(page, info, "workspace-hero");

  releaseTemplates();
  const cards = page.locator('[aria-labelledby="templates-heading"] article');
  await expect(cards).toHaveCount(6);

  await page.getByRole("link", { name: "Browse templates" }).click();
  await expect(page.locator("#workspace")).toBeInViewport();
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    const sentinel = document.querySelector<HTMLElement>('[class*="sentinel"]');
    if (!sentinel) throw new Error("Template loading sentinel is missing.");
    const top = window.scrollY + sentinel.getBoundingClientRect().top - window.innerHeight / 2;
    window.scrollTo(0, Math.max(0, top));
  });
  await expect.poll(async () => cards.count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(9);
  await capture(page, info, "template-batch");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('[aria-label="Agreement preview: Service Level Agreement"] h2')).toHaveText("Service Level Agreement");
  await capture(page, info, "workspace-loaded");
});

test("Done and Reviews show page-shaped loading states", async ({ page }) => {
  let releaseContracts!: () => void;
  const contractsResponseGate = new Promise<void>((resolve) => { releaseContracts = resolve; });
  await page.route("**/api/v1/contracts**", async (route) => {
    if (route.request().method() === "GET") await contractsResponseGate;
    await route.fallback();
  });

  await page.goto("/?role=advisor");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page.getByRole("status", { name: "Loading saved contracts" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search contracts" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "My generated contracts" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reviews", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(page.getByRole("status", { name: "Loading submissions and review document" })).toBeVisible();
  await expect(page.locator('[class*="docToolbar"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Submissions", exact: true })).toHaveCount(0);
  releaseContracts();
  await expect(page.getByRole("heading", { name: "Submissions", exact: true })).toBeVisible({ timeout: 10_000 });
});

test("Done discards an older page response after the first page refreshes", async ({ page }) => {
  let refreshedPageReads = 0;
  let reviewSubmitted = false;
  let releaseOlderPage!: () => void;
  let markOlderPageStarted!: () => void;
  const olderPageGate = new Promise<void>((resolve) => { releaseOlderPage = resolve; });
  const olderPageStarted = new Promise<void>((resolve) => { markOlderPageStarted = resolve; });
  const reviewable = { ...agreement, review: { ...agreement.review, status: "none" as const, requestedAt: null } };
  const requested = { ...reviewable, review: { ...reviewable.review, status: "pending" as const, requestedAt: date } };
  const refreshed = { ...requested, title: "Refreshed agreement" };
  const stalePage = { ...reviewed, id: "00000000-0000-4000-8000-000000000018", title: "Stale page contract" };

  await page.route(/\/api\/v1\/contracts(?:\/review)?(?:\?.*)?$/u, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/contracts/review" && route.request().method() === "POST") {
      reviewSubmitted = true;
      await route.fulfill({ json: { contract: requested } });
      return;
    }
    if (url.pathname !== "/api/v1/contracts") return route.fallback();
    if (route.request().method() !== "GET") return route.fallback();
    const cursor = url.searchParams.get("cursor");
    if (cursor) {
      markOlderPageStarted();
      await olderPageGate;
      const items = [contractListItem(stalePage)];
      await route.fulfill({ json: { items, contracts: items, pageInfo: { hasNextPage: false, nextCursor: null, limit: 1 } } });
      return;
    }
    if (reviewSubmitted) refreshedPageReads += 1;
    const item = contractListItem(reviewSubmitted ? refreshed : reviewable);
    const items = [item];
    await route.fulfill({ json: { items, contracts: items, pageInfo: { hasNextPage: true, nextCursor: "older-page", limit: 1 } } });
  });

  await page.goto("/?role=advisor");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page.getByRole("heading", { name: reviewable.title })).toBeVisible();
  await page.getByRole("button", { name: "Load more saved contracts" }).click();
  await olderPageStarted;
  await page.getByRole("button", { name: `Request advisor review for ${reviewable.title}` }).click();
  await expect.poll(() => refreshedPageReads).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: refreshed.title })).toBeVisible();
  releaseOlderPage();
  await expect(page.getByRole("heading", { name: "Stale page contract" })).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="done-heading"] article')).toHaveCount(1);
});

test("uploaded-template refresh discards an older page response", async ({ page }) => {
  let removed = false;
  let refreshedPageReads = 0;
  let releaseOlderPage!: () => void;
  let markOlderPageStarted!: () => void;
  let markOlderPageFinished!: () => void;
  const olderPageGate = new Promise<void>((resolve) => { releaseOlderPage = resolve; });
  const olderPageStarted = new Promise<void>((resolve) => { markOlderPageStarted = resolve; });
  const olderPageFinished = new Promise<void>((resolve) => { markOlderPageFinished = resolve; });
  const olderTemplate: PublicTemplate = {
    ...uploadedTemplate,
    id: "uploaded-service-schedule-older",
    name: "Older uploaded template",
  };

  await page.route(/\/api\/v1\/templates(?:\?.*)?$/u, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "DELETE") {
      removed = true;
      await route.fulfill({ json: { ok: true } });
      return;
    }
    if (route.request().method() !== "GET") return route.fallback();
    if (url.searchParams.has("cursor")) {
      markOlderPageStarted();
      await olderPageGate;
      await route.fulfill({
        json: {
          items: [olderTemplate], templates: [olderTemplate],
          pageInfo: { hasNextPage: false, nextCursor: null, limit: 1 },
        },
      });
      markOlderPageFinished();
      return;
    }
    if (removed) refreshedPageReads += 1;
    const items = removed ? [] : [uploadedTemplate];
    await route.fulfill({
      json: {
        items, templates: items,
        pageInfo: removed
          ? { hasNextPage: false, nextCursor: null, limit: 1 }
          : { hasNextPage: true, nextCursor: "older-template-page", limit: 1 },
      },
    });
  });

  await page.goto("/?role=admin");
  await expect(page.getByRole("button", { name: "Load more uploaded templates", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Load more uploaded templates", exact: true }).click();
  await olderPageStarted;

  await page.getByRole("button", { name: "Admin", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Admin", exact: true });
  await rail.getByRole("button", { name: "Templates", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Contract template builder" })).toBeVisible();
  await page.getByRole("button", { name: `Remove ${uploadedTemplate.name}`, exact: true }).click();
  await page.getByRole("group", { name: `Remove ${uploadedTemplate.name}` })
    .getByRole("button", { name: "Confirm removal" }).click();
  await expect.poll(() => refreshedPageReads).toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: uploadedTemplate.name })).toHaveCount(0);

  releaseOlderPage();
  await olderPageFinished;
  await expect(page.getByRole("heading", { name: olderTemplate.name })).toHaveCount(0);
});

test("workspace includes the animated workflow and mockup footer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/?role=advisor");

  const templatesNav = page.getByRole("button", { name: "Templates", exact: true });
  await templatesNav.hover();
  await expect.poll(() => templatesNav.evaluate((element) => getComputedStyle(element, "::after").display)).toBe("none");

  const howLoading = page.getByRole("status", { name: "Loading how it works" });
  const footerLoading = page.getByRole("status", { name: "Loading workspace footer" });
  await expect(howLoading).toBeVisible();
  await expect(footerLoading).toBeVisible();
  await expect(page.locator("#how button")).toHaveCount(0);

  const how = page.locator("#how");
  await how.scrollIntoViewIfNeeded();
  const steps = [
    "Step 1 — Tell us who the deal is between",
    "Step 2 — Describe the deal in one paragraph",
    "Step 3 — Check the terms and the risk review",
    "Step 4 — Generate & download the draft",
  ];
  for (const name of steps) {
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
  }
  await expect(howLoading).toHaveCount(0);

  const firstStep = page.getByRole("button", { name: steps[0], exact: true });
  const secondStep = page.getByRole("button", { name: steps[1], exact: true });
  const thirdStep = page.getByRole("button", { name: steps[2], exact: true });
  const activeProgress = () => how.locator('[data-active="true"]');
  await firstStep.evaluate((element) => (element as HTMLButtonElement).click());
  await firstStep.evaluate((element) => (element as HTMLButtonElement).blur());
  await page.mouse.move(1, 1);
  await expect(activeProgress()).toHaveAttribute("data-running", "true");
  await page.clock.fastForward(3800);
  await expect(secondStep).toHaveAttribute("aria-current", "step");
  if (page.viewportSize()!.width > 640) {
    await secondStep.hover();
    await expect(activeProgress()).not.toHaveAttribute("data-running");
    await page.clock.fastForward(3800);
    await page.clock.fastForward(3800);
    await expect(secondStep).toHaveAttribute("aria-current", "step");
    await page.mouse.move(1, 1);
    await expect(activeProgress()).toHaveAttribute("data-running", "true");
    await page.clock.fastForward(3800);
    await expect(thirdStep).toHaveAttribute("aria-current", "step");
  }

  const footer = page.locator('footer[aria-label$=" footer"]');
  await footer.scrollIntoViewIfNeeded();
  await expect(footerLoading).toHaveCount(0);
  await expect(footer).toBeVisible();
  await expect(footer.getByText("A clearer agreement, built from your deal.")).toBeVisible();
  await expect(footer.getByRole("link", { name: "Templates", exact: true })).toHaveAttribute("href", "#workspace");
  await expect(footer.getByRole("link", { name: "How it works", exact: true })).toHaveAttribute("href", "#how");
  await footer.getByRole("button", { name: "Start drafting" }).click();
  await expect(page.locator("#workspace")).toBeInViewport();
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByRole("button", { name: "Disclaimer" })).toBeVisible();
  await footer.getByRole("button", { name: "Terms of Service" }).first().click();
  await expect(page.getByRole("dialog", { name: "Terms of Service" })).toBeVisible();
  await page.getByRole("button", { name: "Close policy" }).click();
  await expect(page.getByRole("dialog", { name: "Terms of Service" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("owner opens saved versions, completes generator steps and browses account panes", async ({ page }, info) => {
  await exposeUploadedTemplate(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page.getByRole("heading", { name: "My generated contracts" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Reviews", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Open advisor panel|Advisor panel)$/ })).toHaveCount(0);
  await expect(page.getByText("Awaiting lawyer review", { exact: true })).toHaveCount(0);
  const savedSearch = page.getByRole("searchbox", { name: "Search contracts" });
  await savedSearch.fill("Reviewed agreement");
  await expect(page.getByRole("article")).toHaveCount(1);
  await savedSearch.fill("");
  await page.getByRole("combobox", { name: "Sort contracts" }).selectOption("az");
  await capture(page, info, "done");
  const reviewedContract = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Reviewed agreement", exact: true }) });
  await reviewedContract.getByRole("button", { name: /Compare versions of Reviewed agreement/ }).click();
  const versionPreview = page.getByRole("dialog", { name: "Reviewed agreement" });
  await expect(versionPreview.getByRole("region", { name: "Original version" })).toBeVisible();
  await versionPreview.getByRole("combobox", { name: "Show different versions" }).selectOption({ label: "Reviewed version · lawyer advisor" });
  await expect(versionPreview.getByRole("region", { name: "Reviewed version" })).toBeVisible();
  await capture(page, info, "versions");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search contract templates" }).fill("Uploaded service schedule");
  await page.getByRole("button", { name: "Generate contract for Uploaded service schedule" }).click();
  const wizard = page.getByRole("dialog", { name: "Uploaded service schedule" });
  await wizard.getByRole("button", { name: "Continue" }).click();
  await expect(wizard.getByText("Please enter the first party's name.")).toBeVisible();
  await expect(wizard.getByText("Please enter the second party's name.")).toBeVisible();
  await expect(page.getByText("Add both party names to continue")).toBeVisible();
  await capture(page, info, "parties-invalid");
  await wizard.getByLabel(/Party A/).fill("Party One");
  await wizard.getByLabel(/Party B/).fill("Party Two");
  await capture(page, info, "parties");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await expect(wizard.getByRole("heading", { name: "Dates, value & subject" })).toBeVisible();
  await capture(page, info, "details");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await expect(wizard.getByRole("heading", { name: "Clauses & extras" })).toBeVisible();
  const generateIcon = wizard.getByRole("button", { name: /Generate Contract/ }).locator("svg");
  await expect(generateIcon).toHaveCSS("width", "18px");
  await expect(generateIcon).toHaveCSS("height", "18px");
  await capture(page, info, "clauses");
  await wizard.getByRole("button", { name: /Generate Contract/ }).click();
  await expect(wizard.getByRole("status")).toContainText("Generating your contract");
  await expect(wizard.getByText("Drafting your clauses")).toHaveAttribute("aria-current", "step");
  await capture(page, info, "generating");
  await expect(wizard.getByRole("heading", { name: "Final document" })).toBeVisible();
  const renderedDocumentText = (await wizard.locator('svg[aria-label^="PDF page"] text').allTextContents()).join(" ");
  expect(renderedDocumentText).toContain("This wording came back from the saved contract record.");
  await expect(wizard.getByRole("complementary", { name: "Risks to check before signing" })).toBeVisible();
  await expect(page.locator(".toast")).toBeHidden();
  await capture(page, info, "generated");
  const risk = wizard.getByRole("button", { name: /Generic wording/ });
  await expect(risk).toHaveAttribute("aria-expanded", "false");
  await risk.click();
  await expect(risk).toHaveAttribute("aria-expanded", "true");
  await expect(wizard.getByText(/terms specific to your industry or state may be missing/)).toBeVisible();
  await wizard.getByRole("button", { name: "Download" }).click();
  const downloadMenu = wizard.getByRole("menu", { name: "Download formats" });
  const pdfOption = downloadMenu.getByRole("menuitem", { name: /PDF document.*Best for printing/ });
  await expect(pdfOption).toBeVisible();
  const menuBox = await downloadMenu.boundingBox();
  const triggerBox = await wizard.getByRole("button", { name: "Download" }).boundingBox();
  expect(menuBox && triggerBox && menuBox.y).toBeGreaterThanOrEqual((triggerBox?.y ?? 0) + (triggerBox?.height ?? 0) - 1);
  const [file] = await Promise.all([page.waitForEvent("download"), pdfOption.click()]);
  expect(file.suggestedFilename()).toBe("persisted-service-schedule.pdf");
  await wizard.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My generated contracts" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);
  const savedUpload = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Persisted uploaded schedule", exact: true }) });
  await expect(savedUpload).toBeVisible();
  await page.getByRole("button", { name: /Test Reader/ }).click();
  const accountMenu = page.getByRole("group", { name: "Account" });
  await expect(accountMenu).toContainText("Pro plan · Unlimited contracts");
  await expect(accountMenu).not.toContainText(viewer.email);
  await expect(accountMenu.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await expect(accountMenu.getByRole("button", { name: "Log out", exact: true })).toBeVisible();
  await expect(accountMenu.getByRole("button", { name: "Usage & billing", exact: true })).toHaveCount(0);
  await expect(accountMenu.getByRole("button", { name: "Plans", exact: true })).toHaveCount(0);
  await expect(accountMenu.getByRole("button", { name: "Dark", exact: true })).toBeVisible();
  await accountMenu.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator('meta[name="color-scheme"]').first()).toHaveAttribute("content", "dark");
  expect(await page.evaluate(() => localStorage.getItem("cg-theme"))).toBe("dark");
  await page.getByRole("button", { name: /Test Reader/ }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  const closeSettings = settings.getByRole("button", { name: "Close settings" });
  await expect(closeSettings).toBeVisible();
  await expect(settings).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, 0)");
  const dialogBox = await settings.boundingBox();
  const closeBox = await closeSettings.boundingBox();
  expect(dialogBox && closeBox).toBeTruthy();
  const viewport = page.viewportSize();
  expect(viewport).toBeTruthy();
  if (info.project.name === "phone") {
    expect({ x: dialogBox!.x, y: dialogBox!.y, width: dialogBox!.width, height: dialogBox!.height })
      .toEqual({ x: 0, y: 0, width: viewport!.width, height: viewport!.height });
  }
  const profileBox = await settings.locator('[aria-labelledby="account-heading"] > div').first().boundingBox();
  expect(profileBox).toBeTruthy();
  const expectedProfileX = info.project.name === "phone" ? 18 : dialogBox!.x + 218 + 34;
  const expectedProfileY = info.project.name === "phone" ? 198.09 : dialogBox!.y + 30 + 56.09 + 22;
  const expectedProfileWidth = info.project.name === "phone" ? viewport!.width - 36 : 694;
  expect(Math.abs(profileBox!.x - expectedProfileX)).toBeLessThanOrEqual(2);
  expect(Math.abs(profileBox!.y - expectedProfileY)).toBeLessThanOrEqual(2);
  expect(Math.abs(profileBox!.width - expectedProfileWidth)).toBeLessThanOrEqual(2);
  expect(Math.abs(profileBox!.height - 112)).toBeLessThanOrEqual(2);
  expect(Math.abs(dialogBox!.x + dialogBox!.width - closeBox!.x - closeBox!.width - (info.project.name === "phone" ? 12 : 14))).toBeLessThanOrEqual(1);
  expect(Math.abs(closeBox!.y - dialogBox!.y - (info.project.name === "phone" ? 12 : 14))).toBeLessThanOrEqual(1);
  expect(closeBox!.x).toBeGreaterThanOrEqual(3);
  expect(closeBox!.y).toBeGreaterThanOrEqual(3);
  expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(viewport!.width - 3);
  expect(closeBox!.y + closeBox!.height).toBeLessThanOrEqual(viewport!.height - 3);
  const settingsLayout = settings.locator("[data-settings-layout]");
  await expect(settingsLayout).toHaveCSS("gap", "0px");
  await expect(settingsLayout).toHaveCSS("padding", "0px");
  const settingsContent = settings.locator("[data-settings-content]");
  await expect(settingsContent).toHaveCSS("padding-left", info.project.name === "phone" ? "18px" : "34px");
  const settingsNav = settings.getByRole("navigation", { name: "Settings sections" });
  const firstName = settings.getByLabel("First name");
  await firstName.fill("Edited");
  await expect(settings.getByText("You have unsaved changes.")).toBeVisible();
  await settings.getByRole("button", { name: "Discard" }).click();
  await expect(firstName).toHaveValue("Test");
  await settings.getByRole("button", { name: "Log out", exact: true }).click();
  const logoutConfirm = page.getByRole("alertdialog", { name: "Log out of Nitisara?" });
  await expect(logoutConfirm).toBeVisible();
  const confirmLogout = logoutConfirm.getByRole("button", { name: "Log out", exact: true });
  await expect(confirmLogout).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(logoutConfirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirmLogout).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(logoutConfirm).toHaveCount(0);
  await expect(settings.getByRole("button", { name: "Log out", exact: true })).toBeFocused();
  for (const [category, name] of [["Account", "account"], ["Usage", "usage"], ["Plans & pricing", "plans"]]) {
    await settingsNav.getByRole("button", { name: category, exact: true }).click();
    await expect(settingsContent.getByRole("heading", { name: category, exact: true })).toBeVisible();
    if (category === "Usage") {
      await expect(settingsContent.getByRole("heading", { name: "Pro plan", exact: true })).toBeVisible();
      await expect(settingsContent.locator('section[aria-labelledby="usage-heading"] > div:nth-child(2) > p'))
        .toHaveText("Unlimited contracts · Legal advisor included");
      const planLimit = settingsContent.getByText("Unlimited", { exact: true });
      const limitFitsOneLine = await planLimit.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = range.getClientRects();
        const line = lines.item(0);
        return lines.length === 1 && line !== null && line.width <= element.clientWidth + 1;
      });
      expect(limitFitsOneLine).toBe(true);
    }
    if (category === "Plans & pricing") {
      await expect(settings.getByRole("heading", { name: "Payments & monthly deductions" })).toBeVisible();
      const carousel = settings.getByRole("group", { name: "Plan carousel" });
      const cards = carousel.locator("article");
      const firstCard = await cards.nth(0).boundingBox();
      expect(firstCard).toBeTruthy();
      await settings.getByRole("button", { name: "Next plans" }).click();
      await expect.poll(async () => {
        const nextCard = await cards.nth(1).boundingBox();
        return nextCard && firstCard ? Math.abs(nextCard.x - firstCard.x) : Number.POSITIVE_INFINITY;
      }).toBeLessThanOrEqual(1);
    }
    await capture(page, info, name);
  }
  await closeSettings.click();
  await expect(settings).toBeHidden();
});

test("advisor selects a pending review and opens the editor", async ({ page }, info) => {
  await page.goto("/?role=advisor");
  await expect(page.getByRole("navigation").getByRole("button", { name: "Admin" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Reviews?\b/ }).click();
  await expect(page.getByRole("heading", { name: "Submissions", exact: true })).toBeVisible();
  const queueSearch = page.getByRole("searchbox", { name: "Search submissions" });
  await queueSearch.fill("Reviewed agreement");
  await expect(page.getByRole("button", { name: /Reviewed agreement/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Non-Disclosure Agreement/ })).toHaveCount(0);
  await queueSearch.fill("");
  const filters = page.getByRole("group", { name: "Filter by review status" });
  await filters.getByRole("button", { name: /^Reviewed/ }).click();
  await expect(page.getByRole("button", { name: /Reviewed agreement/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Non-Disclosure Agreement/ })).toHaveCount(0);
  await filters.getByRole("button", { name: /^Awaiting/ }).click();
  await page.getByRole("button", { name: /Non-Disclosure Agreement.*Awaiting/ }).click();
  await expect(page.getByRole("region", { name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Start editing" }).click();
  await expect(page.getByRole("toolbar", { name: "Document formatting" })).toBeVisible();
  const editorDocument = page.locator("[contenteditable=true]");
  await expect(editorDocument).toContainText("keep the information private");
  await capture(page, info, "advisor");
  const clause = editorDocument.locator("p").filter({ hasText: "keep the information private" });
  await clause.selectText();
  await clause.click({ button: "right" });
  const editMenu = page.getByRole("menu", { name: "Text editing options" });
  await expect(editMenu).toBeVisible();
  await expect(editMenu.getByRole("menuitem", { name: "Edit selected text…" })).toBeVisible();
  if (info.project.name === "phone") {
    const menuBox = await editMenu.boundingBox();
    const navBox = await page.getByRole("navigation", { name: "Contracts" }).boundingBox();
    expect(menuBox && navBox).toBeTruthy();
    const overlaps = menuBox!.x < navBox!.x + navBox!.width && menuBox!.x + menuBox!.width > navBox!.x
      && menuBox!.y < navBox!.y + navBox!.height && menuBox!.y + menuBox!.height > navBox!.y;
    expect(overlaps).toBe(false);
  }
  await capture(page, info, "advisor-edit-menu");
  await editMenu.getByRole("menuitem", { name: "Edit selected text…" }).click();
  const selectionEdit = page.getByRole("form", { name: "Edit selected text" });
  await expect(selectionEdit).toBeVisible();
  if (info.project.name === "phone") {
    const editBox = await selectionEdit.boundingBox();
    const navBox = await page.getByRole("navigation", { name: "Contracts" }).boundingBox();
    expect(editBox && navBox).toBeTruthy();
    const overlaps = editBox!.x < navBox!.x + navBox!.width && editBox!.x + editBox!.width > navBox!.x
      && editBox!.y < navBox!.y + navBox!.height && editBox!.y + editBox!.height > navBox!.y;
    expect(overlaps).toBe(false);
  }
  const replacement = page.getByRole("textbox", { name: "Replacement wording" });
  await expect(replacement).toBeFocused();
  await replacement.fill("The parties agree to protect all confidential information.");
  await page.getByRole("button", { name: "Apply edit", exact: true }).click();
  await expect(editorDocument).toContainText("The parties agree to protect all confidential information.");
  await page.getByRole("button", { name: /Note & publish/ }).click();
  await page.getByRole("button", { name: "Publish reviewed version" }).click();
  const publishConfirmation = page.getByRole("dialog", { name: "Publish reviewed version?" });
  await expect(publishConfirmation).toBeVisible();
  await expect(publishConfirmation.getByText("Your edited wording becomes the advisor version in Done, shown next to the original.")).toBeVisible();
  await publishConfirmation.getByRole("button", { name: "Back", exact: true }).click();
});

test("generator keeps the draft after a failed save and can retry", async ({ page }) => {
  let attempts = 0;
  const idempotencyKeys: string[] = [];
  await page.route("**/api/v1/contracts", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    attempts += 1;
    idempotencyKeys.push(route.request().headers()["idempotency-key"] ?? "");
    if (attempts === 1) {
      await route.fulfill({ status: 503, json: { error: "storage_unavailable" } });
      return;
    }
    await route.fulfill({ json: { contract: { ...agreement, id: "00000000-0000-4000-8000-000000000006" } } });
  });

  await exposeUploadedTemplate(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await page.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search contract templates" }).fill("Uploaded service schedule");
  await page.getByRole("button", { name: "Generate contract for Uploaded service schedule" }).click();
  const wizard = page.getByRole("dialog", { name: "Uploaded service schedule" });
  await wizard.getByLabel(/Party A/).fill("Party One");
  await wizard.getByLabel(/Party B/).fill("Party Two");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByRole("button", { name: /Generate Contract/ }).click();
  await expect(wizard.getByRole("alert")).toContainText("File storage is unavailable right now.");
  await expect(wizard.getByRole("heading", { name: "Clauses & extras" })).toBeVisible();
  await wizard.getByRole("button", { name: "Back to previous step" }).click();
  await wizard.getByRole("button", { name: "Back to previous step" }).click();
  await expect(wizard.getByLabel(/Party A/)).toHaveValue("Party One");
  await expect(wizard.getByLabel(/Party B/)).toHaveValue("Party Two");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByRole("button", { name: /Generate Contract/ }).click();
  await expect(wizard.getByRole("heading", { name: "Final document" })).toBeVisible();
  expect(attempts).toBe(2);
  expect(idempotencyKeys[0]).toBeTruthy();
  expect(idempotencyKeys[1]).toBe(idempotencyKeys[0]);
});

test("administrator dashboard exposes review queue and database-backed team access", async ({ page }, info) => {
  await page.goto("/?role=admin");
  await expect(page.getByRole("navigation", { name: "Contracts" }).getByRole("button", { name: "Reviews", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Admin", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Admin", exact: true });
  await expect(rail.getByRole("button", { name: "Reviews", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^TA Target Account/ })).toBeVisible();
  await rail.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByRole("button", { name: "Total users — open Users" })).toContainText("4 accounts joined in the last 12 months");
  for (const [entry, title] of [["Overview", "Overview — data analysis"], ["Users", "Users"], ["Plans", "Plans"], ["Templates", "Contract template builder"]]) {
    await rail.getByRole("button", { name: entry, exact: true }).click();
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await capture(page, info, "admin-" + entry);
    if (entry === "Users") {
      await page.getByText("21 Aug 2026", { exact: true }).click();
      await expect(page.getByRole("heading", { name: "Contact", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Hide details for Target Account" }).click();
    }
    if (entry === "Plans") {
      await page.getByRole("button", { name: /Add plan/ }).click();
      const planEditor = page.getByRole("dialog", { name: "Add a plan" });
      await expect(planEditor.locator("fieldset").nth(0)).toBeVisible();
      await expect(planEditor.locator("fieldset").nth(1)).toBeHidden();
      await expect(planEditor.locator("fieldset").nth(2)).toBeHidden();
      await planEditor.getByRole("button", { name: "Close" }).click();
      await page.getByRole("tab", { name: /Promo codes/ }).click();
      await expect(page.getByRole("heading", { name: "Promo codes", exact: true })).toBeVisible();
      await capture(page, info, "admin-promos");
    }
  }
  await rail.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Submissions", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Non-Disclosure Agreement/ })).toBeVisible();
  await capture(page, info, "admin-reviews");

  await rail.getByRole("button", { name: "Access", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Team access", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Email address for lawyer reviewers" }).fill("new-lawyer@example.com");
  await page.getByRole("button", { name: "Add email" }).nth(1).click();
  await page.getByRole("button", { name: "Save team access" }).click();
  await expect(page.getByRole("status")).toContainText("Team access saved.");
  await expect(page.getByText("new-lawyer@example.com")).toBeVisible();
  await capture(page, info, "admin-access");
});

test("lawyer dashboard opens the reviewer queue", async ({ page }) => {
  await page.goto("/?role=advisor");
  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Submissions", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Non-Disclosure Agreement/ })).toBeVisible();
});

test("administrator changes a plan and deletes an account through confirmed actions", async ({ page }) => {
  await page.goto("/?role=admin");
  await page.getByRole("button", { name: "Admin", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Admin", exact: true });
  await rail.getByRole("button", { name: "Users", exact: true }).click();

  const plan = page.getByRole("combobox", { name: "Plan for Target Account" });
  await plan.selectOption("yearly");
  const change = page.getByRole("dialog", { name: "Change plan" });
  await expect(change.getByText(/administrator grant and does not record revenue/i)).toBeVisible();
  await change.getByRole("button", { name: "Change plan" }).click();
  await expect(page.getByRole("combobox", { name: "Plan for Target Account" })).toHaveValue("yearly");

  await page.getByRole("button", { name: "Manage Target Account" }).click();
  await page.getByRole("button", { name: "Delete account", exact: true }).click();
  const deletion = page.getByRole("dialog", { name: "Delete account" });
  await expect(deletion.getByText(/permanently removed/)).toBeVisible();
  await deletion.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("combobox", { name: "Plan for Target Account" })).toHaveCount(0);
});

test("SLA dialog uses the deal mockup surface and keeps paragraph answers locked until a side is chosen", async ({ page }, info) => {
  await page.goto("/sla-modal");
  const readBrowserStorage = () => page.evaluate(async () => ({
    local: Object.entries(localStorage),
    session: Object.entries(sessionStorage),
    cookies: document.cookie,
    indexedDb: typeof indexedDB.databases === "function"
      ? (await indexedDB.databases()).map((database) => database.name ?? null)
      : null,
  }));
  const browserStorageBefore = await readBrowserStorage();
  const dialog = page.locator('dialog[aria-labelledby="sla-intake-title"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS("background-color", "rgb(233, 239, 231)");
  const steps = dialog.getByRole("list", { name: "SLA intake steps" });
  await expect(steps.getByRole("listitem")).toHaveCount(4);
  for (const label of ["Deal details", "Quick questions", "Money", "Days & hours"]) {
    await expect(steps.getByText(label, { exact: true })).toBeVisible();
  }
  const stepLabelMetrics = async () => steps.locator("li").evaluateAll((items) => items.map((item) => {
    const label = item.querySelector("span:last-child");
    if (!label) return null;
    const style = getComputedStyle(label);
    return { text: label.textContent, clientWidth: label.clientWidth, scrollWidth: label.scrollWidth,
      display: style.display, textOverflow: style.textOverflow, overflow: style.overflow };
  }));
  const stepLabelsFit = async () => (await stepLabelMetrics()).every((label) => Boolean(label && label.scrollWidth <= label.clientWidth));
  expect(await stepLabelsFit(), JSON.stringify(await stepLabelMetrics())).toBe(true);
  const sideLegend = dialog.getByText("Choose the side you’re on", { exact: true });
  await expect(sideLegend).toBeVisible();
  const stepBounds = await steps.boundingBox();
  const sideLegendBounds = await sideLegend.boundingBox();
  expect(sideLegendBounds?.y).toBeGreaterThan((stepBounds?.y ?? 0) + (stepBounds?.height ?? 0));
  const stepLabelBounds = await Promise.all(["Deal details", "Quick questions", "Money", "Days & hours"]
    .map((label) => steps.getByText(label, { exact: true }).boundingBox()));
  for (let index = 1; index < stepLabelBounds.length; index += 1) {
    expect(stepLabelBounds[index - 1] && stepLabelBounds[index] && stepLabelBounds[index - 1]!.x + stepLabelBounds[index - 1]!.width)
      .toBeLessThanOrEqual(stepLabelBounds[index]!.x + 1);
  }
  const pageBackground = await page.locator("body").evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(pageBackground).toContain("radial-gradient");

  const dealFields = page.getByTestId("sla-deal-fields");
  const firstAnswer = dealFields.getByTestId("sla-answer-blank").first();
  await expect(dealFields).toHaveAttribute("data-locked", "true");
  await expect(firstAnswer).toBeDisabled();
  await expect.poll(() => firstAnswer.evaluate((element) => getComputedStyle(element).cursor)).toBe("default");
  await capture(page, info, "sla-deal-details");

  const paragraph = dealFields.getByTestId("sla-deal-paragraph");
  await dialog.getByRole("button", { name: "I receive the service" }).click();
  await expect(paragraph).toContainText(
    "My business is your business name, based in city. The work their business name does for us is the work. Not included: what's left out.",
  );
  await dialog.getByRole("button", { name: "I provide the service" }).click();
  await expect(dealFields).toHaveAttribute("data-locked", "false");
  await expect(firstAnswer).toBeEnabled();
  await expect(paragraph).toContainText(
    "My business is your business name, based in city. The work we do for their business name is the work. Not included: what's left out.",
  );
  await expect(paragraph.getByTestId("sla-punctuation-join")).toHaveCount(9);
  const punctuationLayout = await paragraph.getByTestId("sla-punctuation-join").evaluateAll((joins) => joins.every((join) => {
    const blank = join.querySelector("button");
    const mark = join.querySelector("span");
    if (!blank || !mark) return false;
    const blankRect = blank.getBoundingClientRect();
    const markRect = mark.getBoundingClientRect();
    const sameLine = blankRect.top < markRect.bottom && markRect.top < blankRect.bottom;
    const horizontalGap = markRect.left - blankRect.right;
    return sameLine && horizontalGap >= -1 && horizontalGap <= 1;
  }));
  expect(punctuationLayout).toBe(true);
  await expect(paragraph.locator("span").first()).toHaveCSS("color", "rgb(111, 130, 114)");
  await capture(page, info, "sla-deal-details-chosen");

  const answerCard = dialog.getByTestId("sla-answer-options");
  await expect(answerCard.getByText("What is your business called?", { exact: true })).toBeVisible();
  await dialog.getByRole("textbox", { name: "Your business name" }).fill("Provider Co");
  await answerCard.getByRole("button", { name: /Continue/ }).click();
  await expect(answerCard.getByText("Who is the other party?", { exact: true })).toBeVisible();
  await dialog.getByRole("textbox", { name: "The other side’s name" }).fill("Customer Co");
  await answerCard.getByRole("button", { name: /Continue/ }).click();
  const city = dialog.getByRole("searchbox", { name: "Which city do you work from?" });
  await city.fill("Pune");
  await city.press("Enter");
  await dialog.getByRole("textbox", { name: "What work will you do for them?" }).fill("monthly software support");
  await dialog.getByRole("textbox", { name: "What work will you do for them?" }).press("Enter");
  await dialog.getByRole("button", { name: "Nothing specific", exact: true }).click();
  await dialog.getByRole("button", { name: "Remotely", exact: true }).click();
  await dialog.getByRole("textbox", { name: "How much do they pay you, before GST?" }).fill("75000");
  await dialog.getByRole("textbox", { name: "How much do they pay you, before GST?" }).press("Enter");
  await dialog.getByRole("button", { name: "30 days", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.getByRole("button", { name: "12 months", exact: true }).click();
  await dialog.getByRole("button", { name: "30 days", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "A few quick questions", exact: true })).toBeVisible();
  await expect(steps.getByRole("listitem").nth(1)).toHaveAttribute("aria-current", "step");
  await capture(page, info, "sla-quick-questions");
  const categoryChoices = dialog.getByRole("group", { name: "Work category" });
  await categoryChoices.getByRole("button", { name: "Software subscription", exact: true }).click();
  await expect(categoryChoices.getByRole("button", { name: "Software subscription", exact: true })).toHaveAttribute("aria-pressed", "true");
  const customerChoices = dialog.getByRole("group", { name: "Customer type" });
  await customerChoices.getByRole("button", { name: "None of these", exact: true }).click();
  await expect(customerChoices.getByRole("button", { name: "None of these", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dealFields.getByRole("button", { name: /What work will you do for them\?/ })).toContainText("monthly software support");

  const bounds = await dialog.boundingBox();
  if (info.project.name === "phone") {
    expect(bounds?.width).toBe(390);
    await expect(dialog).toHaveCSS("border-radius", "0px");
  } else {
    expect(bounds?.width).toBe(920);
    await expect(dialog).toHaveCSS("border-radius", "22px");
  }

  await page.setViewportSize({ width: 768, height: 1024 });
  const tabletBounds = await dialog.boundingBox();
  expect(tabletBounds?.width).toBe(732);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  expect(await stepLabelsFit(), JSON.stringify(await stepLabelMetrics())).toBe(true);
  expect(await page.locator("body").evaluate((element) => getComputedStyle(element).backgroundImage)).toBe(pageBackground);

  let backdropClosed = false;
  const backdropDialogHandler = (browserDialog: Dialog) => {
    backdropClosed = true;
    void browserDialog.dismiss();
  };
  page.on("dialog", backdropDialogHandler);
  await page.mouse.click(2, 2);
  await expect(dialog).toBeVisible();
  page.off("dialog", backdropDialogHandler);
  expect(backdropClosed).toBe(false);

  if (info.project.name === "phone") {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(dialog).toHaveCSS("border-radius", "0px");
  }

  const closeButton = dialog.getByRole("button", { name: "Close SLA intake" });
  await expect(closeButton.locator("svg")).toBeVisible();
  await expect(closeButton).toHaveCSS("width", "44px");
  await page.keyboard.press("Escape");
  const warning = page.getByRole("alertdialog", { name: "Leave this intake?" });
  await expect(warning).toBeVisible();
  await expect(warning.getByText(/aren’t saved in browser storage/i)).toBeVisible();
  await expect(warning.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await page.screenshot({ path: info.outputPath("sla-close-confirmation.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await expect(warning).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(paragraph).toContainText("monthly software support");

  await dialog.getByRole("button", { name: "Close SLA intake" }).click();
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: "Discard answers" }).click();
  await expect(dialog).not.toBeVisible();
  const browserStorageAfter = await readBrowserStorage();
  expect(browserStorageAfter).toEqual(browserStorageBefore);
  expect(JSON.stringify(browserStorageAfter)).not.toContain("Provider Co");
});

test("SLA form sends its entered values to the populated PDF preview", async ({ page }, info) => {
  await page.goto("/sla-modal");
  const dialog = page.locator('dialog[aria-labelledby="sla-intake-title"]');
  const expectCardsFit = async () => {
    const cardLayout = await dialog.evaluate((element) => {
      const content = element.querySelector<HTMLElement>('[data-testid="sla-stage-content"]');
      if (!content) return { overflow: true, cards: [] };
      const contentBox = content.getBoundingClientRect();
      const cards = [...content.querySelectorAll<HTMLElement>(
        '[data-testid="sla-answer-options"], [data-testid="sla-question-card"], [data-testid="sla-money-card"], [data-testid="sla-service-hours-card"]',
      )];
      return {
        overflow: content.scrollWidth > content.clientWidth + 1,
        cards: cards.map((card) => {
          const box = card.getBoundingClientRect();
          const legendBox = card.querySelector<HTMLElement>("legend")?.getBoundingClientRect();
          const controls = [...card.querySelectorAll<HTMLElement>("button, input, select, textarea")].map((control) => {
            const rect = control.getBoundingClientRect();
            return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
          });
          const overlaps: number[] = [];
          for (let first = 0; first < controls.length; first += 1) {
            for (let second = first + 1; second < controls.length; second += 1) {
              const a = controls[first]!;
              const b = controls[second]!;
              if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(first, second);
            }
          }
          return {
            testId: card.dataset.testid,
            insideContent: box.left >= contentBox.left - 1 && box.right <= contentBox.right + 1,
            legendInsideCard: !legendBox || (legendBox.top >= box.top + 1 && legendBox.bottom <= box.bottom - 1),
            controlsContained: controls.every((rect) => rect.left >= box.left - 1 && rect.right <= box.right + 1),
            overlaps: [...new Set(overlaps)],
          };
        }),
      };
    });
    expect(cardLayout.overflow, JSON.stringify(cardLayout)).toBe(false);
    expect(cardLayout.cards.length).toBeGreaterThan(0);
    expect(cardLayout.cards.every((card) => card.insideContent && card.legendInsideCard && card.controlsContained && card.overlaps.length === 0), JSON.stringify(cardLayout.cards)).toBe(true);
  };
  await dialog.getByRole("button", { name: "I provide the service" }).click();
  await expectCardsFit();

  const answerCard = dialog.getByTestId("sla-answer-options");
  await dialog.getByRole("textbox", { name: "Your business name" }).fill("UI Provider Studio");
  await answerCard.getByRole("button", { name: /Continue/ }).click();
  await dialog.getByRole("textbox", { name: "The other side’s name" }).fill("UI Customer Co");
  await answerCard.getByRole("button", { name: /Continue/ }).click();
  const city = dialog.getByRole("searchbox", { name: "Which city do you work from?" });
  await city.fill("Pune");
  await city.press("Enter");
  const work = dialog.getByRole("textbox", { name: "What work will you do for them?" });
  await work.fill("monthly software support for the customer");
  await work.press("Enter");
  await dialog.getByRole("button", { name: "Nothing specific", exact: true }).click();
  await dialog.getByRole("button", { name: "Remotely", exact: true }).click();
  const fee = dialog.getByRole("textbox", { name: "How much do they pay you, before GST?" });
  await fee.fill("75000");
  await fee.press("Enter");
  await dialog.getByRole("button", { name: "30 days", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.getByRole("button", { name: "12 months", exact: true }).click();
  await dialog.getByRole("button", { name: "30 days", exact: true }).click();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.locator("#sla-intake-title")).toHaveText("Quick questions");
  await expectCardsFit();

  await dialog.getByRole("group", { name: "Work category" }).getByRole("button", { name: "Software subscription", exact: true }).click();
  const customerTypeGroup = dialog.getByRole("group", { name: "Customer type" });
  for (const label of ["Bank or NBFC", "Insurer", "SEBI-registered business", "Telecom business", "Government or PSU", "Customer outside India", "Individual consumer"]) {
    await customerTypeGroup.getByRole("button", { name: label, exact: true }).click();
    await expect(dialog.locator("#sla-intake-title")).toHaveText("Advisor review needed");
    await expect(dialog.getByText("This customer type needs advisor review before a draft can be prepared.")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Download PDF" })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Change customer type" }).click();
    await expect(dialog.locator("#sla-intake-title")).toHaveText("Quick questions");
  }
  await dialog.getByRole("group", { name: "Customer type" }).getByRole("button", { name: "None of these", exact: true }).click();
  await dialog.getByRole("group", { name: "How is your business set up?" }).getByRole("button", { name: "I own it myself", exact: true }).click();
  await dialog.getByRole("group", { name: "Are you registered on Udyam as a micro or small business?" }).getByRole("button", { name: "No", exact: true }).click();
  await dialog.getByRole("group", { name: "Will you handle any of these for UI Customer Co?" }).getByRole("button", { name: "None of these", exact: true }).click();
  await dialog.getByRole("group", { name: "Has the customer asked for a deposit or bank guarantee?" }).getByRole("button", { name: "No", exact: true }).click();
  await expectCardsFit();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.locator("#sla-intake-title")).toHaveText("Money & contact");
  await expectCardsFit();
  await capture(page, info, "sla-form-money-contact");

  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.locator("#sla-intake-title")).toHaveText("Days & hours");
  await expectCardsFit();
  await expect(dialog.getByRole("combobox", { name: /Support hours/ })).toHaveCount(0);
  await expect(dialog.getByRole("combobox")).toHaveCount(4);
  await expect(dialog.getByText(/When (?:is help available\?|can they get help\?)/i)).toHaveCount(0);
  await expect(dialog.getByRole("list", { name: "SLA intake steps" }).getByText("Your promises", { exact: true })).toHaveCount(0);
  await capture(page, info, "sla-form-days-hours");
  for (const name of ["Service hours: from day", "Service hours: to day", "Service hours: from time", "Service hours: to time"]) {
    const field = dialog.getByRole("combobox", { name });
    await expect(field).toHaveValue("");
    await expect(field).toHaveCSS("appearance", "none");
  }
  const select = (name: string, value: string) => dialog.getByRole("combobox", { name }).selectOption(value);
  await select("Service hours: from day", "Monday");
  await select("Service hours: to day", "Sunday");
  await select("Service hours: from time", "1");
  await select("Service hours: to time", "24");
  const createDraft = dialog.getByRole("button", { name: "Create my draft", exact: true });
  await expect(createDraft).toBeEnabled();
  await createDraft.click();

  await expect(dialog.locator("#sla-intake-title")).toHaveText("Your draft");
  await expect(dialog.getByRole("heading", { level: 3, name: "Your draft", exact: true })).toBeVisible();
  await expect(dialog.getByText(/local preview.*not saved to Done/i)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Download PDF" })).toBeVisible();
  const previewPages = dialog.locator('article[aria-label="Preliminary Service Level Agreement"] svg');
  await expect(previewPages.first()).toBeVisible();
  const previewText = () => previewPages.evaluateAll((pages) => pages.map((page) => page.textContent ?? "").join(" "));
  await expect.poll(previewText).toContain("UI Provider Studio");
  await expect.poll(previewText).toContain("monthly software support for the customer");
  await expect.poll(previewText).toContain("Mon–Sun, 1 am–12 midnight IST");
  await expect.poll(previewText).toContain("Work category: SaaS");
  await expect.poll(previewText).not.toMatch(/support hours|uptime commitment|P1 response|P2 response|reply within|fix within/i);
  await expect.poll(previewText).toContain("Your Udyam registration: No");
  await expect.poll(previewText).toContain("A claim by UI Customer Co can reach your personal assets");
  const riskPanel = dialog.getByRole("complementary", { name: "Risks to check before signing" });
  await expect(riskPanel.getByRole("heading", { name: "Things to check before you sign" })).toBeVisible();
  await expect(riskPanel.getByText("A claim by UI Customer Co can reach your personal assets")).toBeVisible();
});

import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { BUILTIN_PLANS } from "../../src/lib/contracts/plans";
import { BUILTIN_PROMOS } from "../../src/lib/contracts/promos";
import { documentFromInput } from "../../src/lib/contracts/assemble";
import { sections } from "../../src/lib/contracts/document";
import type { GenerateInput } from "../../src/lib/contracts/input";
import { markOverviewViewer, overviewReport, type OverviewUser } from "../../src/lib/contracts/overview";
import type { PublicContract, PublicTemplate } from "../../src/lib/contracts/records";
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
  review: { ...agreement.review, status: "reviewed", reviewedAt: date, publishedAt: date, note: "Revised clause one." },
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
  const overview = () => ({ report: overviewReport(users, new Date(date)), users: markOverviewViewer(users, viewer.id), templates: [], categories: [], truncated: false, measuredAt: date });
  const data: Record<string, unknown> = {
    contracts: { contracts: [agreement, reviewed], truncated: false },
    "contracts/review": { contracts: [agreement, reviewed], truncated: false },
    templates: { templates: [], truncated: false },
    "admin/overview": overview(),
    "admin/access": { admins: ["reader@example.invalid"], lawyers: ["lawyer@example.invalid"], revision: "00000000-0000-4000-8000-000000000001", currentEmail: "reader@example.invalid" },
    "admin/plans": { plans: BUILTIN_PLANS }, "admin/promos": { promos: BUILTIN_PROMOS },
    "billing/subscriptions": { providers: { monthly: [], yearly: [] }, subscription: null },
    "billing/checkout?history=1": { receipts: [], next: null },
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (!url.pathname.startsWith("/api/v1/")) return route.continue();
    const key = url.pathname.slice("/api/v1/".length) + url.search;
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
        review: { ...agreement.review, status: "none", requestedAt: null },
        reviewed: null,
      };
      const current = data.contracts as { contracts: PublicContract[]; truncated: boolean };
      data.contracts = { contracts: [generated, ...current.contracts], truncated: false };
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
    if (key === "admin/access" && route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as { admins: string[]; lawyers: string[]; revision: string };
      data[key] = { ...body, revision: "00000000-0000-4000-8000-000000000002", currentEmail: "reader@example.invalid" };
      await route.fulfill({ json: data[key] });
      return;
    }
    expect(route.request().method()).toBe("GET");
    expect(Object.hasOwn(data, key), key).toBe(true);
    await route.fulfill({ json: data[key] });
  });
});

async function exposeUploadedTemplate(page: Page) {
  await page.route("**/api/v1/templates", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: { templates: [uploadedTemplate], truncated: false } });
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

test("owner opens saved versions, completes generator steps and browses account panes", async ({ page }, info) => {
  await exposeUploadedTemplate(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await expect(page.getByRole("heading", { name: "My generated contracts" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Reviews", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Open advisor panel|Advisor panel)$/ })).toHaveCount(0);
  await expect(page.getByText("Awaiting lawyer review", { exact: true })).toBeVisible();
  await capture(page, info, "done");
  const reviewedContract = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Reviewed agreement", exact: true }) });
  await reviewedContract.getByRole("button", { name: "Compare versions", exact: true }).click();
  const versionPreview = page.getByRole("dialog", { name: "Reviewed agreement" });
  await expect(versionPreview.getByRole("region", { name: "Original version" })).toBeVisible();
  await versionPreview.getByRole("combobox", { name: "Show different versions" }).selectOption({ label: "Reviewed version · lawyer advisor" });
  await expect(versionPreview.getByRole("region", { name: "Reviewed version" })).toBeVisible();
  await capture(page, info, "versions");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New contract" }).click();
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
  await expect(page.getByRole("article").first()).toContainText("Persisted uploaded schedule");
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
  expect(Math.abs(closeBox!.x + closeBox!.width / 2 - (dialogBox!.x + dialogBox!.width))).toBeLessThanOrEqual(3);
  expect(Math.abs(closeBox!.y + closeBox!.height / 2 - dialogBox!.y)).toBeLessThanOrEqual(3);
  const viewport = page.viewportSize();
  expect(closeBox!.x).toBeGreaterThanOrEqual(3);
  expect(closeBox!.y).toBeGreaterThanOrEqual(3);
  expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(viewport!.width - 3);
  expect(closeBox!.y + closeBox!.height).toBeLessThanOrEqual(viewport!.height - 3);
  const settingsLayout = settings.getByRole("navigation", { name: "Settings categories" }).locator("..");
  await expect(settingsLayout).toHaveCSS("gap", info.project.name === "phone" ? "12px" : "14px");
  await expect(settings.locator("[data-settings-panel]")).toHaveCSS("padding-left", info.project.name === "phone" ? "14px" : "18px");
  for (const [category, name] of [["Account", "account"], ["Usage", "usage"], ["Plans & pricing", "plans"]]) {
    await settings.getByRole("button", { name: category, exact: true }).click();
    await expect(settings.getByRole("heading", { name: category, exact: true })).toBeVisible();
    await expect(settings.locator("[data-settings-panel] > h2")).toHaveText(category);
    await capture(page, info, name);
  }
});

test("advisor selects a pending review and opens the editor", async ({ page }, info) => {
  await page.goto("/?role=advisor");
  await expect(page.getByRole("navigation").getByRole("button", { name: "Admin" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Reviews?\b/ }).click();
  await page.getByRole("button", { name: /Non-Disclosure Agreement.*Awaiting review/ }).click();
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
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
  }
  await capture(page, info, "advisor-edit-menu");
  await editMenu.getByRole("menuitem", { name: "Edit selected text…" }).click();
  const selectionEdit = page.getByRole("form", { name: "Edit selected text" });
  await expect(selectionEdit).toBeVisible();
  if (info.project.name === "phone") {
    const editBox = await selectionEdit.boundingBox();
    const navBox = await page.getByRole("navigation", { name: "Contracts" }).boundingBox();
    expect(editBox && navBox).toBeTruthy();
    expect(editBox!.y + editBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
  }
  const replacement = page.getByRole("textbox", { name: "Replacement wording" });
  await expect(replacement).toBeFocused();
  await replacement.fill("The parties agree to protect all confidential information.");
  await page.getByRole("button", { name: "Apply edit", exact: true }).click();
  await expect(editorDocument).toContainText("The parties agree to protect all confidential information.");
});

test("generator keeps the draft after a failed save and can retry", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/v1/contracts", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({ status: 503, json: { error: "storage_unavailable" } });
      return;
    }
    await route.fulfill({ json: { contract: { ...agreement, id: "00000000-0000-4000-8000-000000000006" } } });
  });

  await exposeUploadedTemplate(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^Done\b/ }).click();
  await page.getByRole("button", { name: "New contract" }).click();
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
});

test("administrator dashboard exposes review queue and database-backed team access", async ({ page }, info) => {
  await page.goto("/?role=admin");
  await expect(page.getByRole("navigation", { name: "Contracts" }).getByRole("button", { name: "Reviews", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Admin", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Admin", exact: true });
  await expect(rail.getByRole("button", { name: "Reviews", exact: true })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Review desk", exact: true })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Review desk", exact: true })).toBeVisible();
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

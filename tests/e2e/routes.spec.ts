import { expect, test, type TestInfo } from "@playwright/test";
import { publicPagePaths } from "../../src/lib/seo/public-pages";

async function completeSlaParagraph(page: import("@playwright/test").Page) {
  await page.getByLabel("Your business name").fill("Northstar Studio");
  await page.getByLabel("The other side’s name").fill("Example Retail Pvt Ltd");
  const activeBlank = page.locator("#sla-blank-answer");
  await activeBlank.fill("Pune");
  await activeBlank.press("Enter");
  await page.locator("#sla-blank-answer").fill("Provide 12 social media posts and 4 reels each month");
  await page.locator("#sla-blank-answer").press("Enter");
  await page.getByRole("button", { name: "Nothing specific", exact: true }).click();
  await page.getByRole("button", { name: "online", exact: true }).click();
  await page.locator("#sla-blank-answer").fill("75000");
  await page.locator("#sla-blank-answer").press("Enter");
  await page.getByRole("button", { name: "30 days", exact: true }).click();
  await page.getByRole("button", { name: "12 months", exact: true }).click();
  await page.getByRole("button", { name: "60 days", exact: true }).click();
}

test("public discovery routes render and appear in crawl directives", async ({ page, request }, testInfo: TestInfo) => {
  for (const path of publicPagePaths()) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("text/html");
    expect(await response.text(), path).toContain('rel="canonical"');
  }

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap: https://nitisara.in/sitemap.xml");

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const sitemapText = await sitemap.text();
  for (const path of publicPagePaths()) expect(sitemapText).toContain(`https://nitisara.in${path}`);

  await page.goto("/contracts");
  await expect(page.getByRole("heading", { name: "Make the terms of the work clear." })).toBeVisible();
  const showcase = page.getByTestId("product-showcase");
  await expect(showcase).toBeVisible();
  await showcase.getByRole("button", { name: /Service Level Agreement/ }).click();
  await expect(showcase.getByRole("heading", { name: "Service Level Agreement" })).toBeVisible();
  await showcase.getByRole("button", { name: "Risk review" }).click();
  await expect(showcase.getByRole("heading", { name: "Your answers drive the risk review." })).toBeVisible();
  await showcase.getByRole("link", { name: /Fill in deal details/ }).click();
  await expect(page).toHaveURL(/\/?\?template=service-level-agreement$/);
  await expect(page.locator('dialog[aria-labelledby="sla-intake-title"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your role", exact: true })).toBeVisible();
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Service Level Agreement" })).toHaveCount(0);
  await page.goto("/contracts");
  await expect(page.getByRole("heading", { name: "Make the terms of the work clear." })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("contracts-library-desktop.png"), fullPage: true });
  await page.getByRole("link", { name: /Business\s+1 templates/ }).click();
  await expect(page).toHaveURL(/\/contracts\/category\/business$/);
  await expect(page.getByRole("heading", { name: "A service agreement for the work you do." })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contracts/service-level-agreement");
  await expect(page.getByRole("heading", { name: "Service Level Agreement template." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("contract-detail-phone.png"), fullPage: true });
  await page.getByRole("link", { name: "Fill in deal details" }).first().click();
  await expect(page).toHaveURL(/\/?\?template=service-level-agreement$/);
  await expect(page.locator('dialog[aria-labelledby="sla-intake-title"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your role", exact: true })).toBeVisible();
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Service Level Agreement" })).toHaveCount(0);

  await page.goto("/faq");
  await expect(page.getByRole("navigation", { name: "Social media" })).toHaveCount(0);
  const firstQuestion = page.locator("details").first();
  await expect(firstQuestion).not.toHaveAttribute("open", "");
  await firstQuestion.locator("summary").click();
  await expect(firstQuestion).toHaveAttribute("open", "");
  await expect(page.getByText("Yes. You can preview the Service Level Agreement and use the guided intake to see a preliminary risk review without signing in. SLA draft generation and email or WhatsApp delivery are not active yet.")).toBeVisible();
});

test("SLA intake combines deal details and eligibility, then generates a PDF with its risks", async ({ page }) => {
  await page.goto("/?template=service-level-agreement");
  const dialog = page.locator('dialog[aria-labelledby="sla-intake-title"]');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your role", exact: true })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Choose the side you’re on" })).toBeVisible();
  await expect(dialog.getByTestId("sla-deal-paragraph")).toBeVisible();
  expect(await dialog.evaluate((root) => {
    const role = root.querySelector("fieldset");
    const paragraph = root.querySelector('[data-testid="sla-deal-paragraph"]');
    return Boolean(role && paragraph && (role.compareDocumentPosition(paragraph) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBe(true);
  await expect(dialog.getByText(/choose your role and fill in the underlined details/i)).toHaveCount(0);
  for (const label of ["Your business name", "The other side’s name"]) {
    const nameInput = dialog.getByLabel(label);
    await expect(nameInput).toHaveAttribute("autocomplete", "organization");
    await expect(nameInput).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(nameInput).toHaveCSS("border-bottom-style", "dashed");
  }
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await completeSlaParagraph(page);
  await expect(page.getByRole("heading", { name: "Match the deal" })).toBeVisible();
  await page.getByLabel("Work category").selectOption("agency");
  await page.getByLabel("Customer type").selectOption("consumer");
  await expect(page.getByText("Advisor review required")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check advisor route" })).toBeEnabled();
  await page.getByRole("button", { name: "Check advisor route" }).click();
  await expect(page.getByRole("heading", { name: "Advisor review required" })).toBeVisible();
  await expect(page.getByText("No draft was created.")).toBeVisible();
  await page.getByRole("button", { name: "Change customer type" }).click();

  await page.getByLabel("Customer type").selectOption("none");
  await expect(page.getByRole("heading", { name: "Deal checks" })).toBeVisible();
  const probe = (question: RegExp) => dialog.getByRole("group", { name: question });
  await probe(/Is your business a partnership firm/).getByRole("button", { name: "Company or LLP" }).click();
  await probe(/Are you registered on Udyam/).getByRole("button", { name: "No", exact: true }).click();
  await probe(/Will you use freelancers/).getByRole("button", { name: "No", exact: true }).click();
  await probe(/Will you handle any of these/).getByRole("button", { name: "None of these" }).click();
  await expect(page.getByRole("button", { name: "Review terms" })).toBeEnabled();
  await page.getByRole("button", { name: "Review terms" }).click();
  await expect(page.getByRole("heading", { name: "Review and generate" })).toBeVisible();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await expect(dialog.getByText("Payment due", { exact: true })).toBeVisible();
  await page.getByLabel("Support hours").fill("Weekdays, 9 am to 6 pm IST");
  await page.getByLabel("Service hours").fill("Weekdays, 9 am to 6 pm IST");
  await page.getByLabel("P1 response time").fill("1 business day");
  await page.getByLabel("P1 resolution time").fill("4 business hours");
  await page.getByLabel("P2 response time").fill("1 business day");
  await page.getByLabel("P2 resolution time").fill("3 business days");
  await dialog.getByText("I’ve reviewed these details and want to use the proposed terms.").click();
  await page.getByRole("button", { name: "Generate PDF and review risks" }).click();
  await expect(page.getByRole("heading", { name: "Your draft and risk review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Risk review", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible();
  await expect(dialog.locator('iframe[title="Generated SLA draft and risk review PDF"]')).toBeVisible();
  await expect(dialog.getByText(/answers (?:aren’t|were not) saved or sent/i)).toHaveCount(0);
  await expect(dialog.getByText(/not legal advice|not lawyer-reviewed/i)).toHaveCount(0);
});

test("public pricing CTA opens the existing plan flow", async ({ page }) => {
  await page.goto("/pricing");
  await page.getByRole("link", { name: "View Pro options" }).click();
  await expect(page).toHaveURL(/\/?\?plans=1$/);
  await expect(page.getByRole("dialog", { name: "Log in to your account" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("cg-sign-in-intent"))).toBe(JSON.stringify("settings:plans"));
});

test("public discovery pages stay within a tablet viewport", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });

  for (const path of publicPagePaths()) {
    await page.goto(path);
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document, `${path} overflows at tablet width`).toBeLessThanOrEqual(widths.viewport);
  }
});

test("how-it-works presents the real preview and readable document artwork", async ({ page, request }) => {
  await page.goto("/how-it-works");
  const showcase = page.getByTestId("product-showcase");
  await expect(showcase).toBeVisible();
  await expect(showcase.getByRole("button", { name: /Service Level Agreement/ })).toHaveAttribute("aria-pressed", "true");
  const artwork = page.getByRole("img", { name: "A printed agreement and fountain pen on a desk" });
  await expect(artwork).toHaveCount(1);
  const image = await request.get("/media/contract-drafting.webp");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/webp");
});

test("local health and billing quote work without connected services", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ ok: true, service: "contractgenerate" });

  const quote = await request.post("/api/v1/billing/quote", {
    data: { cycle: "monthly", code: "" },
    headers: { "Accept-Encoding": "gzip, deflate, br" },
  });
  expect(quote.status()).toBe(200);
  expect(quote.headers()["cache-control"]).toBe("no-store");
  expect(quote.headers()["x-ratelimit-limit"]).toBe("60");
  expect(await quote.json()).toMatchObject({ cycle: "monthly", planKey: "pro", stored: false });
});

test("write and authorization routes deny requests without their required services", async ({ request }) => {
  const providers = await request.get("/api/v1/billing/checkout");
  expect(await providers.json()).toEqual({ providers: [] });
  const cases = [
    { method: "POST", path: "/api/v1/billing/checkout", data: { cycle: "monthly", code: "" }, status: 503, error: "payments_unavailable" },
    { method: "POST", path: "/api/v1/billing/checkout", data: { action: "confirm", id: "2e1e74d7-65e6-4f6c-8537-e6064f51b172" }, status: 503, error: "payments_unavailable" },
    { method: "GET", path: "/api/v1/profile", status: 503, error: "auth_unavailable" },
    { method: "DELETE", path: "/api/v1/profile", data: { confirmation: "DELETE" }, status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/contracts", status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/templates", status: 503, error: "auth_unavailable" },
    { method: "POST", path: "/api/v1/contracts", data: { templateId: "nda" }, status: 503, error: "auth_unavailable" },
    { method: "POST", path: "/api/v1/contracts/file", data: { format: "pdf" }, status: 503, error: "auth_unavailable" },
    { method: "POST", path: "/api/v1/templates", data: { name: "Example" }, status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/billing/checkout?history=1", status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/billing/checkout?receipt=2e1e74d7-65e6-4f6c-8537-e6064f51b172", status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/admin/overview", status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/admin/access", status: 503, error: "auth_unavailable" },
    { method: "PUT", path: "/api/v1/admin/access", data: { admins: [], lawyers: [], revision: "00000000-0000-4000-8000-000000000001" }, status: 503, error: "auth_unavailable" },
    { method: "GET", path: "/api/v1/contracts/review", status: 503, error: "auth_unavailable" },
    { method: "POST", path: "/api/v1/sla-intake", data: {}, status: 400, error: "invalid_body" },
    { method: "GET", path: "/api/cron", status: 401, error: "unauthorized" },
    { method: "POST", path: "/api/v1/email", status: 401, error: "unauthorized" },
    { method: "POST", path: "/api/v1/turnstile/siteverify", data: { token: "token-for-test" }, status: 503, error: "turnstile_unavailable" },
  ];

  for (const { method, path, data, status, error } of cases) {
    await test.step(`${method} ${path} returns ${status}`, async () => {
      const response = await request.fetch(path, { method, data });
      expect(response.status()).toBe(status);
      expect(await response.json()).toEqual({ error });
    });
  }

  const callback = await request.get("/auth/callback", { maxRedirects: 0 });
  expect(callback.status()).toBe(307);
  expect(callback.headers().location).toMatch(/\/\?auth=error$/);
});

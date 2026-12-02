import { expect, test } from "@playwright/test";
import { publicPagePaths } from "../../src/lib/seo/public-pages";

test("public discovery routes render and appear in crawl directives", async ({ page, request }) => {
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

  await page.goto("/");
  await expect(page.locator("#authMain").getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Log in to your account" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator('head link[href*="fonts.googleapis.com"]')).toHaveCount(0);
  const landingFontFamily = await page.locator(".nitisaraLanding").evaluate((element) => getComputedStyle(element).fontFamily);
  expect(landingFontFamily).toContain("Plus Jakarta Sans");
  expect(landingFontFamily).not.toContain("Archivo");
  await page.locator("#contracts").scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { level: 2, name: "From template to PDF, in one flow." })).toBeVisible();
  const governingLaw = page.getByRole("tab", { name: "Show clause 4. Governing law" });
  await governingLaw.click();
  await expect(page.getByRole("button", { name: "Clause: 4. Governing law. Activate for next clause." })).toBeVisible();
  await page.locator("#contracts").scrollIntoViewIfNeeded();
  await expect(page.locator("#demoWindow")).toBeVisible();
  await page.locator("#pricing").scrollIntoViewIfNeeded();
  await expect(page.locator("#pricing").getByRole("heading", { name: /Subscribe to .* pro/ })).toBeVisible();
  await page.locator("#faq").scrollIntoViewIfNeeded();
  await expect(page.locator("#faq").getByRole("heading", { name: /Common Questions/ })).toBeVisible();
  await page.locator("#faq").getByRole("button", { name: /Can I read the full agreement before signing in/ }).click();
  await expect(page.locator("#faq").getByText(/full Service Level Agreement wording is open in the preview above/)).toBeVisible();
  await page.locator("footer").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Privacy Policy" }).last().click();
  const privacy = page.getByRole("dialog", { name: "Privacy Policy" });
  await expect(privacy).toBeVisible();
  await privacy.getByRole("button", { name: "Close policy" }).click();
  await expect(privacy).toBeHidden();

  await page.goto("/contracts/category/business");
  await expect(page).toHaveURL(/\/contracts\/category\/business$/);
  await expect(page.getByRole("heading", { name: "A service agreement for the work you do." })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contracts/service-level-agreement");
  await expect(page.getByRole("heading", { name: "Service Level Agreement template." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Open guided intake" }).first().click();
  await expect(page).toHaveURL(/\/?\?template=service-level-agreement$/);
  await expect(page.locator("#authMain").getByRole("heading", { level: 1, name: "Log in to your account" })).toBeVisible();
  await expect(page.locator("#authMain .sub")).toHaveText("Log in to draft this agreement.");
  await expect(page.locator("#authMain .sub2")).toHaveText("Nothing is generated until your account is open.");
  const intake = page.locator('dialog[aria-labelledby="sla-intake-title"]');
  await expect(intake).toBeVisible();
  await expect(intake.getByRole("heading", { name: "Deal details" })).toBeVisible();
  await expect(intake.getByRole("heading", { name: "Your draft", exact: true })).toHaveCount(0);
});

test("a template deep link opens the public intake without generating a preview", async ({ page }) => {
  await page.goto("/?template=service-level-agreement");
  const intake = page.locator('dialog[aria-labelledby="sla-intake-title"]');
  await expect(intake).toBeVisible();
  await expect(intake.getByRole("heading", { name: "Deal details" })).toBeVisible();
  await expect(intake.getByRole("heading", { name: "Your draft", exact: true })).toHaveCount(0);
  await expect(intake.getByRole("button", { name: /Generate preview/i })).toHaveCount(0);
});

test("an unknown template query does not open a public intake", async ({ page }) => {
  await page.goto("/?template=not-a-built-in-template&deal=untrusted");
  await expect(page.locator("#authMain").getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await expect(page.locator('dialog[aria-labelledby="sla-intake-title"]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your draft", exact: true })).toHaveCount(0);
});

test("public pricing CTA opens the existing plan flow", async ({ page }) => {
  await page.goto("/");
  await page.locator("#pricing").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Upgrade to pro", exact: true }).click();
  await expect(page.locator('[data-plan="Pro · Monthly"]')).toHaveClass(/selected/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("cg-sign-in-intent"))).toBe(JSON.stringify("settings:plans"));
});

test("landing sections show designed skeletons until they approach the viewport", async ({ page }) => {
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer).toHaveAttribute("data-scroll-state", "pending");
  await expect(footer.locator(".nitisara-scroll-skeleton-footer")).toBeVisible();

  const faq = page.locator("#faq");
  await expect(faq).toHaveAttribute("data-scroll-state", "pending");
  await expect(faq.locator(".nitisara-scroll-skeleton-faq")).toBeVisible();
  await expect(faq.getByRole("heading", { name: /Common Questions/ })).toBeHidden();

  await faq.scrollIntoViewIfNeeded();
  await expect(faq).toHaveAttribute("data-scroll-state", "ready");
  await expect(faq.getByRole("heading", { name: /Common Questions/ })).toBeVisible();

  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toHaveAttribute("data-scroll-state", "ready");
  await expect(footer.getByRole("button", { name: "Privacy Policy" }).first()).toBeVisible();
});

test("landing navigation closes when returning to signup and uses a short active underline", async ({ page }) => {
  await page.goto("/");
  await page.locator("#contracts").scrollIntoViewIfNeeded();

  const menu = page.locator("#menuPill");
  const contractsLink = page.locator('#menuLinks a[href="#contracts"]');
  await expect(contractsLink).toHaveClass(/active/);
  await menu.getByRole("button", { name: "Open menu" }).click();
  await expect(menu.locator(".menu-links")).toBeVisible();
  await expect.poll(() => page.locator("#menuInk").evaluate((ink) => (ink as HTMLElement).style.width)).toBe("18px");
  await expect(page.locator("#menuInk")).toHaveCSS("height", "2px");

  const signup = menu.getByRole("button", { name: "Sign up" });
  await expect(signup).toBeVisible();
  await signup.click();
  await expect(menu).not.toHaveClass(/open/);
  await expect(contractsLink).not.toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("landing clause carousel keeps its focus ring and pauses for keyboard focus", async ({ page }) => {
  await page.goto("/");
  const stage = page.locator("#stage");
  let stageFocused = false;
  for (let index = 0; index < 40 && !stageFocused; index += 1) {
    await page.keyboard.press("Tab");
    stageFocused = await stage.evaluate((element) => document.activeElement === element);
  }
  expect(stageFocused).toBe(true);
  await expect(stage).toHaveCSS("outline-style", "solid");
  const activeClause = page.locator('#stage .doc-card[role="button"]');
  const activeLabel = await activeClause.getAttribute("aria-label");
  await page.mouse.move(1, 1);
  await page.waitForTimeout(5500);
  await expect(activeClause).toHaveAttribute("aria-label", activeLabel ?? "");
});

test("landing demo cancels an unfinished generation when the user goes back", async ({ page }) => {
  await page.goto("/");
  const landing = page.locator(".nitisaraLanding");
  await expect(landing).toHaveAttribute("data-scroll-ready", "true");
  const contracts = page.locator("#contracts");
  await expect(contracts).toHaveAttribute("data-scroll-state", "pending");
  await contracts.scrollIntoViewIfNeeded();
  await expect(contracts).toHaveAttribute("data-scroll-state", "ready");
  await page.getByRole("button", { name: "Pause the demo" }).click();
  await page.locator("#demoFillBtn").click();
  await page.locator("#demoGenBtn").click();

  const intake = page.locator('.demo-view[data-view="1"]');
  const result = page.locator('.demo-view[data-view="3"]');
  await expect(page.locator('.demo-view[data-view="2"]')).toHaveClass(/\bon\b/);
  await page.locator("#demoBack").click();
  await expect(intake).toHaveClass(/\bon\b/);
  await page.waitForTimeout(2800);
  await expect(intake).toHaveClass(/\bon\b/);
  await expect(result).not.toHaveClass(/\bon\b/);
});

test("public product routes remain independently addressable", async ({ request }) => {
  for (const path of ["/contracts", "/how-it-works", "/pricing", "/faq"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain("text/html");
    expect(await response.text(), path).toContain('rel="canonical"');
  }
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
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "How it works" })).toHaveAttribute("aria-current", "page");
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

test("a guest can generate a populated local SLA PDF from the deal answers", async ({ request, baseURL }) => {
  const intake = {
    preChat: { role: "provider", userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
    answers: {
      user_city: { raw: "Pune", method: "typed" },
      service_description: { raw: "Provide 12 social media posts and 4 reels each month", method: "typed" },
      exclusions: { raw: "Advertising spend", method: "typed" },
      onsite: { raw: "online", method: "chip" },
      fee_amount: { raw: "75000", method: "typed" },
      fee_unit: { raw: "month", method: "chip" },
      payment_days: { raw: "30 days", method: "chip" },
      initial_term_months: { raw: "12 months", method: "chip" },
      termination_notice_days: { raw: "60 days", method: "chip" },
    },
    category: "agency",
    customerType: "none",
    quickTaps: { P1: "proprietorship", P3: "no", P9b: false, D1: ["none"], P7: false },
    standardTerms: { billing: "Monthly, after each month", courtCity: "Pune", support: "Email and phone" },
    draftTerms: { serviceHours: "24 hours a day, every day" },
    milestonesPerYear: null,
    confirmedScope: true,
    acceptedStandards: true,
  };
  const response = await request.post("/api/v1/sla-intake", {
    headers: { "sec-fetch-site": "same-origin", origin: baseURL ?? "http://127.0.0.1:3141" },
    data: intake,
  });

  expect(response.status()).toBe(200);
  const result = await response.json() as { draftSections: { h: string; p: string }[]; draftPdfBase64: string };
  expect(result.draftSections.map(({ p }) => p).join(" ")).toContain("Northstar Studio");
  expect(result.draftSections.map(({ p }) => p).join(" ")).toContain("Advertising spend");
  expect(result.draftSections.map(({ p }) => p).join(" ")).toContain("The Services  ·  24 hours a day, every day");
  const pdf = Buffer.from(result.draftPdfBase64, "base64").toString("latin1");
  expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
  expect(pdf).toContain("Northstar Studio");
  expect(pdf).toContain("Example Retail Pvt Ltd");
  expect(pdf).toContain("INR 75,000 per month");
  expect(pdf).not.toMatch(/support is available|uptime commitment|reply within|fix within/i);

  const advisorResponse = await request.post("/api/v1/sla-intake", {
    headers: { "sec-fetch-site": "same-origin", origin: baseURL ?? "http://127.0.0.1:3141" },
    data: { ...intake, customerType: "bank_nbfc", draftTerms: undefined },
  });
  expect(advisorResponse.status()).toBe(200);
  const advisorResult = await advisorResponse.json() as { reviewRequired: boolean; freeThree: unknown[]; otherRisks: unknown[]; draftSections?: unknown; draftPdfBase64?: unknown };
  expect(advisorResult).toMatchObject({ reviewRequired: true, freeThree: [], otherRisks: [] });
  expect(advisorResult).not.toHaveProperty("draftSections");
  expect(advisorResult).not.toHaveProperty("draftPdfBase64");
});

test("write and authorization routes deny requests without their required services", async ({ request }) => {
  const providers = await request.get("/api/v1/billing/checkout");
  expect(providers.status()).toBe(403);
  expect(await providers.json()).toEqual({ error: "internal_only" });
  const cases = [
    { method: "POST", path: "/api/v1/billing/checkout", data: { cycle: "monthly", code: "" }, status: 403, error: "internal_only" },
    { method: "POST", path: "/api/v1/billing/checkout", data: { action: "confirm", id: "2e1e74d7-65e6-4f6c-8537-e6064f51b172" }, status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/profile", status: 403, error: "internal_only" },
    { method: "DELETE", path: "/api/v1/profile", data: { confirmation: "DELETE" }, status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/contracts", status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/templates", status: 403, error: "internal_only" },
    { method: "POST", path: "/api/v1/contracts", data: { templateId: "nda" }, status: 403, error: "internal_only" },
    { method: "POST", path: "/api/v1/contracts/file", data: { format: "pdf" }, status: 403, error: "internal_only" },
    { method: "POST", path: "/api/v1/templates", data: { name: "Example" }, status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/billing/checkout?history=1", status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/billing/checkout?receipt=2e1e74d7-65e6-4f6c-8537-e6064f51b172", status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/admin/overview", status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/admin/access", status: 403, error: "internal_only" },
    { method: "PUT", path: "/api/v1/admin/access", data: { admins: [], lawyers: [], revision: "00000000-0000-4000-8000-000000000001" }, status: 403, error: "internal_only" },
    { method: "GET", path: "/api/v1/contracts/review", status: 403, error: "internal_only" },
    { method: "POST", path: "/api/v1/sla-intake", data: {}, status: 403, error: "internal_only" },
    { method: "GET", path: "/api/cron", status: 401, error: "unauthorized" },
    { method: "POST", path: "/api/v1/email", status: 401, error: "unauthorized" },
    { method: "POST", path: "/api/v1/turnstile/siteverify", data: { token: "token-for-test" }, status: 403, error: "internal_only" },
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

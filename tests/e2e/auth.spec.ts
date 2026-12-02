import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("landing and signup use text skeletons and the country picker advances to mobile input", async ({ page }) => {
  await page.goto("/");
  const bootStatus = page.locator(".boot-loader-auth");
  await expect(bootStatus).toContainText("Loading sign-in options");
  await expect(bootStatus.locator(".boot-loader-skeleton i")).toHaveCount(2);
  await expect(bootStatus).not.toContainText("Service Level Agreement");
  await expect(page.locator("#authMain")).not.toContainText("Service Level Agreement");

  const emailInput = page.getByLabel("Email address");
  const emailMetrics = () => emailInput.evaluate((input) => {
    const style = window.getComputedStyle(input);
    return {
      height: input.getBoundingClientRect().height,
      borderRadius: style.borderRadius,
      fontSize: style.fontSize,
    };
  });
  const emailBeforeFocus = await emailMetrics();
  await emailInput.focus();
  expect(await emailMetrics()).toEqual(emailBeforeFocus);
  expect(emailBeforeFocus).toMatchObject({ borderRadius: "999px", fontSize: "16px" });

  await page.getByRole("button", { name: "Use a mobile number" }).click();
  const phone = page.locator('form[data-pane="methods"]');
  await expect(phone).toHaveAttribute("data-contact-method", "phone");
  await expect(phone.getByRole("heading", { name: "Verify your mobile" })).toHaveCount(0);
  await expect(phone.getByLabel("Email address")).toHaveCount(0);
  await expect(phone.getByLabel("Mobile number")).toBeFocused();
  await phone.locator("summary").click();
  const menuStyle = await phone.getByTestId("country-menu").evaluate((menu) => {
    const style = window.getComputedStyle(menu);
    return { background: style.backgroundColor, borderRadius: style.borderRadius };
  });
  expect(menuStyle).toMatchObject({ background: "rgb(255, 255, 255)", borderRadius: "20px" });
  await phone.getByRole("searchbox", { name: "Search countries" }).fill("United States");
  const unitedStates = phone.getByRole("button", { name: /United States.*\+1/ });
  await unitedStates.click();
  await expect(phone.locator("details")).not.toHaveAttribute("open", "");
  await expect(phone.getByLabel("Mobile number")).toBeFocused();
  const underlineWidth = await phone.locator('details button[aria-current="true"] b')
    .evaluate((code) => window.getComputedStyle(code, "::after").width);
  expect(underlineWidth).toBe("14px");
  const countryFieldHeight = await phone.locator("summary").evaluate((summary) => summary.getBoundingClientRect().height);
  const mobileFieldHeight = await phone.getByLabel("Mobile number").evaluate((input) => input.getBoundingClientRect().height);
  const phoneControlHeight = await phone.getByTestId("phone-control").evaluate((field) => field.getBoundingClientRect().height);
  expect(phoneControlHeight).toBe(56);
  expect(countryFieldHeight).toBe(54);
  expect(mobileFieldHeight).toBeCloseTo(countryFieldHeight, 2);
  await phone.getByRole("button", { name: "Use email instead" }).click();
  await expect(phone).toHaveAttribute("data-contact-method", "email");
  await expect(phone.getByLabel("Email address")).toBeFocused();
  await expect(phone.getByLabel("Mobile number")).toHaveCount(0);
});

test("sign-in sits on the page when Supabase is unavailable", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".guest-account")).toHaveCount(0);
  await expect(page.locator("#profile-menu")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue as guest" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close sign in" })).toHaveCount(0);
  await expect(page.locator('script[src*="challenges.cloudflare.com"]')).toHaveCount(0);
  await expect(page.locator("#authMain").getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
  await page.locator("#contracts").scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { level: 2, name: "From template to PDF, in one flow." })).toBeVisible();
  const governingLaw = page.getByRole("tab", { name: "Show clause 4. Governing law" });
  await governingLaw.click();
  await expect(page.getByRole("button", { name: "Clause: 4. Governing law. Activate for next clause." })).toBeVisible();
  await page.locator("#pricing").scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { name: /Subscribe to .* pro/ })).toBeVisible();
  await page.locator("#faq").scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { name: /Common Questions/ })).toBeVisible();
  const footer = page.locator("footer");
  await footer.scrollIntoViewIfNeeded();
  await footer.getByRole("button", { name: "Privacy Policy" }).first().click();
  const policy = page.getByRole("dialog", { name: "Privacy Policy" });
  await expect(policy).toBeVisible();
  await policy.getByRole("button", { name: "Cookie Policy" }).click();
  const cookiePolicy = page.getByRole("dialog", { name: "Cookie Policy" });
  await expect(cookiePolicy.getByRole("heading", { name: "Cookie Policy" })).toBeVisible();
  await cookiePolicy.getByRole("button", { name: "Close policy" }).click();
  await expect(cookiePolicy).toBeHidden();

  const signIn = page.locator("form", { has: page.getByRole("heading", { name: "Log in to your account" }) });
  await expect(signIn).toBeVisible();
  await signIn.getByRole("button", { name: "Continue with Google" }).click();
  await expect(signIn.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");
  await expect(signIn.getByRole("status")).toHaveCount(0);
  await expect(signIn.getByLabel("Email address")).toBeVisible();

  await signIn.getByLabel("Email address").fill("guest@example.invalid");
  await signIn.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(signIn.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");
  await expect(signIn.getByRole("status")).toHaveCount(0);
  await signIn.getByRole("button", { name: "Use a mobile number" }).click();

  const phone = signIn;
  await expect(phone.getByLabel("Mobile number")).toBeFocused();
  await phone.locator("summary").click();
  await phone.getByRole("searchbox", { name: "Search countries" }).fill("United States");
  await phone.getByRole("button", { name: /United States.*\+1/ }).click();
  await phone.getByLabel("Mobile number").fill("2025550100");
  await phone.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(phone.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");
  await phone.getByRole("button", { name: "Use email instead" }).click();
  await expect(signIn.getByLabel("Email address")).toBeFocused();
  await expect(signIn.getByLabel("Email address")).toHaveValue("guest@example.invalid");
  await expect(page.getByRole("heading", { name: "Describe the deal.", exact: true })).toHaveCount(0);
  await expect(page.locator('dialog[aria-labelledby="sla-intake-title"]')).toHaveCount(0);
});

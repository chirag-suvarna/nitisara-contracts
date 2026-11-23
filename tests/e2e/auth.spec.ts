import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("sign-in remains dismissible when Supabase is unavailable", async ({ page }) => {
  await page.goto("/");
  const profileAvatar = page.getByRole("button", { name: "Log in from profile avatar" });
  await expect(page.locator(".guest-account")).toHaveCount(0);
  await expect(page.locator("#profile-menu")).toHaveCount(0);
  await profileAvatar.focus();
  await page.keyboard.press("Enter");

  const signIn = page.getByRole("dialog", { name: "Log in to your account" });
  await expect(signIn.getByRole("heading")).toBeFocused();
  await expect(signIn.getByRole("button", { name: "Continue as guest" })).toHaveCount(0);
  await expect(page.locator('script[src*="challenges.cloudflare.com"]')).toHaveCount(0);
  await signIn.getByRole("button", { name: "Continue with Google" }).click();
  await expect(signIn.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");

  await signIn.getByLabel("Email address").fill("guest@example.invalid");
  await signIn.getByRole("button", { name: "Email me a code" }).click();
  await expect(signIn.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");
  await signIn.getByRole("button", { name: "Use a mobile number" }).click();

  const phone = page.getByRole("dialog", { name: "Verify your mobile" });
  await expect(phone.getByLabel("Mobile number")).toBeFocused();
  await phone.locator("summary").click();
  await phone.getByRole("searchbox", { name: "Search countries" }).fill("United States");
  await phone.getByRole("button", { name: /United States.*\+1/ }).click();
  await phone.getByLabel("Mobile number").fill("2025550100");
  await phone.getByRole("button", { name: "Text me a code" }).click();
  await expect(phone.getByRole("alert")).toHaveText("Sign-in is unavailable right now.");
  await phone.getByRole("button", { name: "Back", exact: true }).click();
  await expect(signIn.getByRole("heading")).toBeFocused();
  await signIn.getByRole("button", { name: "Close sign in" }).click();

  await expect(signIn).toBeHidden();
  await expect(page.getByRole("heading", { name: "Describe the deal. See the agreement take shape." })).toBeVisible();
  await expect(profileAvatar).toBeFocused();
  await expect(page.locator("#profile-menu")).toHaveCount(0);

  await page.keyboard.press("Enter");
  await expect(signIn).toBeVisible();
  await expect(signIn.getByLabel("Email address")).toHaveValue("");
  await signIn.getByRole("button", { name: "Use a mobile number" }).click();
  await expect(phone.getByLabel("Mobile number")).toHaveValue("");
  await expect(phone.locator("summary")).toHaveAccessibleName(/India, \+91/);
});

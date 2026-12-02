import { expect, test } from "@playwright/test";

test("guest question template previews the source wording without saving or generating", async ({ page }) => {
  const name = "Delivery Agreement";
  const intro = "The registered office is in Mumbai. Delivery takes place in Mumbai.";
  const start = intro.lastIndexOf("Mumbai");
  await page.addInitScript((template) => {
    sessionStorage.setItem("cg-guest-templates", JSON.stringify([template]));
  }, {
    id: "guest-delivery",
    name,
    intro,
    clauses: ["Notify both parties before delivery."],
    createdAt: "2026-11-16T00:00:00Z",
    fields: [{
      id: "delivery-city", para: 0, text: "Mumbai", start, end: start + 6,
      question: "Where should delivery take place?", type: "dropdown", options: ["Delhi", "Pune"], required: true,
    }],
    settings: { cat: "Business", pa: "Supplier", pb: "Customer", amt: "Delivery amount", extra: "Goods supplied" },
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Log in to your account" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search contract templates" })).toHaveCount(0);
  await expect(page.getByRole("article").filter({ hasText: name })).toHaveCount(0);
  await expect(page.locator('dialog[aria-labelledby="sla-intake-title"]')).toHaveCount(0);
});

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

async function loadHandoverPrototype(page: Page) {
  const file = resolve(process.cwd(), "handover/prototype/intake-prototype.html");
  const html = (await readFile(file, "utf8")).replace(/<link\b[^>]*>/gi, "");
  await page.setContent(html);
}

async function loadBuildpackPrototype(page: Page, withMilestonePreset = false, withDecimalPreset = false, withReviewPresets = false, withLocationPresets = false) {
  const file = resolve(process.cwd(), "buildpack/src/prototype_template.html");
  let html = (await readFile(file, "utf8"))
    .replace(/<link\b[^>]*>/gi, "")
    .replace("/*ENTRIES*/", `const ENTRIES = ${JSON.stringify([
      {
        id: "RL2-03",
        title: "Personal liability",
        severity: "Serious",
        cs: "A sample risk entry for this prototype scenario.",
        law: "",
        limits: "",
        fix: "",
        fires: "provider is a proprietor or partnership",
      },
    ])};`);
  if (withMilestonePreset) {
    html = html
      .replace(
        '<span>Try a sample deal:</span>',
        '<span>Try a sample deal:</span><button data-preset="milestoneReview">Milestone test</button>',
      )
      .replace(
        "function runPreset(key){",
        'PRESETS.milestoneReview=Object.assign({},PRESETS.agency,{feeUnit:"milestone",feeAmount:10000,milestonesPerYear:3,billing:"quarterly|after the period"});\nfunction runPreset(key){',
      );
  }
  if (withDecimalPreset) {
    html = html
      .replace(
        '<span>Try a sample deal:</span>',
        '<span>Try a sample deal:</span><button data-preset="decimalFeeReview">Paise test</button>',
      )
      .replace(
        "function runPreset(key){",
        'PRESETS.decimalFeeReview=Object.assign({},PRESETS.agency,{feeAmount:75000.57});\nfunction runPreset(key){',
      );
  }
  if (withReviewPresets) {
    html = html
      .replace(
        '<span>Try a sample deal:</span>',
        '<span>Try a sample deal:</span><button data-preset="quarterlyBatch">Quarterly batch</button><button data-preset="paymentCap">Payment cap</button><button data-preset="largePaise">Large paise</button>',
      )
      .replace(
        "function runPreset(key){",
        'PRESETS.quarterlyBatch=Object.assign({},PRESETS.agency,{feeUnit:"milestone",feeAmount:50000,milestonesPerYear:12,billing:"quarterly|after the period"});\nPRESETS.paymentCap=Object.assign({},PRESETS.agency,{paymentDays:60,msme:"yes",billing:"monthly|after the period"});\nPRESETS.largePaise=Object.assign({},PRESETS.agency,{feeAmount:90071992547409.9,feeAmountPaise:9007199254740990});\nfunction runPreset(key){',
      );
  }
  if (withLocationPresets) {
    html = html
      .replace(
        '<span>Try a sample deal:</span>',
        '<span>Try a sample deal:</span><button data-preset="customerLocation">Customer premises</button><button data-preset="providerLocation">Provider premises</button><button data-preset="remoteLocation">Remote</button><button data-preset="hybridLocation">Hybrid</button>',
      )
      .replace(
        "function runPreset(key){",
        'PRESETS.customerLocation=Object.assign({},PRESETS.agency,{serviceLocation:"customer_premises"});\nPRESETS.providerLocation=Object.assign({},PRESETS.agency,{serviceLocation:"provider_premises"});\nPRESETS.remoteLocation=Object.assign({},PRESETS.agency,{serviceLocation:"remote"});\nPRESETS.hybridLocation=Object.assign({},PRESETS.agency,{serviceLocation:"hybrid"});\nfunction runPreset(key){',
      );
  }
  await page.setContent(html);
}

async function fillField(page: Page, value: string) {
  const field = page.locator("#dockin input, #dockin textarea").first();
  await expect(field).toBeVisible();
  await field.fill(value);
  await page.locator("#dockin").getByRole("button", { name: "Done" }).click();
}

async function completeDealDetails(page: Page, work: string) {
  await fillField(page, "Mumbai");
  await fillField(page, work);
  await page.locator("#dockin").getByRole("button", { name: "Nothing specific" }).click();
  await page.locator("#dockin").getByRole("button", { name: "at their premises" }).click();
  await fillField(page, "75000");
  await page.locator("#dockin").getByRole("button", { name: "within 30 days of invoice" }).click();
  await fillField(page, "2 years");
  await fillField(page, "2 weeks' notice");
}

test("handover prototype parses years and weeks in the deal summary", async ({ page }) => {
  await loadHandoverPrototype(page);
  await completeDealDetails(page, "Design 12 monthly social media posts");

  const tiles = page.locator("#done .tile");
  await expect(tiles.nth(0)).toContainText("₹9,00,000");
  await expect(tiles.nth(1)).toContainText("₹18,00,000");
  await expect(tiles.nth(2)).toContainText("₹35,000");
});

test("handover prototype reclassifies edited work and removes stale category questions", async ({ page }) => {
  await loadHandoverPrototype(page);
  await completeDealDetails(page, "Design 12 monthly social media posts");
  await page.locator("#done").getByRole("button", { name: "Continue" }).click();

  const flow = page.locator("#flow");
  await flow.getByRole("button", { name: "I own it myself" }).click();
  await flow.locator(".rowq").filter({ hasText: "registered on Udyam" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "No", exact: true }).click();
  await flow.locator(".rowq").filter({ hasText: "freelancers or sub-contractors" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "No", exact: true }).click();
  await flow.locator(".rowq").filter({ hasText: "personal data" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "None", exact: true }).click();
  await flow.getByRole("button", { name: "See your draft terms" }).click();
  await flow.getByRole("button", { name: "Change a blank" }).click();

  await page.locator("#para").getByRole("button", { name: /^What will you do for them\?/ }).click();
  await expect(page.locator("#dock")).toBeVisible();
  await expect(page.locator("#flow")).toBeEmpty();
  await fillField(page, "Clean 40 rooms and deploy 12 security guards in three shifts");
  await page.locator("#done").getByRole("button", { name: "Continue" }).click();

  await expect(flow).toContainText("Has the customer asked for a deposit or bank guarantee?");
  await expect(flow).not.toContainText("freelancers or sub-contractors");
  await expect(flow).not.toContainText("personal data");
});

test("handover prototype uses a local clarification and sends no user text to an external service", async ({ page }) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("about:")) externalRequests.push(request.url());
  });
  await loadHandoverPrototype(page);
  await completeDealDetails(page, "Design");
  await page.locator("#done").getByRole("button", { name: "Continue" }).click();

  const flow = page.locator("#flow");
  await expect(flow.getByRole("heading", { name: "One quick thing" })).toBeVisible();
  await expect(flow.locator("textarea")).toBeEnabled();
  await expect(flow).toContainText("how many will there be, or how often?");
  await flow.locator("textarea").fill("12 posts every month");
  await flow.getByRole("button", { name: "Add this" }).click();
  await flow.getByRole("button", { name: "I own it myself" }).click();
  await flow.locator(".rowq").filter({ hasText: "registered on Udyam" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "No", exact: true }).click();
  await flow.locator(".rowq").filter({ hasText: "freelancers or sub-contractors" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "No", exact: true }).click();
  await flow.locator(".rowq").filter({ hasText: "personal data" })
    .locator("xpath=following-sibling::div[contains(@class, 'chips')][1]")
    .getByRole("button", { name: "None", exact: true }).click();
  await flow.getByRole("button", { name: "See your draft terms" }).click();
  await flow.getByLabel("This is the work and these are the terms I stated.").check();
  await flow.getByLabel("I accept the suggested standard terms for now.").check();
  await flow.locator("input[type='email']").fill("tester@example.invalid");
  await flow.locator("input[type='tel']").fill("9000000000");
  await flow.getByRole("button", { name: "Approve and send me the Basic Contract" }).click();
  await expect(flow.getByRole("heading", { name: "Your three biggest risks" })).toBeVisible();
  await flow.getByRole("button", { name: "Show test log" }).click();
  const log = JSON.parse(await flow.locator("pre").innerText()) as {
    flow: { clarify: { source: string; question: string; answer: string; answered: boolean } };
  };
  expect(log.flow.clarify.source).toBe("code");
  expect(log.flow.clarify.question).toContain("how many will there be, or how often?");
  expect(log.flow.clarify.answer).toBe("12 posts every month");
  expect(log.flow.clarify.answered).toBe(true);
  expect(externalRequests).toEqual([]);
});

test("handover asks for an explicit annual milestone count before risk questions", async ({ page }) => {
  await loadHandoverPrototype(page);
  await completeDealDetails(page, "Design 12 monthly social media posts");
  await page.locator("#para").getByRole("button", { name: /Per what\?/ }).click();
  await page.locator("#dockin").getByRole("button", { name: "milestone", exact: true }).click();
  await page.locator("#done").getByRole("button", { name: "Continue" }).click();

  const count = page.locator("#flow input[aria-label='Expected milestones per year']");
  await expect(count).toBeVisible();
  await expect(count).toHaveAttribute("min", "1");
  await expect(count).toHaveAttribute("max", "52");
  await expect(page.locator("#flow")).toContainText("How many service milestones do you expect in a year?");
  await page.locator("#flow input").fill("3");
  await page.locator("#flow").getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#flow")).toContainText("A few quick taps");
});

test("handover exposure follows invoice cadence and per-milestone billing uses the annual count", async ({ page }) => {
  await loadHandoverPrototype(page);
  const exposures = await page.evaluate(() => {
    const engineWindow = window as unknown as {
      NS_ENGINE: { evaluate: (answers: Record<string, unknown>) => { facts: { credit_exposure: number; payment_days: number } } };
    };
    const answers = {
      role: "provider",
      category: "agency",
      user_name: "Example Studio",
      other_name: "Example Customer",
      user_city: "Mumbai",
      court_city: "Mumbai",
      fee_amount: 10_000,
      fee_unit: "milestone",
      milestones_per_year: 3,
      billing_timing: "after_period",
      payment_days: 30,
      initial_term_months: 12,
      termination_notice_days: 60,
      sensitive_categories: [],
    };
    const evaluate = (billing_frequency: string, billing_timing = "after_period") => engineWindow.NS_ENGINE.evaluate({
      ...answers,
      billing_frequency,
      billing_timing,
    }).facts.credit_exposure;
    const msme = engineWindow.NS_ENGINE.evaluate({
      ...answers,
      fee_amount: 75_000,
      fee_unit: "month",
      payment_days: 60,
      provider_msme: "yes",
    }).facts;
    const nonMsme = engineWindow.NS_ENGINE.evaluate({
      ...answers,
      fee_amount: 75_000,
      fee_unit: "month",
      payment_days: 60,
      provider_msme: "no",
    }).facts;
    return {
      quarterly: evaluate("quarterly"),
      monthly: evaluate("monthly"),
      perMilestone: evaluate("monthly", "on_milestone"),
      msmePaymentDays: msme.payment_days,
      msmeCreditExposure: msme.credit_exposure,
      nonMsmePaymentDays: nonMsme.payment_days,
      nonMsmeCreditExposure: nonMsme.credit_exposure,
    };
  });

  expect(exposures.quarterly).toBeCloseTo(2_500 * (3 + 37 / 30), 6);
  expect(exposures.monthly).toBeCloseTo(2_500 * (1 + 37 / 30), 6);
  expect(exposures.perMilestone).toBeCloseTo(2_500 * (4 + 37 / 30), 6);
  expect(exposures.msmePaymentDays).toBe(45);
  expect(exposures.msmeCreditExposure).toBe(205_000);
  expect(exposures.nonMsmePaymentDays).toBe(60);
  expect(exposures.nonMsmeCreditExposure).toBe(242_500);
});

test("buildpack prototype displays delivery location and an explicit uptime state", async ({ page }) => {
  await loadBuildpackPrototype(page);
  await page.getByRole("button", { name: "Agency, proprietor (provider)" }).click();
  await page.getByRole("button", { name: "Free draft" }).click();

  const draft = page.locator("#view");
  await expect(draft).toContainText("The Services are delivered remotely");
  await expect(draft).toContainText("Uptime commitment");
  await expect(draft).toContainText("No commitment");
});

test("buildpack prototype renders every supported delivery location", async ({ page }) => {
  await loadBuildpackPrototype(page, false, false, false, true);
  const locations = [
    ["Customer premises", "at the Customer's premises"],
    ["Provider premises", "at the Service Provider's premises"],
    ["Remote", "remotely"],
    ["Hybrid", "partly at the Customer's premises and partly remotely"],
  ] as const;

  for (const [preset, renderedLocation] of locations) {
    await page.getByRole("button", { name: preset, exact: true }).click();
    await page.getByRole("button", { name: "Free draft", exact: true }).click();
    await expect(page.locator("#view")).toContainText(`The Services are delivered ${renderedLocation}`);
  }
});

test("buildpack prototype uses the entered milestone count in annual value and fee wording", async ({ page }) => {
  await loadBuildpackPrototype(page, true);
  await page.getByRole("button", { name: "Milestone test" }).click();
  await page.getByRole("button", { name: "Free draft" }).click();
  await expect(page.locator("#view")).toContainText("per milestone (expected 3 milestones per year)");

  await page.getByRole("button", { name: "Behind the scenes" }).click();
  await expect(page.locator("#view")).toContainText('"annual_fee": 30000');
  await expect(page.locator("#view")).toContainText('"credit_exposure": 13083');
});

test("buildpack exposure includes grouped quarterly milestones and the effective MSME payment window", async ({ page }) => {
  await loadBuildpackPrototype(page, false, false, true);
  await page.getByRole("button", { name: "Quarterly batch" }).click();
  await page.getByRole("button", { name: "Free draft" }).click();
  await page.getByRole("button", { name: "Behind the scenes" }).click();
  await expect(page.locator("#view")).toContainText('"annual_fee": 600000');
  await expect(page.locator("#view")).toContainText('"credit_exposure": 211667');

  await page.getByRole("button", { name: "Payment cap" }).click();
  await page.getByRole("button", { name: "Free draft" }).click();
  await expect(page.locator("#view")).toContainText("pay each invoice within 45 days");
  await page.getByRole("button", { name: "Behind the scenes" }).click();
  await expect(page.locator("#view")).toContainText('"payment_days": 45');
  await expect(page.locator("#view")).toContainText('"payment_days_selected": 60');
  await expect(page.locator("#view")).toContainText('"credit_exposure": 205000');

  await page.getByRole("button", { name: "Large paise" }).click();
  await page.getByRole("button", { name: "Free draft" }).click();
  await expect(page.locator("#view")).toContainText("INR 9,00,71,99,25,47,409.90 per month");
  await expect(page.locator("#view")).not.toContainText("9,00,71,99,25,47,409.91");
});

test("buildpack keyboard focus moves to the next chip group", async ({ page }) => {
  await loadBuildpackPrototype(page);
  const sendText = async (value: string) => {
    await page.locator("#input input, #input textarea").first().fill(value);
    await page.locator("#input button[type='submit']").click();
  };
  await page.getByRole("button", { name: "Providing it" }).click();
  await sendText("Pixel Lane Studio");
  await sendText("Example Customer Limited");
  await sendText("hello@example.invalid");
  await page.getByRole("button", { name: "Marketing or creative agency", exact: true }).click();
  await sendText("Social media posts and campaign reports");
  await sendText("Travel and ad spend");
  await page.locator("#input input[type='date']").fill("2026-12-01");
  await page.locator("#input button[type='submit']").click();
  await page.getByRole("button", { name: "12 months" }).click();
  await sendText("50000");
  await page.getByRole("button", { name: "Per month" }).click();
  await expect(page.getByRole("button", { name: "Monthly, after the period" })).toBeFocused();
});

test("buildpack date default uses the local calendar date", async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: "Asia/Kolkata" });
  try {
    const page = await context.newPage();
    await page.clock.install({ time: new Date("2026-12-01T20:00:00.000Z") });
    await loadBuildpackPrototype(page);
    const sendText = async (value: string) => {
      await page.locator("#input input, #input textarea").first().fill(value);
      await page.locator("#input button[type='submit']").click();
    };
    await page.getByRole("button", { name: "Providing it" }).click();
    await sendText("Pixel Lane Studio");
    await sendText("Example Customer Limited");
    await sendText("hello@example.invalid");
    await page.getByRole("button", { name: "Marketing or creative agency", exact: true }).click();
    await sendText("Social media posts and campaign reports");
    await sendText("Travel and ad spend");
    await expect(page.locator("#input input[type='date']")).toHaveValue("2026-12-02");
  } finally {
    await context.close();
  }
});

test("buildpack prototype preserves paise and date-only dates in a negative UTC offset", async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: "America/Los_Angeles" });
  try {
    const page = await context.newPage();
    await loadBuildpackPrototype(page, false, true);
    await page.getByRole("button", { name: "Paise test" }).click();
    await page.getByRole("button", { name: "Free draft" }).click();

    const draft = page.locator("#view");
    await expect(draft).toContainText("1 December 2026");
    await expect(draft).toContainText("INR 75,000.57 per month");
  } finally {
    await context.close();
  }
});

test("buildpack fee input accepts paise to two decimal places", async ({ page }) => {
  await loadBuildpackPrototype(page);
  await page.getByRole("button", { name: "Providing it" }).click();
  const sendText = async (value: string) => {
    await page.locator("#input input, #input textarea").first().fill(value);
    await page.locator("#input button[type='submit']").click();
  };
  await sendText("Pixel Lane Studio");
  await sendText("Harbour Foods Limited");
  await sendText("billing@example.invalid");
  await page.getByRole("button", { name: "Marketing or creative agency", exact: true }).click();
  await sendText("Monthly social media posts and reports");
  await sendText("Travel and ad spend");
  await sendText("2026-12-01");
  await page.getByRole("button", { name: "12 months" }).click();

  const fee = page.getByRole("spinbutton", { name: "What is the fee, before GST, in rupees?" });
  await expect(fee).toHaveAttribute("step", "0.01");
  await expect(fee).toHaveAttribute("min", "0.01");
  await fee.fill("75000.571");
  await page.locator("#input button[type='submit']").click();
  await expect(page.locator("#chat")).not.toContainText("Per what?");
  await fee.fill("90071992547409.90");
  await page.locator("#input button[type='submit']").click();
  await expect(page.locator("#chat")).toContainText("9,00,71,99,25,47,409.90");
  await expect(page.locator("#chat")).not.toContainText("9,00,71,99,25,47,409.91");
  await expect(page.locator("#chat")).toContainText("Per what?");
  await page.getByRole("button", { name: "Per milestone" }).click();
  const annualCount = page.locator("#input input[type='number']");
  await expect(annualCount).toHaveAttribute("min", "1");
  await expect(annualCount).toHaveAttribute("max", "52");
  await annualCount.fill("3");
  await page.locator("#input button[type='submit']").click();
  await expect(page.getByRole("button", { name: "Quarterly, after the period" })).toBeVisible();
});

import { expect, test, type Page } from "@playwright/test";

// Demo workflow: request a recurring clean, get the server estimate, convert the quote into a weekly series,
// assign a team (with overlap protection), and run a visit through the dispatch board.
const stamp = Date.now();
const randomDay = (from: number, span: number) => new Date(Date.now() + (from + Math.floor(Math.random() * span)) * 86_400_000).toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function request(page: Page, name: string, opts: { weekly?: boolean; notes?: string } = {}) {
  await page.goto("/en/quote");
  await page.getByRole("radio", { name: /^House/ }).check();
  await page.getByLabel(/^Rooms/).fill("3");
  await page.getByLabel(/^Size/).fill("80");
  if (opts.weekly) await page.getByRole("radio", { name: /^Every week/ }).check();
  await page.getByLabel("Street and number").fill("1 Test Street");
  await page.getByLabel("Postcode").fill("9000");
  await page.getByLabel("City").fill("Demo City");
  await expect(page.getByText("We clean in your area.")).toBeVisible();
  if (opts.notes) await page.getByLabel(/^Access notes/).fill(opts.notes);
  await page.getByLabel("Preferred first date").fill(inDays(10));
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`e2e-${stamp}-${name.replace(/\W/g, "")}@example.com`);
  await page.getByRole("button", { name: "Send my request" }).click();
}

test("recurring clean: server estimate, area and access-note checks, weekly series, team overlap, dispatch board", async ({ page, browser }) => {
  const nameA = `E2E Alpha ${stamp}`;
  const nameB = `E2E Beta ${stamp}`;

  // Estimate: (3000 + 1200x3 + 40x80) x 1.2 (house) x 0.85 (weekly) = 99.96; + oven 25.00 = 124.96; 198 min -> 3 h 30 min
  await page.goto("/en/quote");
  await page.getByRole("radio", { name: /^House/ }).check();
  await page.getByLabel(/^Rooms/).fill("3");
  await page.getByLabel(/^Size/).fill("80");
  await page.getByRole("radio", { name: /^Every week/ }).check();
  await expect(page.getByTestId("estimate")).toHaveText("€99.96");
  await page.getByLabel(/Oven cleaning/).check();
  await expect(page.getByTestId("estimate")).toHaveText("€124.96");
  await expect(page.getByTestId("duration")).toContainText("3 h 30 min");

  // Service area check, and door codes are rejected in the access notes.
  await page.getByLabel("Postcode").fill("1000");
  await expect(page.getByText("Sorry, we do not clean at this postcode yet.")).toBeVisible();
  await page.getByLabel("Postcode").fill("9000");
  await expect(page.getByText("We clean in your area.")).toBeVisible();
  await page.getByLabel("Street and number").fill("1 Test Street");
  await page.getByLabel("City").fill("Demo City");
  await page.getByLabel(/^Access notes/).fill("Alarm code 123456");
  await page.getByLabel("Preferred first date").fill(inDays(10));
  await page.getByLabel("Your name").fill(nameA);
  await page.getByLabel("Email").fill(`e2e-${stamp}-alpha@example.com`);
  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page.getByText("Please remove door or alarm codes and keep the notes under 300 characters.")).toBeVisible();
  await page.getByLabel(/^Access notes/).fill("Key is under the blue pot");
  await page.getByRole("button", { name: "Send my request" }).click();

  await expect(page.getByRole("heading", { name: "Request received" })).toBeVisible();
  await expect(page.getByTestId("status")).toHaveText("Requested");
  await expect(page.getByTestId("estimate")).toHaveText("€124.96");
  const requestUrl = page.url();

  // Dispatcher: send the quote, then schedule the weekly series for Team Alpha.
  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await admin.goto("/en/login");
  await admin.getByLabel("Email").fill("dispatch@cleandesk.demo");
  await admin.getByLabel("Password").fill("demo1234");
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await admin.goto("/en/admin/requests");
  const cardA = admin.locator("li", { hasText: nameA });
  await cardA.getByRole("button", { name: "Send quote" }).click();
  await expect(cardA.getByTestId("quote-status")).toHaveText("Quoted");
  await expect(page.getByTestId("status")).toHaveText("Quoted", { timeout: 25_000 }); // customer page polls

  const first = randomDay(150, 120);
  await cardA.getByLabel("First visit date").fill(first);
  await cardA.getByLabel("Start time").fill("09:00");
  await cardA.getByLabel(/^Team/).selectOption({ label: "Team Alpha" });
  await cardA.getByRole("button", { name: "Schedule visits" }).click();
  await expect(cardA.getByTestId("quote-status")).toHaveText("Scheduled");

  // Customer sees 8 weekly visits exactly 7 days apart.
  await page.goto(requestUrl);
  await expect(page.getByTestId("visit")).toHaveCount(8);
  const dates = await page.getByTestId("visit").evaluateAll((els) => els.map((e) => (e.textContent ?? "").slice(0, 10)));
  for (let i = 1; i < dates.length; i++) expect((Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 86_400_000).toBe(7);
  expect(dates[0]).toBe(first);

  // A second request for the same team at the same time is refused with a clear message.
  await request(page, nameB);
  await expect(page.getByRole("heading", { name: "Request received" })).toBeVisible();
  await admin.goto("/en/admin/requests");
  const cardB = admin.locator("li", { hasText: nameB });
  await cardB.getByRole("button", { name: "Send quote" }).click();
  await expect(cardB.getByTestId("quote-status")).toHaveText("Quoted");
  await cardB.getByLabel("First visit date").fill(first);
  await cardB.getByLabel("Start time").fill("10:00");
  await cardB.getByLabel(/^Team/).selectOption({ label: "Team Alpha" });
  await cardB.getByRole("button", { name: "Schedule visits" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: "already has a visit at this time" })).toBeVisible();
  await expect(admin.locator("li", { hasText: nameB }).getByTestId("quote-status")).toHaveText("Quoted"); // nothing was created

  // Dispatch board: the first visit sits under Team Alpha and runs through the workflow.
  await admin.goto(`/en/admin/dispatch?date=${first}`);
  const visit = admin.locator("section[aria-label='Team Alpha'] [data-testid=dispatch-card]", { hasText: nameA });
  await expect(visit.getByTestId("job-status")).toHaveText("Team assigned");
  await expect(visit.getByRole("button", { name: "Move to: Completed" })).toHaveCount(0); // no skipping
  await visit.getByRole("button", { name: "Move to: In progress" }).click();
  await expect(visit.getByTestId("job-status")).toHaveText("In progress");
  await expect(visit.getByRole("button", { name: "Cancel" })).toHaveCount(0); // cannot cancel once started
  await visit.getByRole("button", { name: "Move to: Completed" }).click();
  await expect(visit.getByTestId("job-status")).toHaveText("Completed");

  // Clean up: cancel the series (frees the team) and the second request.
  await admin.goto("/en/admin/requests");
  await admin.locator("li", { hasText: nameA }).getByRole("button", { name: "Cancel all visits" }).click();
  await expect(admin.locator("li", { hasText: nameA }).getByTestId("quote-status")).toHaveText("Cancelled");
  await admin.locator("li", { hasText: nameB }).getByRole("button", { name: "Cancel request" }).click();
  await expect(admin.locator("li", { hasText: nameB }).getByTestId("quote-status")).toHaveText("Cancelled");
  await ctx.close();
});

test("customer can cancel a request before it is scheduled", async ({ page }) => {
  await request(page, `E2E Canceller ${stamp}`);
  await expect(page.getByTestId("status")).toHaveText("Requested");
  await page.getByRole("button", { name: "Cancel request" }).click();
  await page.getByRole("button", { name: "Yes, cancel" }).click();
  await expect(page.getByTestId("status")).toHaveText("Cancelled");
});

test("dispatcher is blocked from owner pages; signed-out visitors go to login", async ({ page, browser }) => {
  await page.goto("/en/admin/requests");
  await expect(page).toHaveURL(/\/en\/login/);
  const ctx = await browser.newContext();
  const d = await ctx.newPage();
  await d.goto("/en/login");
  await d.getByLabel("Email").fill("dispatch@cleandesk.demo");
  await d.getByLabel("Password").fill("demo1234");
  await d.getByRole("button", { name: "Sign in" }).click();
  await expect(d.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await d.goto("/en/admin/pricing");
  await expect(d).toHaveURL(/forbidden=1/);
  await ctx.close();
  const robots = await page.request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /*/admin");
});

test("pages exist in all three languages", async ({ page }) => {
  for (const [lang, h1] of [["en", "A clean space, without the hassle."], ["nl", "Een schone ruimte, zonder gedoe."], ["fr", "Un espace propre, sans tracas."]]) {
    await page.goto(`/${lang}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  }
});

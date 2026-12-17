/**
 * Browser end-to-end tests (Playwright). They drive the real UI against a running app.
 *
 * Prerequisites (see README, "Run the end-to-end tests"):
 *   1. npx playwright install chromium            (once)
 *   2. npm run build && npm run start:memory      (terminal 1: API + built web app, seeded synthetic data)
 *   3. npm run e2e                                (terminal 2)
 * Override the address with BASE_URL=http://localhost:4000.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const BASE = process.env["BASE_URL"] ?? "http://localhost:4000";
const PASSWORD = "Demo@12345";
const REQUESTER = "demo.requester@demo.homecollab.test";
const PARTNER = "demo.partner@demo.homecollab.test";
const PARTNER_NAME = "Lakshmi's Home Kitchen";
const ORDER_TITLE = `E2E wedding cakes ${Date.now()}`;

let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

// Asia/Kolkata so that the order form's local times line up with the demo partners' IST schedules.
async function newSession(): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Kolkata" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return { ctx, page };
}

async function signIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/app");
}
async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${BASE}/`);
}

describe("end-to-end journeys", () => {
  it("redirects visitors who are not signed in away from the app", async () => {
    const { ctx, page } = await newSession();
    await page.goto(`${BASE}/app/orders`);
    await page.waitForURL("**/login");
    await ctx.close();
  });

  it("shows field-level errors on bad/duplicate registration, redirects new users to /app/profile, and keeps session", async () => {
    const { ctx, page } = await newSession();
    const email = `e2e.${Date.now()}@example.test`;
    await page.goto(`${BASE}/register`);
    await page.getByLabel("Business name").fill("E2E Test Kitchen");
    await page.getByLabel("Your name").fill("E2E Tester");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("Please fix the highlighted fields.").waitFor();
    await page.getByText("Use at least 8 characters").waitFor();

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("Password123");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/app/profile");
    await page.getByRole("heading", { name: "Profile and capacity" }).waitFor();
    assert.equal(await page.getByLabel("Business name").inputValue(), "E2E Test Kitchen");
    assert.equal(await page.getByLabel("Your name").inputValue(), "E2E Tester");
    // Session persists across reload on the profile page
    await page.reload();
    await page.waitForURL("**/app/profile");
    await page.getByRole("heading", { name: "Profile and capacity" }).waitFor();
    await page.goto(`${BASE}/app`);
    await page.getByText("Finish your profile.").waitFor(); // new account has no skills or hours yet
    // Duplicate registration returns conflict error
    await signOut(page);
    await page.goto(`${BASE}/register`);
    await page.getByLabel("Business name").fill("E2E Duplicate Kitchen");
    await page.getByLabel("Your name").fill("E2E Tester");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("Password123");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("An account with this email already exists").waitFor();
    await ctx.close();
  });

  it("full collaboration: order -> recommendations -> request -> accept -> complete -> rate -> analytics", async () => {
    // ----- requester creates an excess order and sends a request to a recommended partner -----
    const req = await newSession();
    await signIn(req.page, REQUESTER);
    await req.page.goto(`${BASE}/app/orders/new`);
    await req.page.getByLabel("Title").fill(ORDER_TITLE);
    await req.page.getByLabel("Units ordered (demand)").fill("100");
    await req.page.getByText("60 units").first().waitFor(); // excess = 100 - 40 (paper Eq. 1)
    await req.page.getByRole("button", { name: "Save order" }).click();
    await req.page.getByRole("heading", { name: ORDER_TITLE }).waitFor();

    await req.page.getByRole("button", { name: /Find collaborators/ }).first().click();
    await req.page.getByText("Why this match?").first().waitFor();
    await req.page.getByText("Capacity availability").first().waitFor();
    const card = req.page.locator("li", { has: req.page.getByRole("heading", { name: PARTNER_NAME }) }).first();
    await card.getByRole("button", { name: "Send request" }).click();
    await card.getByLabel(/Message to/).fill("Can you take 60 cakes?");
    await card.getByRole("button", { name: "Send request" }).click();
    await req.page.getByText(`Request sent to ${PARTNER_NAME}`).waitFor();
    await signOut(req.page);
    await req.ctx.close();

    // ----- partner accepts -----
    const partner = await newSession();
    await signIn(partner.page, PARTNER);
    await partner.page.goto(`${BASE}/app/collaborations`);
    const incoming = partner.page.locator("li", { hasText: ORDER_TITLE }).first();
    await incoming.getByRole("button", { name: "Accept", exact: true }).click();
    await partner.page.getByText("Request accepted").waitFor();
    await incoming.getByText("accepted", { exact: true }).waitFor();
    await partner.ctx.close();

    // ----- requester completes and rates -----
    const req2 = await newSession();
    await signIn(req2.page, REQUESTER);
    await req2.page.goto(`${BASE}/app/collaborations`);
    await req2.page.getByRole("tab", { name: /My requests/ }).click();
    const mine = req2.page.locator("li", { hasText: ORDER_TITLE }).first();
    await mine.getByRole("button", { name: "Mark as completed" }).click();
    await req2.page.getByText("Marked as completed").waitFor();
    await mine.getByRole("radio", { name: "5 stars" }).click();
    await mine.getByRole("button", { name: "Submit rating" }).click();
    await mine.getByText("Your rating").waitFor();

    // ----- analytics now has real data -----
    await req2.page.goto(`${BASE}/app/analytics`);
    await req2.page.getByText("Acceptance rate").waitFor();
    const ring = req2.page.getByRole("img", { name: /Acceptance rate: \d+ percent/ });
    await ring.waitFor();
    assert.ok(await ring.count() > 0);
    await req2.ctx.close();
  });
});

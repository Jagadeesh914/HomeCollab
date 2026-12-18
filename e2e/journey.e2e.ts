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
    await page.getByText("Email not verified").first().waitFor();
    assert.equal(await page.getByLabel("Business name").inputValue(), "E2E Test Kitchen");
    assert.equal(await page.getByLabel("Your name").inputValue(), "E2E Tester");
    // Session persists across reload on the profile page
    await page.reload();
    await page.waitForURL("**/app/profile");
    await page.getByRole("heading", { name: "Profile and capacity" }).waitFor();
    await page.getByRole("button", { name: "Resend verification" }).click();
    await page.getByText("If an unverified account matches").waitFor();
    await page.goto(`${BASE}/app`);
    await page.getByText("Finish your profile.").waitFor(); // new account has no skills or hours yet
    await page.getByText("Verify your email address.").waitFor();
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

  it("multi-partner order splitting and forgot/verify auth pages work end-to-end", async () => {
    const req = await newSession();
    await signIn(req.page, REQUESTER);
    await req.page.goto(`${BASE}/app/orders/new`);
    const splitTitle = `E2E split order ${Date.now()}`;
    await req.page.getByLabel("Title").fill(splitTitle);
    await req.page.getByLabel("Units ordered (demand)").fill("190"); // 190 - 40 = 150 excess
    await req.page.getByText("150 units").first().waitFor();
    await req.page.getByRole("button", { name: "Save order" }).click();
    await req.page.getByRole("heading", { name: splitTitle }).waitFor();

    await req.page.getByRole("button", { name: "Split across partners" }).first().click();
    await req.page.getByText(/allocation plan ready|eligible partner/).waitFor();
    await req.page.getByRole("button", { name: /Send \d+ split allocation request/ }).click();
    await req.page.getByText(/Sent \d+ split allocation request/).waitFor();
    await req.page.getByText("Requests for this order").waitFor();

    // Forgot password & verify email error handling
    await signOut(req.page);
    await req.page.goto(`${BASE}/login`);
    await req.page.getByRole("link", { name: "Forgot password?" }).click();
    await req.page.waitForURL("**/forgot-password");
    await req.page.getByLabel("Email").fill("unknown.user@example.test");
    await req.page.getByRole("button", { name: "Send reset instructions" }).click();
    await req.page.getByText("If an account exists for that email").waitFor();

    await req.page.goto(`${BASE}/verify-email?token=invalid-token-value-123`);
    await req.page.getByText("This verification link is invalid or has expired.").waitFor();
    await req.ctx.close();
  });

  it("verifies notifications, Start work (in_progress), 6-section profile, demo banner, dashboard, and mobile layout without console errors", async () => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    const req = await newSession();
    req.page.on("pageerror", (e) => pageErrors.push(e.message));
    req.page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });
    req.page.on("console", (msg) => {
      // Initial unauthenticated /api/auth/me (401) and initial empty /recommendations/latest (404) are handled API statuses.
      if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)") && !msg.text().includes("404 (Not Found)")) {
        pageErrors.push(msg.text());
      }
    });

    await signIn(req.page, REQUESTER);

    await req.page.getByText("Demo mode (isolated sandbox):").waitFor();
    await req.page.getByText("Capacity formula:").waitFor();
    await req.page.getByRole("heading", { name: "Orders needing collaborators" }).waitFor();
    await req.page.getByRole("heading", { name: "Incoming collaboration requests" }).waitFor();

    // Check 6-section Profile + completion indicator + Location & privacy panel
    await req.page.goto(`${BASE}/app/profile`);
    await req.page.getByText(/Profile \d+% complete/).waitFor();
    await req.page.getByRole("heading", { name: "5. Location and privacy" }).waitFor();
    await req.page.getByText("How your location stays private").waitFor();

    // Create a fresh order & request so partner notifications + Start work (in_progress) are guaranteed to run
    const ipTitle = `E2E in-progress ${Date.now()}`;
    await req.page.goto(`${BASE}/app/orders/new`);
    await req.page.getByLabel("Title").fill(ipTitle);
    await req.page.getByLabel("Units ordered (demand)").fill("70"); // 70 - 40 = 30 excess
    await req.page.getByText("30 units").first().waitFor();
    await req.page.getByRole("button", { name: "Save order" }).click();
    await req.page.getByRole("heading", { name: ipTitle }).waitFor();
    await req.page.getByRole("button", { name: /Find collaborators/ }).first().click();
    const card = req.page.locator("li", { has: req.page.getByRole("heading", { name: PARTNER_NAME }) }).first();
    await card.getByRole("button", { name: "Send request" }).click();
    await card.getByRole("button", { name: "Send request" }).click();
    await req.page.getByText(`Request sent to ${PARTNER_NAME}`).waitFor();

    // Partner sees notification drawer, accepts, then clicks Start work -> In progress
    const pCtx = await newSession();
    await signIn(pCtx.page, PARTNER);
    await pCtx.page.getByRole("button", { name: /Notifications/ }).first().click();
    await pCtx.page.getByRole("dialog", { name: "Notifications" }).waitFor();

    // Wait until the incoming collaboration notification has loaded.
    await pCtx.page.getByText("New collaboration request").first().waitFor();

    // Then mark notifications as read.
    await pCtx.page.getByRole("button", { name: "Mark all read" }).click();
    await pCtx.page.getByRole("button", { name: "Close notifications" }).click();

    await pCtx.page.goto(`${BASE}/app/collaborations`);
    await pCtx.page.getByRole("button", { name: "In progress", exact: true }).waitFor();
    const targetCard = pCtx.page.locator("li", { hasText: ipTitle }).first();
    await targetCard.getByRole("button", { name: "Accept", exact: true }).click();
    await pCtx.page.getByText("Request accepted").waitFor();
    await targetCard.getByRole("button", { name: "Start work" }).click();
    await pCtx.page.getByText("Work marked as in progress").waitFor();
    await targetCard.getByText("In progress", { exact: true }).waitFor();
    await pCtx.ctx.close();

    // Notification drawer on requester side + Mobile responsive check on Analytics
    await req.page.getByRole("button", { name: /Notifications/ }).first().click();
    await req.page.getByRole("dialog", { name: "Notifications" }).waitFor();
    await req.page.getByRole("button", { name: "Close notifications" }).click();

    await req.page.setViewportSize({ width: 390, height: 844 });
    await req.page.goto(`${BASE}/app/analytics`);
    await req.page.getByText("Completion rate").waitFor();
    await req.page.getByText("Matching benchmarks vs your live activity").waitFor();

    assert.deepEqual(pageErrors, []);
    assert.deepEqual(serverErrors, []);
    await req.ctx.close();
  });
});

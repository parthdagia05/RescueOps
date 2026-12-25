import { chromium } from "playwright";
import { env } from "../db";
import assert from "node:assert/strict";
const base = env.APP_URL || "http://127.0.0.1:3100";
assert.equal((await fetch(base + "/api/ops/inbox")).status, 401);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    httpCredentials: { username: "ops", password: env.OPS_PASSWORD! },
    viewport: { width: 1380, height: 860 },
  });
  page.setDefaultTimeout(7000);
  await page.goto(base);
  await page.waitForSelector(".list button");
  await page.waitForSelector(".event");
  await page.screenshot({ path: ".private/desk.png" });
  const href = await page
    .locator('a[title="Customer chat"]')
    .getAttribute("href");
  await page.getByText("Overview", { exact: true }).click();
  await page.waitForSelector(".cards");
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await mobile.goto(base + href);
  await mobile.waitForSelector("article");
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("Authenticated inbox, timeline, overview, mobile chat passed");
} finally {
  await browser.close();
}

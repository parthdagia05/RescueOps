import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(4000);
  const sent: string[] = [];
  let status = "waiting";
  await page.route("**/*", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path.startsWith("/assets/"))
      return route.fulfill({ path: "dist" + path });
    if (path.startsWith("/chat/"))
      return route.fulfill({ path: "dist/index.html" });
    if (path !== "/api/chat/demo") return route.abort();
    if (req.method() === "POST") sent.push(req.postDataJSON().text);
    await route.fulfill({
      json: {
        brand: "Test",
        status,
        lang: "hi",
        dates: ["2026-12-26", "2026-12-28", "2026-12-29"],
        messages: [
          { seq: 1, actor: "AI", body: "नमस्ते", at: new Date().toISOString() },
        ],
      },
    });
  });
  page.on("pageerror", (error) => console.error(error.message));
  await page.addInitScript(() => {
    const w = window as any;
    // tsx emits this helper for classes serialized into the browser.
    w.__name = (value: unknown) => value;
    w.SpeechRecognition = class {
      processLocally = false;
      static install = async (opts: any) => {
        w.download = opts.langs[0];
        return true;
      };
      static available = async (opts: any) =>
        w.downloadable
          ? "downloadable"
          : opts.processLocally &&
              opts.langs[0] === "hi-IN" &&
              !w.offlineMissing
            ? "available"
            : "unavailable";
      start() {
        if (!this.processLocally) throw Error("remote");
        w.mic = this;
      }
      abort() {
        w.mic = null;
      }
    };
    w.speechSynthesis.getVoices = () => [
      { lang: "hi-IN", localService: false },
      { lang: "hi-IN", localService: true },
    ];
    w.SpeechSynthesisUtterance = class {
      constructor(public text: string) {}
    };
    w.speechSynthesis.speak = (u: any) => {
      w.spoken = [u.text, u.voice.localService];
    };
  });
  await page.goto("https://rescue.test/chat/demo");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const input = page.getByLabel("Message", { exact: true });
  await click("सुनें");
  assert.deepEqual(await page.evaluate(() => (window as any).spoken), [
    "नमस्ते",
    true,
  ]);
  await click("रोकें");
  await click("बोलें");
  assert.ok(await input.isDisabled());
  await click("रोकें");
  assert.equal(await input.inputValue(), "");
  await click("बोलें");
  await page.evaluate(() =>
    (window as any).mic.onresult({ results: [[{ transcript: "कल शाम" }]] }),
  );
  await page.waitForFunction(
    () => document.querySelector("input")?.value === "कल शाम",
  );
  assert.equal(await input.inputValue(), "कल शाम");
  await input.fill("");
  await page.evaluate(() => {
    (window as any).offlineMissing = true;
  });
  await click("बोलें");
  await page.getByText(/उपलब्ध नहीं/).waitFor();
  await page.evaluate(() => {
    (window as any).downloadable = true;
  });
  await click("बोलें");
  const install = page.getByRole("button", { name: /डाउनलोड/ });
  await install.waitFor();
  assert.equal(await page.evaluate(() => (window as any).download), undefined);
  await install.click();
  await page.getByText(/तैयार है/).waitFor();
  assert.equal(await page.evaluate(() => (window as any).download), "hi-IN");
  assert.equal(await input.inputValue(), "");
  await click("समय चुनें");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.locator(".slotPicker button").first().click();
  await click("शाम");
  assert.equal(await input.inputValue(), "2026-12-26 शाम?");
  assert.deepEqual(sent, []);
  await click("Send message");
  await page.waitForFunction(
    () => document.querySelector("input")?.value === "",
  );
  assert.deepEqual(sent, ["2026-12-26 शाम?"]);
  status = "opted out";
  await page.reload();
  await page.locator("article").waitFor();
  assert.equal(await page.locator(".chatTools,form").count(), 0);
  console.log("Mobile chat passed with simulated speech and HTTP responses");
} finally {
  await browser.close();
}

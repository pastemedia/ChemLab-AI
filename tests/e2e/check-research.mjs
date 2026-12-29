import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(25000);
  const url = process.env.LAB_URL || "http://localhost:3000";
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Reset lab");
  await click("Restore sample solutions");
  await click("Equipment");
  await page
    .getByLabel("Equipment categories")
    .selectOption("Research Instruments");
  const instruments = page.locator(".library .list button");
  assert.equal(await instruments.count(), 8);
  await instruments.first().click();
  await page.locator(".scanModel canvas").waitFor();
  await click("Run scan");
  await page.locator(".instrument-plot polyline").waitFor();
  await page.locator("dialog").screenshot({ path: "research.png" });
  const before = await page
    .locator(".instrument-metrics strong")
    .first()
    .innerText();
  await page.getByLabel("Excitation (nm)").press("End");
  await click("Run scan");
  assert.notEqual(
    await page.locator(".instrument-metrics strong").first().innerText(),
    before,
  );
  await page.getByLabel("Instrument sample").selectOption("1");
  await click("Run scan");
  await page.getByText("Unavailable", { exact: true }).waitFor();
  await click("Close");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "/?fallback2d=1");
  await page.locator(".bench-2d").waitFor();
  await click("Show library");
  await click("Equipment");
  await page
    .getByLabel("Equipment categories")
    .selectOption("Research Instruments");
  await page.getByRole("button", { name: /Potentiostat/ }).click();
  await page.locator(".scanFlat").waitFor();
  await page.getByLabel("Instrument sample").selectOption("0");
  await click("Run scan");
  await page.locator(".instrument-plot polyline").waitFor();
  assert.ok(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "3D research instrument, live settings, sample switch and mobile fallback passed.",
  );
} finally {
  await browser.close();
}

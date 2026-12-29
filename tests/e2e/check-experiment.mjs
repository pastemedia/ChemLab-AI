import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.goto(
    (process.env.LAB_URL || "http://127.0.0.1:3000") + "/?fallback2d=1",
  );
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByTitle("Experiment", { exact: true }).click();
  await page.getByLabel("Feed per interval").selectOption("stock:HCl");
  await page.getByLabel("Intervals", { exact: true }).fill("5");
  await page.getByLabel("Dose (mL)").fill("2");
  await click("Run experiment");
  await page.locator(".runChart").waitFor();
  await page.getByRole("slider", { name: "Interval" }).press("End");
  await click("Apply interval 5 to bench");
  await page.getByTitle("Experiment", { exact: true }).click();
  await page.getByLabel("Feed per interval").selectOption("stock:NaOH");
  await click("Run experiment");
  await page.locator(".runChart").waitFor();
  await page.locator(".trial").screenshot({ path: "experiment.png" });
  await click("Pin curve");
  await page.getByLabel("Playback speed").selectOption("5");
  await page.getByRole("slider", { name: "Interval" }).press("End");
  await click("Apply interval 20 to bench");
  await click("Undo");
  await page.setViewportSize({ width: 375, height: 740 });
  await page.getByTitle("Experiment", { exact: true }).click();
  await page.locator(".trial").waitFor();
  assert.equal(
    await page
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await page.getByLabel("Feed per interval").selectOption("stock:NaOH");
  await page.getByText("Bath, stirring & parallel run").click();
  await page.getByLabel("Compare °C").fill("45");
  const download = page.waitForEvent("download");
  await click("Save setup");
  const file = await (await download).path();
  await page.getByLabel("Dose (mL)").fill("4");
  await page.locator('input[accept=".json"]').setInputFiles(file);
  await page.waitForFunction(
    () => document.querySelector(".trial input[type=number]").value === "1",
  );
  await click("Run experiment");
  await page.getByText(/parallel run at 45/).waitFor();
  await page.locator('input[accept=".csv"]').setInputFiles({
    name: "measurements.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("1,1.2\n2,1.5"),
  });
  await page.getByText(/Clear measured/).waitFor();
  assert.equal(
    await page.locator('.runChart circle[fill="#d47617"]').count(),
    2,
  );
  for (const [button, name] of [
    ["SVG", "curve.svg"],
    ["Report", "experiment.txt"],
    ["CSV", "experiment.csv"],
  ]) {
    const pending = page.waitForEvent("download");
    await click(button);
    assert.equal((await pending).suggestedFilename(), name);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Virtual bench, timed dosing, comparison, undo and mobile layout passed.",
  );
} finally {
  await browser.close();
}

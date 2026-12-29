import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1366, height: 820 } });
const errors = [];
page.on("pageerror", (error) => {
  errors.push(error.message);
  console.log(error.message);
});
page.on("console", (message) => {
  if (message.type() === "error") console.log(message.text().slice(0, 250));
});
page.setDefaultTimeout(12000);
const click = (name) => page.getByRole("button", { name, exact: true }).click();
try {
  await page.goto(process.env.LAB_URL || "http://localhost:3000");
  await page.getByTitle("Reset lab").click();
  await page.getByText("Restore sample solutions", { exact: true }).click();
  await click("ChemGraph");
  await page.locator(".nodes").waitFor();
  await page.screenshot({ path: "graph.png" });
  await page.locator(".nodes button").first().click();
  await click("Compare");
  await page.getByLabel("Compare with").selectOption("element:Ag");
  await click("Formula");
  await page.getByLabel("Custom formula").fill("Al2(SO4)3");
  await page
    .getByText(/342.\d+ g\/mol/)
    .first()
    .waitFor();
  await click("Close");
  await click("Pour");
  await click("Pour into Flask B");
  await page.getByText("Show calculation").first().click();
  await page.locator(".work button").last().click();
  await page.getByText("Ksp", { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(650);
  await page.screenshot({ path: "graphMobile.png" });
  assert.equal(
    await page
      .locator("dialog")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
    true,
  );
  await click("Close");
  await page.reload();
  await click("Inspector");
  await page.getByText("Show calculation").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Graph, comparison, formula, calculation, mobile and restore passed.",
  );
} finally {
  await browser.close();
}

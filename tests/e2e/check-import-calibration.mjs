import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(7000);
const click = (name) => page.getByRole("button", { name, exact: true }).click();
try {
  await page.goto(
    (process.env.LAB_URL || "http://localhost:3000") + "/?fallback2d=1",
  );
  await click("ChemGraph");
  await click("Structure");
  await click("Local SMILES");
  await page.getByLabel("Structure query").fill("CCCO");
  await click("Analyse");
  await click("Create bench stock");
  assert.equal(
    await page.getByLabel("Custom reagent formula").inputValue(),
    "C3H8O",
  );
  await page.getByLabel("Custom reagent name").fill("Propyl alcohol");
  await click("Save custom reagent");
  await page.getByText("RDKit exact mass", { exact: true }).first().waitFor();
  await click("Dispense stock");
  await click("Dispense (mL)");
  await click("ChemGraph");
  await page.getByLabel("Search ChemGraph").fill("glycerol");
  await page.getByRole("button", { name: /Search PubChem for/ }).click();
  await click("Create bench stock");
  assert.equal(
    await page.getByLabel("Custom reagent formula").inputValue(),
    "C3H8O3",
  );
  await click("Save custom reagent");
  await page.getByText("PubChem · Density", { exact: true }).first().waitFor();
  await click("Close");
  await click("Measure");
  const panel = page.locator(".cal-panel").filter({ hasText: "°C" }).first();
  await panel.locator("summary").click();
  await panel.locator("input").last().fill("120");
  await click("Verify & save");
  await panel.getByText(/Reference check failed/).waitFor();
  await click("Measure standards");
  await click("Verify & save");
  await panel.getByText(/verified and saved/).waitFor();
  await page.reload();
  await click("Measure");
  await panel.locator("summary").filter({ hasText: "Verified" }).click();
  await click("Reset calibration");
  await panel.getByText(/restored/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Stock import, dispensing, calibration and persistence passed");
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-850));
  throw e;
} finally {
  await browser.close();
}

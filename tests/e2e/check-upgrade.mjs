import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
let toolRequests = 0;
page.on("request", (request) => {
  if (request.url().endsWith("/api/chemmcp")) toolRequests++;
});
const errors = [];
page.on("pageerror", (error) => {
  errors.push(error.message);
  console.log(error.message);
});
page.on("console", (message) => {
  if (message.type() === "error") console.log(message.text().slice(0, 250));
});
page.setDefaultTimeout(18000);
const click = (name) => page.getByRole("button", { name, exact: true }).click();
try {
  await page.goto(process.env.LAB_URL || "http://localhost:3000");
  await page.getByTitle("Reset lab").click();
  await page.getByText("Restore sample solutions", { exact: true }).click();
  await page.locator(".bench canvas").waitFor();
  await page.evaluate(() =>
    localStorage.setItem(
      "chemlab.pubchem.v1",
      JSON.stringify([null, {}, { Title: 3 }]),
    ),
  );
  await click("ChemGraph");
  await click("Structure");
  await page.getByText("RDKit analysis").waitFor();
  await page.screenshot({ path: "structure.png" });
  await click("Local SMILES");
  await click("Analyse");
  await page.getByText(/46.069 g/).waitFor();
  await click("Check functional groups with ChemMCP");
  await page.getByText(/alcohol groups/).waitFor();
  await click("PubChem");
  await page.getByLabel("Structure query").fill("ethanol");
  await click("Look up");
  await page.getByText(/PubChem CID 702/).waitFor();
  await page.context().setOffline(true);
  await page.getByLabel("Structure query").fill("caffeine");
  await click("Look up");
  await page.getByText(/PubChem CID 2519/).waitFor();
  await page.context().setOffline(false);
  await click("Close");
  await click("Lab tutor");
  await click("Predict");
  await page.getByText("Predicted result").waitFor();
  await click("Mass and yield");
  await page.getByText(/Local tutor/).waitFor();
  await page.screenshot({ path: "tutor.png" });
  await click("Functional groups");
  await page.getByText(/alcohol groups/).waitFor();
  assert.equal(
    toolRequests,
    1,
    "Repeated ethanol requests should share one ChemMCP result",
  );
  await click("Close");
  assert.equal(
    await page.locator(".stats strong").first().innerText(),
    "150 mL",
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await click("Lab tutor");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "tutor-mobile.png" });
  assert.ok(
    await page
      .locator("dialog")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PubChem, offline RDKit, ChemMCP, prediction isolation and tutor passed",
  );
} catch (error) {
  await page.screenshot({ path: "error.png" });
  console.log((await page.locator("body").innerText()).slice(-800));
  throw error;
} finally {
  await browser.close();
}

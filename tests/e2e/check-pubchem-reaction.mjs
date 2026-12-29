import { launchBrowser } from "./browser.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import response from "../fixtures/pubchem-kbr.json" with { type: "json" };
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  if (!process.env.LIVE_PUBCHEM)
    await page.route(
      "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/potassium%20bromide/**",
      (route) =>
        route.fulfill({
          json: response,
          headers: { "Access-Control-Allow-Origin": "*" },
        }),
    );
  await page.goto(
    (process.env.LAB_URL || "http://localhost:3000") + "/?fallback2d=1",
  );
  await click("Reset lab");
  await click("Empty glassware");
  for (const [query, cid] of [
    ["potassium bromide", 253877],
    ["silver nitrate", 24470],
  ]) {
    await page.getByPlaceholder("Search chemicals...").fill(query);
    await click("Search PubChem online");
    await page.getByText("PubChem CID " + cid, { exact: true }).waitFor();
    await click("Create bench stock");
    await page
      .getByText(/Charged fragments match/)
      .first()
      .waitFor();
    await click("Save custom reagent");
    await click("Dispense stock");
    await page.getByLabel(/Dispense amount for/).fill("10");
    await click("Dispense (mL)");
  }
  await page.getByText("Precipitation", { exact: true }).first().waitFor();
  await click("Notebook");
  const pending = page.waitForEvent("download");
  await click("Export JSON");
  const lab = JSON.parse(await readFile(await (await pending).path(), "utf8"));
  const sample = lab.items.find((v) => v.q.AgBr_s);
  assert.ok(sample.q.AgBr_s > 0.999 && sample.q.AgBr_s <= 1);
  assert.equal(sample.q.K, 1);
  assert.equal(sample.q.NO3, 1);
  console.log("PubChem potassium bromide + silver nitrate", sample.q);
  await click("Close");
  await page.getByPlaceholder("Search chemicals...").fill("benzoic acid");
  await click("Search PubChem online");
  await click("Create bench stock");
  await page
    .getByText(/One carboxyl group.*4\.207/)
    .first()
    .waitFor();
  await page.getByLabel("Custom reagent unit").selectOption("solid");
  await page.getByText(/requires a dissolved aqueous stock/).waitFor();
  console.log(
    "RDKit carboxyl detection and aqueous stock constraints verified",
  );
} finally {
  await browser.close();
}

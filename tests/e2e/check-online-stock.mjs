import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
import response from "../fixtures/pubchem-riboflavin.json" with { type: "json" };
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const requests = [];
  page.on("request", (r) => {
    if (r.url().includes("pubchem.ncbi.nlm.nih.gov/rest/pug/compound/"))
      requests.push(r.url());
  });
  page.on("requestfailed", (r) =>
    console.log(r.url().slice(0, 100), r.failure()),
  );
  if (!process.env.LIVE_PUBCHEM)
    await page.route(
      "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/**",
      (route) =>
        route.fulfill({
          json: response,
          headers: { "Access-Control-Allow-Origin": "*" },
        }),
    );
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(
    (process.env.LAB_URL || "http://localhost:3000") + "/?fallback2d=1",
  );
  const search = page.getByPlaceholder("Search chemicals...");
  await search.fill("riboflavin");
  assert.equal(requests.length, 0);
  await click("Search PubChem online");
  await page.getByText("PubChem CID 493570", { exact: true }).waitFor();
  assert.match(requests[0], /compound\/name\/riboflavin\//);
  await click("Create bench stock");
  assert.equal(
    await page.getByLabel("Custom reagent formula").inputValue(),
    "C17H20N4O6",
  );
  await click("Save custom reagent");
  await click("Dispense stock");
  await click("Dispense (mL)");
  await page.context().setOffline(true);
  await search.fill("493570");
  await click("Search PubChem online");
  await page.getByText("Loaded from this device", { exact: true }).waitFor();
  await page.getByText("PubChem CID 493570", { exact: true }).waitFor();
  assert.equal(requests.length, 1);
  console.log(
    "Riboflavin downloaded, saved, dispensed and reopened offline by CID",
  );
} finally {
  await browser.close();
}

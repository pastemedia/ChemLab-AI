import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1366, height: 850 } });
let toolRequests = 0;
p.on("request", (r) => {
  if (r.url().endsWith("/api/chemmcp")) toolRequests++;
});
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 250));
});
p.setDefaultTimeout(18000);
const click = (name) => p.getByRole("button", { name, exact: true }).click();
try {
  await p.goto(process.env.LAB_URL || "http://localhost:3000");
  await p.locator(".bench canvas").waitFor();
  await p.evaluate(() =>
    localStorage.setItem(
      "chemlab.pubchem.v1",
      JSON.stringify([null, {}, { Title: 3 }]),
    ),
  );
  await click("ChemGraph");
  await click("Structure");
  await p.getByText("RDKit analysis").waitFor();
  await p.screenshot({ path: "structure.png" });
  await click("Local SMILES");
  await click("Analyse");
  await p.getByText(/46.069 g/).waitFor();
  await click("Check functional groups with ChemMCP");
  await p.getByText(/alcohol groups/).waitFor();
  await click("PubChem");
  await p.getByLabel("Structure query").fill("ethanol");
  await click("Look up");
  await p.getByText(/PubChem CID 702/).waitFor();
  await p.context().setOffline(true);
  await p.getByLabel("Structure query").fill("caffeine");
  await click("Look up");
  await p.getByText(/PubChem CID 2519/).waitFor();
  await p.context().setOffline(false);
  await click("Close");
  await click("Lab tutor");
  await click("Predict");
  await p.getByText("Predicted result").waitFor();
  await click("Mass and yield");
  await p.getByText(/Local tutor/).waitFor();
  await p.screenshot({ path: "tutor.png" });
  await click("Functional groups");
  await p.getByText(/alcohol groups/).waitFor();
  assert.equal(
    toolRequests,
    1,
    "Repeated ethanol requests should share one ChemMCP result",
  );
  await click("Close");
  assert.equal(await p.locator(".stats strong").first().innerText(), "150 mL");
  await p.setViewportSize({ width: 375, height: 812 });
  await click("Lab tutor");
  await p.waitForTimeout(300);
  await p.screenshot({ path: "tutor-mobile.png" });
  assert.ok(
    await p.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PubChem, offline RDKit, ChemMCP, prediction isolation and tutor passed",
  );
} catch (e) {
  await p.screenshot({ path: "error.png" });
  console.log((await p.locator("body").innerText()).slice(-800));
  throw e;
} finally {
  await b.close();
}

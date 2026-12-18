import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const p = await b.newPage({ viewport: { width: 1366, height: 820 } });
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 250));
});
p.setDefaultTimeout(12000);
const click = (name) => p.getByRole("button", { name, exact: true }).click();
try {
  await p.goto("http://localhost:3000");
  await click("ChemGraph");
  await p.locator(".nodes").waitFor();
  await p.screenshot({ path: "graph.png" });
  await p.locator(".nodes button").first().click();
  await click("Compare");
  await p.getByLabel("Compare with").selectOption("element:Ag");
  await click("Formula");
  await p.getByLabel("Custom formula").fill("Al2(SO4)3");
  await p
    .getByText(/342.\d+ g\/mol/)
    .first()
    .waitFor();
  await click("Close");
  await click("Pour");
  await click("Pour into Flask B");
  await p.getByText("Show calculation").first().click();
  await p.locator(".work button").last().click();
  await p.getByText("Ksp", { exact: true }).first().waitFor();
  await p.setViewportSize({ width: 375, height: 812 });
  await p.waitForTimeout(650);
  await p.screenshot({ path: "graphMobile.png" });
  assert.equal(
    await p.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
    true,
  );
  await click("Close");
  await p.reload();
  await click("Inspector");
  await p.getByText("Show calculation").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Graph, comparison, formula, calculation, mobile and restore passed.",
  );
} finally {
  await b.close();
}

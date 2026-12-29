import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
import { research } from "../../src/researchEquipment.ts";
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 780 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(25000);
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const download = async () => {
    const pending = page.waitForEvent("download");
    await click("Export JSON");
    return JSON.parse(await readFile(await (await pending).path(), "utf8"));
  };
  await page.goto(
    (process.env.LAB_URL || "http://localhost:3000") + "/?fallback2d=1",
  );
  await click("Reset lab");
  await click("Restore sample solutions");
  await click("Pour");
  await page.getByLabel("Volume (mL)").fill("25");
  await click("Pour into Flask B");
  await page.getByText("Precipitation", { exact: true }).first().waitFor();
  await click("Notebook");
  const initial = await download();
  await click("Close");
  await click("Equipment");
  await page
    .getByLabel("Equipment categories")
    .selectOption("Research Instruments");
  for (const [id, spec] of Object.entries(research)) {
    await page
      .locator(".library .list button")
      .filter({ hasText: spec.name })
      .click();
    const sample = ["xps", "eds", "dls"].includes(id) ? "1" : "0";
    await page.getByLabel("Instrument sample").selectOption(sample);
    await click("Run scan");
    await page.locator(".instrument-plot polyline").waitFor();
    const scan = await download();
    assert.equal(scan.id, id);
    assert.equal(scan.calibrations[0].key, id);
    assert.ok(
      Math.abs(scan.calibrations[0].checkError) <=
        scan.calibrations[0].tolerance,
    );
    assert.ok(Number.isFinite(scan.calibrations[0].rawExample));
    assert.ok(scan.subtitle.includes(initial.items[+sample].label));
    assert.ok(scan.plot.points.length > 100);
    assert.ok(
      scan.plot.points.every(
        ({ x, y }) => Number.isFinite(x) && Number.isFinite(y),
      ),
    );
    assert.equal(scan.metrics[1].value, String(spec.dials[0][4]));
    await page.getByRole("slider").first().press("End");
    assert.equal(
      await page.locator(".instrument-plot").count(),
      0,
      "Stale plot visible after settings change",
    );
    await click("Run scan");
    const adjusted = await download();
    assert.notDeepEqual(scan.plot.points, adjusted.plot.points);
    await click("Record in notebook");
    console.log(
      id,
      scan.subtitle,
      scan.plot.points.length,
      "points, setting response verified",
    );
  }
  await click("Notebook");
  const final = await download();
  assert.deepEqual(final.items, initial.items);
  for (const { name } of Object.values(research))
    assert.ok(final.log.some((s) => s.includes(name)));
  assert.deepEqual(problems, []);
  console.log(
    "All scans left the original and reacted samples unchanged. Eight results recorded.",
  );
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(11000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.cues = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const samples = this.buffer.getChannelData(0);
      window.cues.push({
        duration: this.buffer.duration,
        peak: samples.reduce((a, b) => Math.max(a, Math.abs(b)), 0),
      });
      return start.apply(this, args);
    };
  });
  await page.goto(process.env.LAB_URL || "http://localhost:3000");
  await page.getByTitle("Reset lab").click();
  await page.getByText("Restore sample solutions", { exact: true }).click();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const cues = () => page.evaluate(() => window.cues);
  await click("Pour");
  await click("Pour into Flask B");
  await page.waitForTimeout(450);
  await page.screenshot({ path: "effect.png" });
  assert.equal((await cues())[0].duration, 2.2);
  await click("Stir");
  await click("Sound effects");
  await click("Stir");
  assert.equal((await cues()).length, 2);
  await page.reload();
  await page
    .locator('button[aria-label="Sound effects"][aria-pressed="false"]')
    .waitFor();
  await click("Sound effects");
  await click("Reset lab");
  await click("Empty glassware");
  for (const text of ["Sodium bicarbonate", "Hydrochloric acid"]) {
    await page
      .locator(".list button")
      .filter({ hasText: text })
      .first()
      .click();
    await click("Add to Beaker A");
  }
  await page.waitForTimeout(620);
  await page.screenshot({ path: "gas.png" });
  assert.equal((await cues())[1].duration, 2.6);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("Stir");
  assert.equal((await cues()).length, 3);
  for (const cue of await cues()) assert.ok(cue.peak > 0 && cue.peak < 1);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(500);
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 360),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Effects, mute, reload, reduced motion and mobile header passed",
    await cues(),
  );
} finally {
  await browser.close();
}

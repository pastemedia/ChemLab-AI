import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(11000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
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
  await p.goto("http://localhost:3000");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const cues = () => p.evaluate(() => window.cues);
  await click("Pour");
  await click("Pour into Flask B");
  await p.waitForTimeout(450);
  await p.screenshot({ path: "effect.png" });
  assert.equal((await cues())[0].duration, 2.2);
  await click("Stir");
  await click("Sound effects");
  await click("Stir");
  assert.equal((await cues()).length, 2);
  await p.reload();
  await p
    .locator('button[aria-label="Sound effects"][aria-pressed="false"]')
    .waitFor();
  await click("Sound effects");
  await click("Reset lab");
  await click("Empty glassware");
  for (const text of ["Sodium bicarbonate", "Hydrochloric acid"]) {
    await p.locator(".list button").filter({ hasText: text }).first().click();
    await click("Add to Beaker A");
  }
  await p.waitForTimeout(620);
  await p.screenshot({ path: "gas.png" });
  assert.equal((await cues())[1].duration, 2.6);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await click("Stir");
  assert.equal((await cues()).length, 3);
  for (const cue of await cues()) assert.ok(cue.peak > 0 && cue.peak < 1);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.waitForTimeout(500);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= 360),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Effects, mute, reload, reduced motion and mobile header passed",
    await cues(),
  );
} finally {
  await browser.close();
}

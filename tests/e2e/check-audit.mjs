import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const browser = await launchBrowser();
const page = await browser.newPage({
  viewport: { width: 1366, height: 820 },
  reducedMotion: "reduce",
});
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
page.setDefaultTimeout(20000);
try {
  await page.goto(process.env.LAB_URL || "http://localhost:3000");
  await page.waitForFunction(() => document.querySelector(".tag")?.style.left);
  const tag = page.locator(".tag").first();
  const rect = await tag.boundingBox();
  const x = rect.x + rect.width / 2;
  const y = rect.y - 125;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 45, y, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction(
    (start) =>
      document.querySelector(".tag").getBoundingClientRect().x < start - 20,
    rect.x,
  );
  const notes = page.locator("textarea");
  await click("Notebook");
  await notes.fill("Keep this observation");
  await click("Close");
  await click("Undo");
  await click("Notebook");
  assert.equal(await notes.inputValue(), "Keep this observation");
  await click("Close");
  await click("Reset lab");
  await click("Empty glassware");
  await click("Undo");
  await click("Notebook");
  assert.equal(await notes.inputValue(), "Keep this observation");
  await click("Close");
  await click("Redo");
  await click("Notebook");
  assert.equal(await notes.inputValue(), "");
  await notes.fill("Latest observation");
  await click("Close");
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".tag")?.style.left);
  await click("Notebook");
  assert.equal(await notes.inputValue(), "Latest observation");
  assert.deepEqual(errors, []);
  console.log("3D drag, undo, reset, redo and notebook persistence passed.");
} finally {
  await browser.close();
}

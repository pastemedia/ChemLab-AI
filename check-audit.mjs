import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const p = await browser.newPage({
  viewport: { width: 1366, height: 820 },
  reducedMotion: "reduce",
});
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const click = (name) => p.getByRole("button", { name, exact: true }).click();
p.setDefaultTimeout(20000);
try {
  await p.goto(process.env.LAB_URL || "http://localhost:3000");
  await p.waitForFunction(() => document.querySelector(".tag")?.style.left);
  const tag = p.locator(".tag").first();
  const rect = await tag.boundingBox();
  const x = rect.x + rect.width / 2,
    y = rect.y - 125;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x - 45, y, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(
    (start) =>
      document.querySelector(".tag").getBoundingClientRect().x < start - 20,
    rect.x,
  );
  const notes = p.locator("textarea");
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
  await p.waitForTimeout(400);
  await p.reload();
  await p.waitForFunction(() => document.querySelector(".tag")?.style.left);
  await click("Notebook");
  assert.equal(await notes.inputValue(), "Latest observation");
  assert.deepEqual(errors, []);
  console.log("3D drag, undo, reset, redo and notebook persistence passed.");
} finally {
  await browser.close();
}

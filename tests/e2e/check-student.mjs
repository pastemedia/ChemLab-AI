import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchBrowser } from "./browser.mjs";
const browser = await launchBrowser();
const root = process.env.LAB_URL || "http://localhost:3000";
const url = root + "/?fallback2d=1";
const failures = [];
function check(ok, message) {
  console.log(ok ? "PASS" : "FAIL", message);
  if (!ok) failures.push(message);
}
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => failures.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const close = () => page.keyboard.press("Escape");
  async function download(name) {
    const pending = page.waitForEvent("download");
    await click(name);
    return readFile(await (await pending).path(), "utf8");
  }
  await page.goto(url);
  const notes = page.locator("dialog textarea");
  await click("Notebook");
  const startup = await page.evaluate(() =>
    performance.getEntriesByType("resource").map((entry) => entry.name),
  );
  check(
    !startup.some((url) =>
      /\/(?:three-vendor-|r3f-vendor-|Explorer-|Scene-)/.test(url),
    ),
    "2D startup defers 3D and ChemGraph bundles",
  );
  const note = 'Observation, "trial A"\nSecond line';
  await notes.fill(note);
  const csv = await download("Export CSV");
  check(
    csv.includes('Observation, ""trial A""\nSecond line'),
    "Notebook CSV preserves quoted multiline observations",
  );
  await close();
  check(
    await page
      .getByTitle("Notebook", { exact: true })
      .evaluate((el) => el === document.activeElement),
    "Escape restores keyboard focus",
  );
  await page.locator(".library .list button").first().click();
  const amount = page.locator("dialog input[type=number]");
  check(
    await page.getByRole("spinbutton", { name: "Amount (mL)" }).isVisible(),
    "Dose input has an accessible name",
  );
  for (const value of ["-5", "0", "251"]) {
    await amount.fill(value);
    await click("Add to Beaker A");
    check(
      (await amount.isVisible()) &&
        (await amount.evaluate((el) => !el.validity.valid)),
      "Reject " + value + " mL",
    );
  }
  await amount.fill("10");
  await click("Add to Beaker A");
  await click("Experiment");
  await page.getByLabel("Receiving vessel").selectOption("1");
  await page.getByLabel("Feed per interval").selectOption("v0");
  await click("Run experiment");
  await page.getByText(/Not enough liquid/).waitFor();
  await page.getByLabel("Intervals", { exact: true }).fill("4");
  await click("Run experiment");
  const slider = page.getByRole("slider", { name: "Interval" });
  await slider.press("End");
  await click("Apply interval 4 to bench");
  async function snapshot() {
    await click("Notebook");
    const lab = JSON.parse(await download("Export JSON"));
    await close();
    return lab;
  }
  const after = await snapshot();
  check(
    after.items.map((v) => v.ml).join() === "6,4" && after.notes === note,
    "Recover from excess transfer, apply 4 mL and retain observations",
  );
  await click("Undo");
  const undone = await snapshot();
  check(
    undone.items.map((v) => v.ml).join() === "10,0",
    "Undo restores both samples",
  );
  await click("Redo");
  await page.waitForTimeout(450);
  await page.reload();
  await page.locator(".bench-2d").waitFor();
  await page.waitForTimeout(450);
  const saved = await snapshot();
  check(
    saved.items.map((v) => v.ml).join() === "6,4" && saved.notes === note,
    "Redo and reload restore both samples and notes",
  );
  await page.goto(url + "&unknown=titration&seed=4242");
  await page.locator(".tag", { hasText: "Unknown Acid" }).waitFor();
  await close();
  const assignment = await snapshot();
  check(
    assignment.assignment?.answer === "[hidden]" &&
      assignment.items
        .filter((v) => v.mystery)
        .every((v) => !Object.keys(v.q).length),
    "Shared assignment JSON masks solution",
  );
  await click("Notebook");
  await notes.fill("Assignment observation");
  await close();
  await page.waitForTimeout(450);
  await page.reload();
  await page.locator(".tag", { hasText: "Unknown Acid" }).waitFor();
  await close();
  check(
    (await snapshot()).notes === "Assignment observation",
    "Shared assignment restores its own work on reload",
  );
  await page.goto(url + "&unknown=cation");
  await page.getByRole("dialog", { name: "Challenges" }).waitFor();
  const randomSeed = new URL(page.url()).searchParams.get("seed");
  await page.reload();
  await page.getByRole("dialog", { name: "Challenges" }).waitFor();
  await close();
  const random = await snapshot();
  check(
    Number(randomSeed) > 0 &&
      random.assignment.seed === Number(randomSeed) &&
      !random.notes,
    "Unseeded assignment keeps its generated sample and a separate notebook",
  );
  await page.goto(url);
  await page.locator(".bench-2d").waitFor();
  await page.waitForTimeout(450);
  const back = await snapshot();
  check(
    back.notes === note && back.items.map((v) => v.ml).join() === "6,4",
    "Shared assignment leaves personal bench and observations intact",
  );
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    await page.waitForTimeout(250);
    const problems = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll("header button,.tools button,.bar button"),
      )
        .filter((el) => el.offsetWidth)
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.left < 0 ||
            r.right > innerWidth ||
            !el.contains(
              document.elementFromPoint(
                r.left + r.width / 2,
                r.top + r.height / 2,
              ),
            )
          );
        })
        .map((el) => el.title || el.textContent),
    );
    check(
      !problems.length,
      width + " px controls reachable " + problems.join(", "),
    );
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}

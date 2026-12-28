import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const url = process.env.LAB_URL || "http://localhost:3000";
const browser = await launchBrowser();
const errors = [];
const consoleErrors = [];

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(18000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  // Simulate a browser exposing a stalled on-device LanguageModel API.
  await page.addInitScript(() => {
    window.LanguageModel = {
      availability: () => new Promise(() => {}),
      create: () => new Promise(() => {}),
    };
  });

  await page.goto(url);
  await page.locator(".bench canvas").waitFor();

  const click = (name) => page.getByRole("button", { name, exact: true }).click();

  // 1. Desktop 1280x800 Inspector warning text is not clipped vertically.
  const panelBox = await page.locator("aside.right .panel").first().boundingBox();
  const warnBox = await page.locator("aside.right .panel .warn").first().boundingBox();
  assert.ok(panelBox && warnBox, "Inspector panel and warning should be visible");
  assert.ok(
    warnBox.y + warnBox.height <= panelBox.y + panelBox.height + 1,
    `Inspector warning clipped: warnBottom=${warnBox.y + warnBox.height}, panelBottom=${panelBox.y + panelBox.height}`,
  );

  // 2. Lab Tutor answers immediately even when window.LanguageModel hangs.
  await click("Lab tutor");
  await click("Mass and yield");
  await page.getByText(/Local tutor · Alchemist Engine/).first().waitFor({ timeout: 2000 });
  assert.equal(await page.getByText("Checking…").count(), 0);

  await page.getByLabel("Chemistry question").fill("Why did a solid form?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByText(/Ksp/).first().waitFor({ timeout: 2000 });
  assert.equal(await page.getByText("Checking…").count(), 0);
  await click("Close");

  // 3. ChemGraph OpenStax link styling, RDKit Local SMILES (CCO), and offline PubChem (caffeine).
  await click("ChemGraph");
  await page.locator(".graph summary").click();
  const linkColor = await page.locator(".graph a").first().evaluate((el) => getComputedStyle(el).color);
  assert.equal(linkColor, "rgb(112, 72, 236)", "ChemGraph reference link should use var(--purple)");

  await click("Structure");
  await click("Local SMILES");
  await click("Analyse");
  await page.getByText(/46\.069 g\/mol/).waitFor();
  await page.locator('.structuregrid img[alt="RDKit molecular structure"]').waitFor();

  await click("PubChem");
  await page.context().setOffline(true);
  await page.getByLabel("Structure query").fill("caffeine");
  await click("Look up");
  await page.getByText(/PubChem CID 2519/).waitFor();
  await page.context().setOffline(false);
  await click("Close");

  // 4. Newly added dataset chemicals can be searched and added from the bench sidebar.
  const searchInput = page.getByPlaceholder("Search chemicals...");
  for (const term of ["Caffeine", "CaCO3", "Ammonia", "Gold"]) {
    await searchInput.fill(term);
    const firstMatch = page.locator(".list button").first();
    await firstMatch.waitFor();
    await firstMatch.click();
    await page.getByRole("button", { name: /^Add to / }).click();
  }
  await searchInput.fill("");

  // 5. Mobile header touch targets at 390x844 and zero overflow at 360x800.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const headerHeights = await page.locator("header button").evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const style = getComputedStyle(button);
        return style.display !== "none" && style.visibility !== "hidden";
      })
      .map((button) => ({
        title: button.getAttribute("title") || button.getAttribute("aria-label"),
        height: button.getBoundingClientRect().height,
        width: button.getBoundingClientRect().width,
      })),
  );
  assert.ok(headerHeights.length >= 6, "Expected visible mobile header buttons");
  for (const item of headerHeights) {
    assert.ok(
      item.height >= 42,
      `Header button ${item.title} too short: ${item.height}px`,
    );
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(300);
  const overflow360 = await page.evaluate(
    () => document.documentElement.scrollWidth <= 360,
  );
  assert.ok(overflow360, "Mobile 360x800 viewport has horizontal overflow");

  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
  console.log("UX regression checks passed (Inspector, Tutor hang, RDKit, PubChem, dataset chemicals, mobile targets).");
} finally {
  await browser.close();
}

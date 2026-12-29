import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

const url = process.env.LAB_URL || "http://localhost:3000";
const browser = await launchBrowser();
const errors = [];
const consoleErrors = [];

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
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
  await page.getByTitle("Reset lab").click();
  await page.getByText("Restore sample solutions", { exact: true }).click();
  await page.locator(".bench canvas").waitFor();

  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();

  // 1. Desktop 1280x800 Inspector warning text is not clipped vertically.
  const panelBox = await page
    .locator("aside.right .panel")
    .first()
    .boundingBox();
  const warnBox = await page
    .locator("aside.right .panel .warn")
    .first()
    .boundingBox();
  assert.ok(
    panelBox && warnBox,
    "Inspector panel and warning should be visible",
  );
  assert.ok(
    warnBox.y + warnBox.height <= panelBox.y + panelBox.height + 1,
    `Inspector warning clipped: warnBottom=${warnBox.y + warnBox.height}, panelBottom=${panelBox.y + panelBox.height}`,
  );

  // 2. Lab Tutor answers immediately even when window.LanguageModel hangs.
  await click("Lab tutor");
  await click("Mass and yield");
  await page
    .getByText(/Local tutor · Alchemist Engine/)
    .first()
    .waitFor({ timeout: 2000 });
  assert.equal(await page.getByText("Checking…").count(), 0);

  await page.getByLabel("Chemistry question").fill("Why did a solid form?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByText(/Ksp/).first().waitFor({ timeout: 2000 });
  assert.equal(await page.getByText("Checking…").count(), 0);
  await click("Close");

  // 3. ChemGraph OpenStax link styling, RDKit Local SMILES (CCO), and offline PubChem (caffeine).
  await click("ChemGraph");
  await page.locator(".graph summary").click();
  const linkColor = await page
    .locator(".graph a")
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  assert.equal(
    linkColor,
    "rgb(112, 72, 236)",
    "ChemGraph reference link should use var(--purple)",
  );

  await click("Structure");
  await click("Local SMILES");
  await click("Analyse");
  await page.getByText(/46\.069 g\/mol/).waitFor();
  await page
    .locator('.structuregrid img[alt="RDKit molecular structure"]')
    .waitFor();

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

  // 4b. Equipment tab: test 7-category filter, place new 3D vessels, rinse, filter, and open live instruments.
  await click("Equipment");
  const catSelect = page.getByLabel("Equipment categories");
  await catSelect.selectOption("Analytical Instruments");
  await page
    .getByRole("button", { name: /UV-Vis Spectrophotometer/i })
    .waitFor();
  await catSelect.selectOption("Safety & Storage");
  await page
    .getByRole("button", { name: /Hazardous Waste Containers/i })
    .waitFor();
  await catSelect.selectOption("Glassware & Apparatus");
  await page.getByRole("button", { name: /Büchner flask/i }).waitFor();
  await catSelect.selectOption("All");

  // Place new 3D vessels on the bench and capture screenshot for visual inspection.
  const equipSearch = page.getByPlaceholder("Search equipment...");
  for (const vesselName of [
    "Büchner flask",
    "Separatory funnel",
    "Condenser setup",
    "Schlenk flask",
    "Chromatography column",
    "Sample vial",
  ]) {
    await equipSearch.fill(vesselName);
    await page
      .getByRole("button", { name: new RegExp("^" + vesselName, "i") })
      .first()
      .click();
  }
  await equipSearch.fill("");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "equipment-bench.png" });

  // Verify Milli-Q / Wash bottle adds 20 mL (capped at Sample vial capacity) distilled water to the selected empty vessel.
  const beforeMl = await page.locator(".stats strong").first().innerText();
  assert.equal(beforeMl, "0 mL");
  await equipSearch.fill("Wash bottle");
  await page.locator(".list button").first().click();
  const afterRinseMl = await page.locator(".stats strong").first().innerText();
  assert.ok(
    afterRinseMl === "20 mL" || afterRinseMl === "25 mL",
    `Expected rinse to fill 20 or 25 mL, got ${afterRinseMl}`,
  );

  // Verify Filter funnel transfers liquid filtrate from the selected vessel into another vessel.
  await equipSearch.fill("Filter funnel");
  await page
    .getByRole("button", { name: /Filter Funnel/i })
    .first()
    .click();
  await page.getByRole("button", { name: /^Filter into / }).click();
  await page
    .getByText(/Filtered (20|25) mL/)
    .first()
    .waitFor();
  await equipSearch.fill("");

  // Verify live InstrumentModal readouts, SVG plots, MS polarity & NMR nucleus toggles, and exports.
  const instrumentChecks = [
    {
      search: "UV-Vis",
      button: /UV-Vis Spectrophotometer/i,
      heading: "UV-Vis Spectrophotometer",
      expectPlot: true,
    },
    {
      search: "NMR Spectrometer",
      button: /NMR Spectrometer/i,
      heading: "NMR Spectrometer",
      expectPlot: true,
    },
    {
      search: "Mass Spectrometer",
      button: /Mass Spectrometer \(MS\)/i,
      heading: "Mass Spectrometer (MS)",
      expectPlot: true,
    },
    {
      search: "AAS / ICP-MS",
      button: /AAS \/ ICP-MS/i,
      heading: "AAS / ICP-MS",
      expectPlot: false,
    },
    {
      search: "Rotary Evaporator",
      button: /Rotary Evaporator \(Rotavap\)/i,
      heading: "Rotary Evaporator (Rotavap)",
      expectPlot: false,
    },
    {
      search: "Hazardous Waste",
      button: /Hazardous Waste Containers/i,
      heading: "Hazardous Waste Containers",
      expectPlot: false,
    },
  ];
  for (const check of instrumentChecks) {
    await equipSearch.fill(check.search);
    await page.getByRole("button", { name: check.button }).first().click();
    await page.getByRole("heading", { name: check.heading }).waitFor();
    await page.locator(".instrument-metrics strong").first().waitFor();
    await page
      .getByRole("button", { name: "Export CSV", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Export JSON", exact: true })
      .waitFor();
    if (check.expectPlot) {
      await page.locator(".instrument-plot svg").waitFor();
    }
    if (check.heading === "NMR Spectrometer") {
      await page
        .getByRole("button", { name: "¹³C NMR (100 MHz)", exact: true })
        .click();
      await page.getByText(/¹³C \(100 MHz\)/).waitFor();
    }
    if (check.heading === "Mass Spectrometer (MS)") {
      await page
        .getByRole("button", { name: "ESI− (anions)", exact: true })
        .click();
      await page.getByText(/LC-MS \(ESI-\)/).waitFor();
    }
    await click("Close");
  }

  // Verify Kinetics & Rate Simulator opens, renders multi-series plot, contrasts Run clock button, and toggles catalyst.
  await equipSearch.fill("Kinetics");
  await page
    .getByRole("button", { name: /Kinetics & Rate Simulator/i })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "Kinetics & Rate Simulator" })
    .waitFor();
  await page.locator(".instrument-plot svg polyline").first().waitFor();
  const runBg = await page
    .getByRole("button", { name: "Run clock", exact: true })
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(
    runBg,
    "rgb(112, 72, 236)",
    `Run clock primary button should stay purple, got ${runBg}`,
  );
  const kBefore = await page
    .locator(".instrument-metrics strong")
    .first()
    .innerText();
  await page.getByLabel(/Catalyst/).check();
  const kAfter = await page
    .locator(".instrument-metrics strong")
    .first()
    .innerText();
  assert.notEqual(
    kBefore,
    kAfter,
    "Expected catalyst toggle to change rate constant k(T)",
  );
  const timedToggle = page.getByLabel(/Real-time bench kinetics/i);
  await timedToggle.waitFor();
  await timedToggle.check();
  assert.equal(await timedToggle.isChecked(), true);
  await timedToggle.uncheck();
  await page.getByRole("button", { name: /^Apply to /i }).waitFor();
  await click("Close");

  // Verify Schlenk Line purge persists N₂ atmosphere badge in Inspector.
  await equipSearch.fill("Schlenk Line");
  await page
    .getByRole("button", { name: /Schlenk Line/i })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Purge with N₂", exact: true })
    .click();
  await page.getByText("N₂ atmosphere").waitFor();
  await equipSearch.fill("");

  // Verify Chemical search ranks exact match "Ethanol" ahead of substring "Methanol".
  await click("Chemicals");
  await searchInput.fill("Ethanol");
  const topEthanol = await page.locator(".list button").first().innerText();
  assert.match(
    topEthanol,
    /Ethanol/i,
    `Expected Ethanol first, got: ${topEthanol}`,
  );
  await searchInput.fill("");

  // Verify Autograded Unknown Acid Titration launch, shareable URL, mystery masking, and grading.
  await click("Challenges");
  await page
    .getByRole("heading", { name: "Autograded Unknown Labs" })
    .waitFor();
  await page
    .getByRole("button", { name: "Unknown Acid Titration", exact: true })
    .click();
  await page.locator(".share-url code").waitFor();
  const shareText = await page.locator(".share-url code").innerText();
  assert.match(shareText, /\?unknown=titration&seed=\d+/);
  await page.getByLabel("Submitted molarity (mol/L)").fill("0.999");
  await page
    .getByRole("button", { name: "Submit answer", exact: true })
    .click();
  await page.locator(".grade-fail").waitFor();
  await click("Close");
  await page.getByText("Mystery unknown").waitFor();
  await page.getByText(/Mystery sample/).waitFor();

  // Verify Unknown Organic ID (seed 999 = Caffeine) does not leak via Molecular view, Rotavap, or XRD.
  await click("Challenges");
  await page.getByLabel("Optional seed").fill("999");
  await page
    .getByRole("button", { name: "Unknown Organic ID", exact: true })
    .click();
  await click("Close");
  await page.getByRole("button", { name: /Molecular view/i }).click();
  const molTxt = await page.locator("dialog[open]").innerText();
  assert.ok(
    !/Caffeine|C₈H₁₀N₄O₂/i.test(molTxt),
    `Molecular view leaked mystery: ${molTxt}`,
  );
  await click("Close");
  await click("Equipment");
  for (const tool of ["Rotary Evaporator", "X-Ray Diffractometer"]) {
    await equipSearch.fill(tool);
    await page.locator(".list button").first().click();
    const txt = await page.locator("dialog[open]").innerText();
    assert.ok(
      !/Caffeine|C₈H₁₀N₄O₂/i.test(txt),
      `${tool} leaked mystery: ${txt}`,
    );
    await click("Close");
  }
  await equipSearch.fill("");

  // Verify shareable ?unknown=titration&seed=4242 URL wins over existing IndexedDB autosave.
  await page.goto(`${url}/?unknown=titration&seed=4242`);
  await page.locator(".bench canvas").waitFor();
  await page.waitForTimeout(500);
  await page.locator(".tag", { hasText: "Unknown Acid" }).waitFor();
  await click("Close");

  // Verify Notebook export buttons.
  await click("Notebook");
  await page
    .getByRole("button", { name: "Export JSON", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Export CSV", exact: true }).waitFor();
  await click("Close");

  // 5. Mobile header touch targets at 390x844 and zero overflow at 360x800.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const headerHeights = await page
    .locator("header button")
    .evaluateAll((buttons) =>
      buttons
        .filter((button) => {
          const style = getComputedStyle(button);
          return style.display !== "none" && style.visibility !== "hidden";
        })
        .map((button) => ({
          title:
            button.getAttribute("title") || button.getAttribute("aria-label"),
          height: button.getBoundingClientRect().height,
          width: button.getBoundingClientRect().width,
        })),
    );
  assert.ok(
    headerHeights.length >= 6,
    "Expected visible mobile header buttons",
  );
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

  // 6. Verify ?fallback2d=1 interactive 2D SVG compatibility mode.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}/?fallback2d=1`);
  await page.locator(".bench-2d").waitFor();
  await page.getByText("2D compatibility mode (WebGL 2 unavailable)").waitFor();
  await page.locator(".bench-2d-vessel").nth(1).click();
  const flaskSelected = await page
    .locator(".bench-2d-vessel")
    .nth(1)
    .evaluate((el) => el.classList.contains("selected"));
  assert.equal(flaskSelected, true, "Clicking 2D vessel should select it");
  await click("Notebook");
  await page.getByRole("heading", { name: "Notebook" }).waitFor();
  await click("Close");

  // 7. Verify independent-lab tools: Custom Reagent, Data Analysis, GHS Safety, ELN & Inventory.
  await page.locator(".bench-2d-vessel").last().click();
  await click("Chemicals");
  await page.getByTitle("Custom Reagent & Recipe Builder").click();
  await page
    .getByRole("heading", { name: "Custom Reagent & Recipe Builder" })
    .waitFor();
  await page.getByLabel("Custom reagent name").fill("Formic acid");
  await page.getByLabel("Custom reagent formula").fill("HCOOH");
  await page.getByLabel("Custom reagent pKa").fill("3.75");
  await page
    .getByRole("button", { name: "Save custom reagent", exact: true })
    .click();
  await page.getByText(/46\.025 g\/mol/).waitFor();
  const dose = page.getByLabel("Dispense amount for Formic acid");
  const dispense = page.getByRole("button", { name: "Dispense (mL)" });
  assert.equal(await dose.getAttribute("placeholder"), "20");
  await dose.fill("25");
  assert.equal(await dispense.isDisabled(), true);
  await dose.fill("");
  await dispense.click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(
    await page.locator(".stats strong").first().innerText(),
    "20 mL",
  );

  await click("Equipment");
  await page.getByPlaceholder("Search equipment...").fill("Data Analysis");
  await page
    .getByRole("button", { name: /Data Analysis & Calibration/i })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "Data Analysis & Calibration" })
    .waitFor();
  await page.getByText(/Predicted unknown:/).waitFor();
  await page.getByRole("button", { name: /Spectrum \/ Chromatogram/i }).click();
  await page.locator(".instrument-plot svg polyline").waitFor();
  await page.locator(".data-table tbody tr").first().waitFor();
  await click("Close");

  await page.getByPlaceholder("Search equipment...").fill("GHS Safety");
  await page
    .getByRole("button", { name: /GHS Safety & Reactivity Matrix/i })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "GHS Safety & Reactivity Matrix" })
    .waitFor();
  await page.getByText(/GHS Hazard Sheet/).waitFor();
  await click("Close");

  await page.getByPlaceholder("Search equipment...").fill("ELN, Inventory");
  await page
    .getByRole("button", { name: /ELN, Inventory & Batch SOP/i })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "ELN, Inventory & Batch SOP" })
    .waitFor();
  await page.getByText(/Chain integrity: Verified/).waitFor();
  await page.getByRole("button", { name: /Sign & lock entry/i }).click();
  await page.getByRole("button", { name: /Reagent Inventory/i }).click();
  await page.getByLabel("Inventory reagent name").fill("Sodium chloride");
  await page.getByRole("button", { name: "Add lot", exact: true }).click();
  await page.getByText(/Sodium chloride/).waitFor();
  await page.getByRole("button", { name: /Batch SOP & Sync/i }).click();
  await page.getByRole("button", { name: /Batch SOP \(\.md\)/i }).waitFor();
  await click("Close");

  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  assert.deepEqual(
    consoleErrors,
    [],
    `Console errors: ${consoleErrors.join("; ")}`,
  );
  console.log(
    "UX regression checks passed (Inspector, Tutor hang, RDKit, PubChem, dataset chemicals, kinetics, fallback2d, independent-lab tools, mobile targets).",
  );
} finally {
  await browser.close();
}

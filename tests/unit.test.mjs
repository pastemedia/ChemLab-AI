import test from "node:test";
import assert from "node:assert/strict";
import {
  aqueous,
  daviesGamma,
  kspAtTemp,
  pKw,
  redox,
  solveCoupledEquilibrium,
} from "../src/equilibrium.ts";
import {
  add,
  bath,
  effectiveWaterMl,
  evaporate,
  extractPhase,
  isBiphasic,
  library,
  lyophilize,
  ph,
  sediment,
  tint,
  transfer,
  vessel,
} from "../src/chemistry.ts";
import { cue, synth } from "../src/effects.ts";
import { ChemGraph, records, stockIds } from "../src/graph.ts";
import { balance, parseFormula } from "../src/formula.ts";
import { AlchemistEngine } from "../src/engine.ts";
import { start, upgrade } from "../src/data.ts";
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_ITEMS,
  VESSEL_CATALOG,
} from "../src/equipment.ts";
import { analyzeWithInstrument } from "../src/instruments.ts";
import { simulateNmrSpectrum } from "../src/nmr.ts";
import {
  detectKineticsReaction,
  KINETICS_REACTIONS,
  rateConstant,
  simulateKinetics,
  stepBenchKinetics,
} from "../src/kinetics.ts";
import { createUnknownLab, gradeUnknown } from "../src/unknowns.ts";
import {
  computeCustomMolarity,
  computePrepRecipe,
  createCustomReagent,
  dispenseCustomReagent,
} from "../src/customReagents.ts";
import {
  detectAndIntegratePeaks,
  fitCalibrationCurve,
  parseCsvTable,
  parseJcampDx,
  predictUnknownConcentration,
  SAMPLE_DATASETS,
} from "../src/dataAnalysis.ts";
import { checkIncompatibilities, getGhsProfile } from "../src/safety.ts";
import {
  appendElnEntry,
  buildBatchSopMarkdown,
  deductInventory,
  inventoryStatus,
  verifyElnChain,
} from "../src/eln.ts";
import { classify, explainSample, predict } from "../src/tutor.ts";
import {
  createMemoTool,
  isUsableCompound,
  matchesEntry,
} from "../src/structure-utils.ts";

const make = () => vessel("Beaker", 1, 0, 0);
const dose = (a, f, n = 10) => {
  const i = library.findIndex((e) => e[0] === f);
  assert.ok(i >= 0, f);
  add(a, i, n);
};

test("equivalence, temperature rise and subsequent base excess", () => {
  const a = make();
  dose(a, "HCl");
  assert.ok(Math.abs(ph(a) - 1) < 1e-7);
  dose(a, "NaOH");
  assert.ok(Math.abs(ph(a) - pKw(a.temp) / 2) < 1e-7);
  assert.ok(a.temp > 22);
  dose(a, "KOH");
  assert.ok(ph(a) > 12);
});

test("indicator responds to neutralisation", () => {
  const a = make();
  dose(a, "NaOH");
  dose(a, "PhPh", 1);
  const pink = tint(a);
  dose(a, "HCl");
  assert.notEqual(tint(a), pink);
});

test("carbonate releases gas on second equivalent", () => {
  const a = make();
  dose(a, "Na₂CO₃");
  dose(a, "HCl");
  assert.equal(a.gas, 0);
  dose(a, "HCl");
  assert.equal(a.gas, 1);
});

test("precipitation, decanting, acid redissolution", () => {
  const a = make(),
    b = make();
  dose(a, "CuSO₄");
  dose(a, "NaOH", 20);
  bath(a, 25);
  assert.ok(a.q["Cu(OH)₂_s"] < 1 && a.q["Cu(OH)₂_s"] > 0.9999);
  assert.ok(
    Math.abs(((a.q.Cu / a.ml) * (a.q.OH / a.ml) ** 2) / 2.2e-20 - 1) < 1e-6,
  );
  transfer(a, b, 15);
  assert.equal(b.q.SO4, 0.5);
  assert.equal(a.q.SO4, 0.5);
  assert.equal(b.q["Cu(OH)₂_s"], undefined);
  dose(a, "HCl", 20);
  assert.ok(Math.abs(a.q.Cu + b.q.Cu - 1) < 1e-9);
});

test("metal displacement conserves metal atoms", () => {
  const a = make();
  dose(a, "AgNO₃");
  dose(a, "Cu", 1);
  assert.equal(a.q.Ag_s, 1);
  assert.equal(a.q.Cu, 0.5);
  assert.equal(a.q.Cu_s, 0.5);
});

test("invalid transfers leave both vessels unchanged", () => {
  const a = make(),
    b = make();
  dose(a, "NaCl", 100);
  dose(b, "H₂O", 240);
  const old = structuredClone([a, b]);
  for (const n of [NaN, 0, -1, 15, 200]) assert.throws(() => transfer(a, b, n));
  assert.deepEqual([a, b], old);
});

test("salt saturation and dilution", () => {
  const a = make();
  dose(a, "NaCl (s)", 10);
  dose(a, "H₂O", 1);
  assert.ok(a.q.salt_s > 3);
  dose(a, "H₂O");
  assert.equal(a.q.Na, 10);
});

test("reagent pair coverage and charge conservation", () => {
  const charge = {
    Br: -1,
    Li: 1,
    Sr: 2,
    Ac: -1,
    Na: 1,
    K: 1,
    H: 1,
    Ag: 1,
    Cu: 2,
    Mg: 2,
    Fe: 2,
    Fe3: 3,
    Ba: 2,
    Zn: 2,
    Ca: 2,
    Cl: -1,
    OH: -1,
    SO4: -2,
    NO3: -1,
    CO3: -2,
    HCO3: -1,
    I: -1,
    MnO4: -1,
  };
  let count = 0;
  for (let i = 0; i < library.length; i++)
    for (let j = 0; j < library.length; j++) {
      let v = make();
      add(v, i, 7);
      add(v, j, 11);
      if (i < j && v.events.some((e) => !e.startsWith("Dissolution"))) count++;
      let sum = 0;
      for (let [k, n] of Object.entries(v.q)) {
        assert.ok(n > 0);
        sum += n * (ChemGraph.get(k)?.charge ?? charge[k] ?? 0);
      }
      assert.ok(Math.abs(sum) < 1e-8, [i, j, sum].join(","));
    }
  assert.ok(count >= 25);
  console.log(count, "unique reacting pairs");
});

test("animation flags follow the current reaction and not stale history", () => {
  const v = make();
  dose(v, "HCl");
  dose(v, "NaHCO₃");
  assert.ok(cue("Pour", v).gas);
  assert.equal(cue("Stir").gas, false);
  dose(v, "CuSO₄");
  dose(v, "KOH");
  assert.equal(cue("Pour", v).gas, false);
  assert.ok(cue("Pour", v).settle);
});

test("all sound cues have an audible signal with headroom", () => {
  for (const action of ["Stir", "Pour", "Heat", "Cool", "Solid"]) {
    const samples = synth(cue(action));
    const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    assert.ok(peak > 0.02 && peak < 1);
  }
});

test("element and compound coverage, graph integrity and stock composition", () => {
  const all = [...records.values()];
  assert.equal(all.filter((e) => e.kind === "Element").length, 118);
  assert.ok(
    new Set(
      all
        .filter((e) => !e.charge && Object.keys(e.counts).length > 1)
        .map((e) => e.formula),
    ).size >= 100,
  );
  for (const e of all) {
    assert.ok(e.mass > 0);
    for (const l of ChemGraph.related(e.id))
      assert.ok(l.entry.links.some((link) => link.id === e.id));
  }
  for (const [i, key] of stockIds.entries()) {
    const e = ChemGraph.get(key);
    assert.equal(e.stock, i);
    if (!e.links.some((l) => l.label === "Dissociates into")) continue;
    const v = make();
    add(v, i, 10);
    const atoms = {};
    for (const [k, n] of Object.entries(v.q)) {
      for (const [a, c] of Object.entries(ChemGraph.get(k).counts))
        atoms[a] = (atoms[a] || 0) + n * c;
    }
    assert.deepEqual(atoms, e.counts, key);
  }
});

test("nested groups, hydrates, explicit charges and invalid syntax", () => {
  assert.deepEqual(parseFormula("K4[Fe(CN)6]").counts, {
    K: 4,
    Fe: 1,
    C: 6,
    N: 6,
  });
  assert.ok(Math.abs(parseFormula("CuSO₄·5H₂O").mass - 249.68) < 0.02);
  assert.equal(parseFormula("SO4^2-").charge, -2);
  assert.equal(parseFormula("Fe³⁺").charge, 3);
  for (const bad of ["Xx", "Na0", "H2O)", "(NaCl", "...", "5H2O", "Li()"])
    assert.throws(() => parseFormula(bad));
  assert.deepEqual(
    balance(["Fe", "O2"].map(parseFormula), ["Fe2O3"].map(parseFormula)),
    [4, 3, 2],
  );
});

test("copper hydroxide yield, spectator ions and threshold", () => {
  const a = make();
  dose(a, "CuSO₄", 25);
  dose(a, "NaOH", 50);
  assert.ok(Math.abs(a.steps[0].outputs[0].grams - 0.2439) < 0.0001);
  assert.deepEqual(
    a.steps[0].inputs.map((t) => t.coefficient),
    [1, 2],
  );
  assert.equal(a.q.SO4, 2.5);
  assert.equal(a.q.Na, 5);
  const sample = { q: { Ag: 1e-5, Cl: 1e-5 }, ml: 100, temp: 25 };
  const r = AlchemistEngine.evaluate(sample);
  assert.equal(r.steps.length, 0);
  assert.match(r.notes.join(""), /does not exceed/);
  assert.notEqual(r.q, sample.q);
});

test("weak acid titration, unsupported chemistry and freezing", () => {
  const a = make();
  dose(a, "CH₃COOH");
  assert.ok(Math.abs(ph(a) - 2.88) < 0.02);
  dose(a, "NaOH", 5);
  assert.ok(Math.abs(ph(a) - 4.745) < 0.01);
  const b = make();
  dose(b, "KMnO₄");
  assert.equal(b.status, "unknown");
  const c = make();
  dose(c, "H₂O");
  bath(c, -5);
  assert.ok(c.frozen);
  assert.throws(() => dose(c, "NaCl"));
  bath(c, 5);
  assert.ok(Math.abs(ph(c) - pKw(5) / 2) < 1e-7);
});

test("each reaction conserves atoms and charge across all pairs", () => {
  const total = (terms) => {
    const sums = { charge: 0 };
    for (const t of terms) {
      const e = ChemGraph.get(t.id);
      sums.charge += t.coefficient * e.charge;
      for (const [element, n] of Object.entries(e.counts))
        sums[element] = (sums[element] || 0) + t.coefficient * n;
    }
    return sums;
  };
  for (let i = 0; i < library.length; i++)
    for (let j = i; j < library.length; j++) {
      const v = make();
      add(v, i, 10);
      add(v, j, 20);
      for (const s of v.steps)
        assert.deepEqual(total(s.inputs), total(s.outputs), s.equation);
    }
});

test("legacy lab data retains quantities and text explanations", () => {
  const old = start();
  delete old.selected;
  old.items[0].events = ["Precipitation|legacy equation|legacy explanation"];
  for (const a of old.items) {
    delete a.steps;
    delete a.notes;
    delete a.status;
    delete a.frozen;
  }
  const restored = upgrade(old);
  assert.equal(restored.selected, 0);
  assert.deepEqual(restored.items[0].q, old.items[0].q);
  assert.deepEqual(restored.items[0].events, old.items[0].events);
  assert.deepEqual(restored.items[0].steps, []);
  dose(restored.items[0], "NaOH");
  assert.equal(restored.items[0].steps[0].kind, "Precipitation");
});

test("upgrade rejects corrupted, empty, or malformed saved labs", () => {
  const badSaves = [
    null,
    undefined,
    "invalid",
    {},
    { items: [] },
    { items: [{ type: "Beaker", id: 0 }] },
    {
      items: [{ type: "Beaker", id: 0, x: 0, z: 0, ml: -5, temp: 22, q: {} }],
    },
    {
      items: [
        { type: "Beaker", id: 0, x: 0, z: 0, ml: 10, temp: 22, q: { Na: -1 } },
      ],
    },
    {
      items: [{ type: "Beaker", id: 0, x: NaN, z: 0, ml: 10, temp: 22, q: {} }],
    },
    {
      items: [{ type: "Beaker", id: 0, x: 0, z: 0, ml: 10, temp: 22, q: [] }],
    },
  ];
  for (const bad of badSaves) {
    assert.throws(() => upgrade(bad), /Corrupted saved lab data/);
  }
});

test("sediment reflects the most abundant solid species", () => {
  const a = make();
  a.q = { "Cu(OH)₂_s": 0.1, AgI_s: 2.5 };
  assert.equal(sediment(a), "#ffdf4e");

  const b = make();
  b.q = { AgI_s: 0.2, "Cu(OH)₂_s": 1.8 };
  assert.equal(sediment(b), "#39bcef");

  const c = make();
  c.q = { Cu_s: 1, Ag_s: 0.1 };
  assert.equal(sediment(c), "#bd643d");

  const d = make();
  d.q = { Ag_s: 1 };
  assert.equal(sediment(d), "#7b8293");
});

test("structure utilities validate compounds, match formulas and memoize with retry", async () => {
  const valid = {
    CID: 702,
    Title: "Ethanol",
    MolecularFormula: "C2H6O",
    MolecularWeight: "46.07",
    SMILES: "CCO",
  };
  assert.equal(isUsableCompound(valid), true);
  assert.equal(isUsableCompound({ ...valid, CID: -1 }), false);
  assert.equal(isUsableCompound({ ...valid, SMILES: "" }), false);
  assert.equal(isUsableCompound(null), false);

  const ethanolEntry = ChemGraph.lookup("Ethanol");
  assert.equal(matchesEntry(ethanolEntry, valid), true);
  assert.equal(
    matchesEntry(ethanolEntry, { ...valid, MolecularFormula: "CH4O" }),
    false,
  );

  let calls = 0;
  let shouldFail = false;
  const cached = createMemoTool(async (key) => {
    calls++;
    await Promise.resolve();
    if (shouldFail) throw Error("transient");
    return key + ":" + calls;
  }, 2);

  // Deduplicates concurrent calls for the same key.
  const [r1, r2] = await Promise.all([cached("CCO"), cached("CCO")]);
  assert.equal(r1, r2);
  assert.equal(calls, 1);

  // LRU eviction when exceeding limit (2).
  await cached("O");
  await cached("CC");
  await cached("CCO");
  assert.equal(calls, 4);

  // Failed calls are evicted so subsequent retries execute again.
  shouldFail = true;
  await assert.rejects(() => cached("CCC"), /transient/);
  shouldFail = false;
  const recovered = await cached("CCC");
  assert.equal(recovered, "CCC:6");
});

test("molecular examples require matching spectator ions", () => {
  const v = make();
  dose(v, "CuSO₄", 25);
  dose(v, "NaOH", 50);
  assert.equal(v.steps[0].molecular, "CuSO₄ + 2NaOH → Cu(OH)₂ + Na₂SO₄");
  assert.equal(
    AlchemistEngine.evaluate({ q: { Cu: 1, OH: 2 }, ml: 100, temp: 22 })
      .steps[0].molecular,
    undefined,
  );
});

test("two precipitates share a finite supply of silver ions", () => {
  const r = AlchemistEngine.evaluate({
    q: { Ag: 1, Cl: 1, Br: 1, Na: 2, NO3: 1 },
    temp: 25,
    ml: 50,
  });
  const q = r.q;
  assert.equal(r.notes.length, 0);
  assert.ok(Math.abs(q.Ag + q.AgCl_s + q.AgBr_s - 1) < 1e-9);
  assert.ok(Math.abs((q.Ag * q.Br) / 2500 / 5.4e-13 - 1) < 1e-7);
  assert.ok(Math.abs((q.Ag * q.Cl) / 2500 / 1.8e-10 - 1) < 1e-7);
});

test("dilution dissolves an existing precipitate, preserving atoms", () => {
  const r = AlchemistEngine.evaluate({
    q: { AgCl_s: 0.001 },
    temp: 25,
    ml: 200,
  });
  assert.equal(r.steps[0].kind, "Dissolution");
  assert.equal(r.q.AgCl_s, undefined);
  assert.equal(r.q.Ag, 0.001);
  assert.equal(r.q.Cl, 0.001);
});

test("neutral water varies with temperature and redox energy has the expected sign", () => {
  assert.equal(aqueous({ q: {}, temp: 25, ml: 10 }).ph, 7);
  assert.ok(Math.abs(aqueous({ q: {}, temp: 50, ml: 10 }).ph - 6.63) < 1e-8);
  const { deltaG, logK } = redox(1.103, 2, 25);
  assert.ok(Math.abs(deltaG + 212.84) < 0.1 && Math.abs(logK - 37.29) < 0.05);
});

test("tutor routes local questions to a separate quantitative prediction", () => {
  const v = make();
  dose(v, "CuSO₄", 25);
  const old = structuredClone(v);
  const copy = predict(v, 1, 50);
  assert.deepEqual(v, old);
  assert.equal(classify("Why did a solid form?"), "solid");
  assert.equal(classify("What is the pH?"), "acid");
  assert.equal(classify("functional groups of ethanol"), "structure");
  assert.match(explainSample(copy, "yield"), /0.2439/);
  assert.match(explainSample(copy, "solid"), /Ksp/);
  assert.throws(() => predict(v, 0, 260));
  assert.deepEqual(v, old);
});

test("limiting acid consumes only its stoichiometric share of a solid carbonate", () => {
  for (const acid of ["H", "HAc"]) {
    const r = AlchemistEngine.evaluate({
      ml: 50,
      temp: 22,
      q: { "CaCO₃_s": 1, [acid]: 0.5, ...(acid === "H" ? { Cl: 0.5 } : {}) },
    });
    assert.equal(r.gas, 0.25);
    assert.equal(r.q[acid], undefined);
    assert.ok(Math.abs(r.q.Ca + r.q["CaCO₃_s"] - 1) < 1e-9);
    assert.ok(Math.abs(r.q.CO3 + r.q["CaCO₃_s"] + r.gas - 1) < 1e-9);
    assert.ok(!r.notes.some((t) => t.includes("Iteration limit")));
  }
});

test("transfers conserve trace solutes and clear empty source warnings", () => {
  const a = make(),
    b = make();
  dose(a, "HCl", 10);
  a.q.H = a.q.Cl = 1e-10;
  transfer(a, b, 5);
  assert.equal(a.q.H, 5e-11);
  transfer(a, b, 5);
  assert.equal(b.q.H, 1e-10);
  assert.deepEqual(a.q, {});
  assert.equal(a.warning, "");
});

test("every non-ion ChemGraph record and PubChem seed compound is selectable on the bench", () => {
  for (const entry of records.values()) {
    if (entry.kind === "Ion") continue;
    assert.ok(
      typeof entry.stock === "number" &&
        entry.stock >= 0 &&
        entry.stock < library.length,
      `Missing bench stock for ${entry.id} (${entry.name})`,
    );
  }
  for (const name of [
    "Caffeine",
    "Aspirin",
    "Phenethylamine",
    "Oxygen",
    "Benzene",
    "Ammonia",
    "Ethanol",
    "Gold",
    "Calcium carbonate",
    "Carbon dioxide",
  ]) {
    const entry = ChemGraph.lookup(name);
    assert.ok(entry && entry.stock !== undefined, `Expected stock for ${name}`);
  }
});

test("newly added dataset solids, hydrates, ammonia, organics, gases and elements work on the bench", () => {
  // CaCO3 (s) + HCl -> CO2 evolution
  const carbonate = make();
  dose(carbonate, "CaCO₃ (s)", 1);
  dose(carbonate, "HCl", 20);
  assert.equal(carbonate.gas, 1);
  assert.equal(carbonate.q["CaCO₃_s"], undefined);
  assert.equal(carbonate.q.Ca, 1);

  // CuSO4·5H2O dissolves in water and precipitates Cu(OH)2 with NaOH
  const hydrate = make();
  dose(hydrate, "H₂O", 50);
  dose(hydrate, "CuSO₄·5H₂O", 2);
  assert.equal(hydrate.q.Cu, 2);
  assert.equal(hydrate.q.SO4, 2);
  dose(hydrate, "NaOH", 40);
  assert.ok(hydrate.q["Cu(OH)₂_s"] > 1.999);

  // Aqueous NH3 produces weak-base alkaline pH (~11.13 at 0.10 M, 25 °C) and turns PhPh pink
  const ammonia = make();
  dose(ammonia, "NH₃", 50);
  dose(ammonia, "PhPh", 1);
  bath(ammonia, 25);
  assert.ok(
    Math.abs(ph(ammonia) - 11.13) < 0.02,
    `Unexpected NH3 pH: ${ph(ammonia)}`,
  );
  assert.equal(tint(ammonia), "#ff339e");

  // Caffeine, Aspirin, Benzene, O2 and Au
  const misc = make();
  const caffIdx = library.findIndex((row) => row[1] === "Caffeine");
  const aspIdx = library.findIndex((row) => row[1] === "Aspirin");
  const benzIdx = library.findIndex((row) => row[1] === "Benzene");
  const o2Idx = library.findIndex((row) => row[1] === "Oxygen");
  const auIdx = library.findIndex((row) => row[1] === "Gold");
  assert.ok([caffIdx, aspIdx, benzIdx, o2Idx, auIdx].every((i) => i >= 0));
  add(misc, caffIdx, 1);
  add(misc, aspIdx, 1);
  add(misc, benzIdx, 5);
  add(misc, o2Idx, 2);
  add(misc, auIdx, 3);
  assert.equal(misc.ml, 5);
  assert.equal(sediment(misc), "#d9b44a");
  assert.equal(ChemGraph.get("ref:C8H10N4O2").formula, "C₈H₁₀N₄O₂");
  assert.equal(ChemGraph.get("element:Au").formula, "Au");
});

test("all 18 equipment vessel types and 8 categories are complete", () => {
  assert.equal(VESSEL_CATALOG.length, 18);
  for (const [index, spec] of VESSEL_CATALOG.entries()) {
    const created = vessel(spec.type, index, 0, 0);
    assert.equal(created.type, spec.type);
    assert.equal(created.cap, spec.cap);
    assert.ok(spec.footprint > 0);
    assert.ok(spec.labelOffset > 0);
  }
  const nonAllCategories = EQUIPMENT_CATEGORIES.filter((cat) => cat !== "All");
  assert.equal(nonAllCategories.length, 8);
  for (const category of nonAllCategories) {
    const count =
      EQUIPMENT_ITEMS.filter((item) => item.category === category).length +
      VESSEL_CATALOG.filter((spec) => spec.categories.includes(category))
        .length;
    assert.ok(count > 0, `Category ${category} has no items`);
  }
});

test("evaporation concentrates solution and precipitates CaSO4 above Ksp", () => {
  const sample = make();
  dose(sample, "H₂O", 100);
  // CaSO4 Ksp = 2.4e-5 (sqrt ≈ 4.90 mM)
  sample.q.Ca = 0.3;
  sample.q.Cl = 0.6;
  sample.q.Na = 0.6;
  sample.q.SO4 = 0.3;
  // At 99 mL: [Ca]=[SO4]=3.03 mM => Qsp = 9.2e-6 < 2.4e-5 (no precipitate)
  evaporate(sample, 1);
  assert.equal(sample.q["CaSO₄_s"], undefined);
  // Evaporate down to 20 mL at 25 °C: [Ca]=[SO4]=15 mM => Qsp = 2.25e-4 > Ksp (precipitates ~0.202 mmol)
  evaporate(sample, 79);
  bath(sample, 25);
  assert.equal(sample.ml, 20);
  assert.ok(
    sample.q["CaSO₄_s"] > 0.2,
    `Expected CaSO4 precipitate, got ${sample.q["CaSO₄_s"]}`,
  );
  assert.ok(Math.abs(sample.q.Ca + sample.q["CaSO₄_s"] - 0.3) < 1e-8);
});

test("lyophilization removes all solvent while conserving dissolved solutes", () => {
  const sample = make();
  dose(sample, "CuSO₄", 20);
  const cuBefore = sample.q.Cu;
  const so4Before = sample.q.SO4;
  lyophilize(sample);
  assert.equal(sample.ml, 0);
  assert.equal(sample.frozen, false);
  assert.equal(sample.status, "dry");
  assert.equal(sample.q.Cu, cuBefore);
  assert.equal(sample.q.SO4, so4Before);
  assert.throws(() => lyophilize(sample));
});

test("deterministic instrument reports return live metrics and rows across categories", () => {
  const sample = vessel("Beaker", 0, 0, 0);
  dose(sample, "CuSO₄", 20);
  dose(sample, "NaOH", 40);
  const ethIdx = library.findIndex((row) => row[1] === "Ethanol");
  assert.ok(ethIdx >= 0);
  add(sample, ethIdx, 5);
  const other = vessel("Flask", 1, 2, 0);
  dose(other, "HCl", 10);

  for (const id of [
    "ms",
    "uvvis",
    "aas-icpms",
    "ph-conductivity",
    "xrd",
    "ftir",
    "ppe",
    "waste",
  ]) {
    const report = analyzeWithInstrument(id, sample, [sample, other]);
    assert.equal(report.id, id);
    assert.ok(report.title.length > 0, `Missing title for ${id}`);
    assert.ok(report.metrics.length > 0, `Missing metrics for ${id}`);
    assert.ok(report.rows.length > 0, `Missing rows for ${id}`);
  }
});

test("filtration transfers dissolved ions while retaining precipitates and solid elements", () => {
  const source = vessel("Flask", 1, 0, 0);
  const filtrate = vessel("Volumetric flask", 2, 2, 0);
  dose(source, "CuSO₄", 20);
  dose(source, "NaOH", 40);
  const auIndex = library.findIndex((row) => row[1] === "Gold");
  assert.ok(auIndex >= 0);
  add(source, auIndex, 2);
  assert.ok(source.q["Cu(OH)₂_s"] > 1.999);
  assert.equal(source.q["element:Au"], 2);

  transfer(source, filtrate, source.ml);

  assert.equal(source.ml, 0);
  assert.equal(filtrate.ml, 60);
  assert.ok(source.q["Cu(OH)₂_s"] > 1.999);
  assert.equal(source.q["element:Au"], 2);
  assert.equal(filtrate.q["Cu(OH)₂_s"], undefined);
  assert.equal(filtrate.q["element:Au"], undefined);
  assert.ok(Math.abs(filtrate.q.Na - 4) < 1e-9);
  assert.ok(Math.abs(filtrate.q.SO4 - 2) < 1e-9);
});

test("ph-conductivity avoids H+/OH- double-counting and reports Davies activity pH", () => {
  const a = make();
  dose(a, "HCl", 50); // 0.10 M HCl
  bath(a, 25);
  const report = analyzeWithInstrument("ph-conductivity", a, [a]);
  const iRow = report.rows.find((r) => r.name.includes("Ionic strength"));
  const kRow = report.rows.find((r) => r.name.includes("conductivity"));
  const eq = aqueous(a);
  assert.ok(eq);
  assert.ok(Math.abs(eq.ionicStrength - 0.1) < 1e-6, `I=${eq.ionicStrength}`);
  assert.ok(
    eq.activityPh > 1.0 && eq.activityPh < 1.2,
    `activityPh=${eq.activityPh}`,
  );
  assert.ok(
    daviesGamma(1, 0.1) < 0.85 && daviesGamma(2, 0.1) < daviesGamma(1, 0.1),
  );
  assert.match(iRow.value, /^0\.1 mol\/L$/);
  // 0.10 * (349.6 + 76.3) = 42.59 mS/cm
  const kappa = parseFloat(kRow.value);
  assert.ok(Math.abs(kappa - 42.59) < 0.15, `Unexpected κ=${kappa}`);
});

test("pure organic solvents use true molar density, exact mass, and non-aqueous pH", () => {
  const benz = make();
  const benzIdx = library.findIndex((row) => row[1] === "Benzene");
  assert.ok(benzIdx >= 0);
  add(benz, benzIdx, 25);
  assert.equal(benz.ml, 25);
  assert.equal(effectiveWaterMl(benz), 0);
  assert.equal(ph(benz), null);
  // 25 mL * 0.876 g/mL = 21.90 g
  const bal = analyzeWithInstrument("balance", benz, [benz]);
  const mass = parseFloat(bal.metrics[0].value);
  assert.ok(Math.abs(mass - 21.9) < 0.1, `Unexpected benzene mass ${mass}`);

  const eth = make();
  const ethIdx = library.findIndex((row) => row[1] === "Ethanol");
  add(eth, ethIdx, 25);
  assert.ok(Math.abs(eth.q["ref:C2H5OH"] / 25 - 17.13) < 0.05);
});

test("evaporate and lyophilize strip volatile organics while conserving non-volatile solutes", () => {
  const a = make();
  const ethIdx = library.findIndex((row) => row[1] === "Ethanol");
  const caffIdx = library.findIndex((row) => row[1] === "Caffeine");
  dose(a, "H₂O", 25);
  add(a, ethIdx, 10);
  add(a, caffIdx, 2);
  evaporate(a, 10);
  assert.equal(a.q["ref:C2H5OH"], undefined);
  assert.equal(a.q["ref:C8H10N4O2"], 2);
  assert.ok(Math.abs(effectiveWaterMl(a) - 25) < 0.05);

  const b = make();
  const aceIdx = library.findIndex((row) => row[1] === "Acetone");
  add(b, aceIdx, 15);
  add(b, caffIdx, 3);
  lyophilize(b);
  assert.equal(b.ml, 0);
  assert.equal(b.q["ref:C3H6O"], undefined);
  assert.equal(b.q["ref:C8H10N4O2"], 3);
});

test("active metals evolve H2 gas in strong acid with exothermic rise", () => {
  const zn = make();
  dose(zn, "HCl", 50); // 5 mmol H+
  dose(zn, "Zn", 2); // 2 mmol Zn (limiting)
  assert.ok(Math.abs(zn.gas - 2) < 1e-8);
  assert.ok(Math.abs(zn.q.Zn - 2) < 1e-8);
  assert.ok(Math.abs(zn.q.H - 1) < 1e-8);
  assert.ok(zn.temp > 23);

  const fe = make();
  dose(fe, "HCl", 40);
  dose(fe, "Fe", 1);
  assert.ok(Math.abs(fe.gas - 1) < 1e-8);
  assert.ok(Math.abs(fe.q.Fe - 1) < 1e-8);
});

test("coordination complexes dissolve Cu(OH)2 in NH3 and Zn(OH)2 in excess OH-", () => {
  const cu = make();
  dose(cu, "CuSO₄", 10);
  dose(cu, "NaOH", 20);
  assert.ok(cu.q["Cu(OH)₂_s"] > 0.99);
  dose(cu, "NH₃", 50); // 5 mmol NH3
  assert.equal(cu.q["Cu(OH)₂_s"], undefined);
  assert.ok(cu.q["Cu(NH3)4"] > 0.99);
  assert.notEqual(tint(cu), "#009ffc");

  const zn = make();
  dose(zn, "ZnSO₄", 10); // 1 mmol Zn2+
  dose(zn, "NaOH", 20); // 2 mmol OH- -> Zn(OH)2
  assert.ok(zn.q["Zn(OH)₂_s"] > 0.99);
  // Push [OH-] well above 0.05 M to form [Zn(OH)4]2-
  zn.q.Na = (zn.q.Na || 0) + 10;
  zn.q.OH = (zn.q.OH || 0) + 10;
  bath(zn, 25);
  assert.equal(zn.q["Zn(OH)₂_s"], undefined);
  assert.ok(zn.q["Zn(OH)4"] > 0.99);
});

test("polyprotic acids, NH4Cl hydrolysis, and freezing-point depression work quantitatively", () => {
  const h3po4 = make();
  dose(h3po4, "H₂O", 50);
  h3po4.q["ref:H3PO4"] = 5; // 5 mmol / 50 mL = 0.10 M H3PO4 -> pH ~1.63
  const phP = ph(h3po4);
  assert.ok(phP > 1.5 && phP < 1.85, `Unexpected H3PO4 pH: ${phP}`);

  const nh4cl = make();
  dose(nh4cl, "H₂O", 100);
  nh4cl.q.NH4 = 10;
  nh4cl.q.Cl = 10;
  bath(nh4cl, 25);
  assert.ok(
    Math.abs(ph(nh4cl) - 5.13) < 0.05,
    `Unexpected NH4Cl pH: ${ph(nh4cl)}`,
  );

  const brine = make();
  dose(brine, "H₂O", 50);
  brine.q.Na = 50; // 1.0 M NaCl (total 2 M ions -> ΔTf ≈ 3.72 °C)
  brine.q.Cl = 50;
  bath(brine, -2);
  assert.equal(brine.frozen, false);
  bath(brine, -5);
  assert.equal(brine.frozen, true);
});

test("van 't Hoff Ksp shifts in the thermodynamically correct direction with temperature", () => {
  assert.ok(
    kspAtTemp("AgCl_s", 1.8e-10, 80) > kspAtTemp("AgCl_s", 1.8e-10, 25),
  );
  assert.ok(
    kspAtTemp("CaSO₄_s", 2.4e-5, 80) < kspAtTemp("CaSO₄_s", 2.4e-5, 25),
  );
  assert.equal(kspAtTemp("AgCl_s", 1.8e-10, 25), 1.8e-10);
});

test("biphasic extractPhase partitions aspirin into benzene while keeping NaCl aqueous", () => {
  const sep = vessel("Separatory funnel", 1, 0, 0);
  const receiver = vessel("Flask", 2, 2, 0);
  dose(sep, "H₂O", 25);
  dose(sep, "NaCl", 10);
  const benzIdx = library.findIndex((row) => row[1] === "Benzene");
  const aspIdx = library.findIndex((row) => row[1] === "Aspirin");
  add(sep, benzIdx, 25);
  add(sep, aspIdx, 1);
  assert.equal(isBiphasic(sep), true);

  extractPhase(sep, receiver, "organic");
  assert.equal(isBiphasic(sep), false);
  assert.equal(receiver.q.Na, undefined);
  assert.equal(receiver.q.Cl, undefined);
  assert.ok(
    receiver.q["ref:C9H8O4"] > 0.9,
    `Expected aspirin in organic layer, got ${receiver.q["ref:C9H8O4"]}`,
  );
  assert.ok(sep.q.Na > 0.99 && sep.q.Cl > 0.99);
});

test("upgraded instruments emit plots, ESI polarity filtering, M+2 clusters, optical rotation, and full safety checks", () => {
  const sample = make();
  dose(sample, "NaCl", 20);
  dose(sample, "PhPh", 1);
  dose(sample, "NaOH", 20);
  const caffIdx = library.findIndex((row) => row[1] === "Caffeine");
  const glucIdx = library.findIndex((row) => row[1] === "Glucose");
  add(sample, caffIdx, 2);
  add(sample, glucIdx, 5);

  const msPos = analyzeWithInstrument("ms", sample, [sample], {
    msMode: "ESI+",
  });
  const msNeg = analyzeWithInstrument("ms", sample, [sample], {
    msMode: "ESI-",
  });
  assert.equal(msPos.plot?.kind, "sticks");
  assert.equal(msNeg.plot?.kind, "sticks");
  assert.ok(msPos.rows.some((r) => r.name.includes("Na⁺")));
  assert.ok(!msPos.rows.some((r) => r.name.includes("Cl⁻")));
  assert.ok(
    msNeg.rows.some((r) => r.name.includes("³⁷Cl")),
    "Expected M+2 ³⁷Cl isotope peak",
  );

  const uv = analyzeWithInstrument("uvvis", sample, [sample]);
  assert.equal(uv.plot?.kind, "curve");
  assert.ok(uv.rows.some((r) => r.name.includes("Caffeine")));
  assert.ok(uv.rows.some((r) => r.value.includes("saturated")));

  const ftir = analyzeWithInstrument("ftir", sample, [sample]);
  assert.equal(ftir.plot?.kind, "curve");
  assert.equal(ftir.plot?.reverseX, true);

  const hplc = analyzeWithInstrument("hplc", sample, [sample]);
  assert.equal(hplc.plot?.kind, "curve");

  const polar = analyzeWithInstrument("melting-polarimeter", sample, [sample]);
  assert.ok(
    polar.metrics[1].value.startsWith("+") &&
      polar.metrics[1].value !== "+0.000°",
  );

  // Safety checks on alkali metal, heavy metal, and actinide.
  const haz = make();
  haz.q["element:Na"] = 1;
  haz.q["element:Hg"] = 1;
  haz.q["element:U"] = 1;
  const waste = analyzeWithInstrument("waste", haz, [haz]);
  const emerg = analyzeWithInstrument("emergency", haz, [haz]);
  assert.match(waste.rows[0].detail, /Radioactive/);
  assert.match(emerg.metrics[0].value, /Class D/);
});

test("organic synthesis pathways conserve atoms and yield expected products", () => {
  // 1. Fischer Esterification (AcOH + EtOH + H+ at 70 °C -> ~67% EtOAc)
  const ester = make();
  dose(ester, "H₂O", 10);
  dose(ester, "HCl", 5);
  ester.q.HAc = 10;
  ester.q["ref:C2H5OH"] = 10;
  bath(ester, 70);
  assert.ok(Math.abs(ester.q["ref:CH3COOC2H5"] - 6.7) < 0.05);
  assert.ok(Math.abs(ester.q.HAc - 3.3) < 0.05);

  // 2. Aspirin synthesis (Salicylic acid + Acetic anhydride + H+ at 60 °C)
  const asp = make();
  asp.ml = 20;
  asp.q.H = 0.5;
  asp.q.Cl = 0.5;
  asp.q["ref:C7H6O3"] = 5;
  asp.q["ref:C4H6O3"] = 5;
  bath(asp, 60);
  assert.ok(Math.abs(asp.q["ref:C9H8O4"] - 5) < 1e-6);
  assert.ok(Math.abs(asp.q.HAc - 5) < 1e-6);

  // 3. Ester saponification (EtOAc + NaOH at 65 °C -> Ac- + EtOH)
  const sap = make();
  dose(sap, "NaOH", 50); // 5 mmol OH-
  sap.q["ref:CH3COOC2H5"] = 5;
  bath(sap, 65);
  assert.equal(sap.q["ref:CH3COOC2H5"], undefined);
  assert.ok(Math.abs(sap.q.Ac - 5) < 1e-6);
  assert.ok(Math.abs(sap.q["ref:C2H5OH"] - 5) < 1e-6);

  // 4. Benzoic acid-base extraction workup
  const ba = make();
  dose(ba, "NaOH", 20); // 2 mmol OH-
  ba.q["ref:C7H6O2"] = 2;
  bath(ba, 25);
  assert.ok(Math.abs(ba.q.Benzoate - 2) < 1e-6);
  dose(ba, "HCl", 20);
  assert.ok(Math.abs(ba.q["ref:C7H6O2"] - 2) < 1e-6);

  // 5. Peroxide oxidation of Ethanol & Isopropanol at 60 °C
  const ox = make();
  ox.ml = 20;
  ox.q["ref:C2H5OH"] = 3;
  ox.q["ref:C3H8O"] = 2;
  ox.q["ref:H2O2"] = 5;
  bath(ox, 60);
  assert.ok(Math.abs(ox.q["ref:C2H4O"] - 3) < 1e-6);
  assert.ok(Math.abs(ox.q["ref:C3H6O"] - 2) < 1e-6);
});

test("predicted 1H/13C NMR generates multiplet plots and masks names on mystery vessels", () => {
  const eth = make();
  const ethIdx = library.findIndex((row) => row[1] === "Ethanol");
  add(eth, ethIdx, 10);

  const h1 = simulateNmrSpectrum(eth, "1H");
  const c13 = simulateNmrSpectrum(eth, "13C");
  assert.equal(h1.plot.reverseX, true);
  assert.equal(h1.plot.xMax, 12);
  assert.equal(c13.plot.xMax, 220);
  assert.ok(h1.rows.some((r) => r.detail.startsWith("q,")));
  assert.ok(h1.rows.some((r) => r.detail.startsWith("t,")));
  assert.ok(c13.rows.some((r) => r.value.includes("58.2")));

  const rep = analyzeWithInstrument("nmr", eth, [eth], { nmrNucleus: "13C" });
  assert.equal(rep.plot?.xMax, 220);

  // Mystery masking hides Ethanol across NMR, MS, and UV-Vis
  eth.mystery = true;
  const mysNmr = analyzeWithInstrument("nmr", eth, [eth], { nmrNucleus: "1H" });
  const mysMs = analyzeWithInstrument("ms", eth, [eth], { msMode: "ESI+" });
  assert.ok(!mysNmr.rows.some((r) => r.name.includes("Ethanol")));
  assert.ok(!mysMs.rows.some((r) => r.name.includes("Ethanol")));
});

test("Arrhenius RK4 kinetics simulator accelerates with temp, catalyst, and microwave while conserving mass", () => {
  const rxn = KINETICS_REACTIONS[0];
  const k25 = rateConstant(rxn, 25, false, false);
  const k80 = rateConstant(rxn, 80, false, false);
  const kCat = rateConstant(rxn, 25, true, false);
  const kMw = rateConstant(rxn, 25, false, true);
  assert.ok(k80 > k25 * 10);
  assert.ok(kCat > k25 * 5);
  assert.ok(kMw > k25 * 2);

  const sim = simulateKinetics({
    reactionId: "saponification",
    tempC: 40,
    a0: 0.1,
    b0: 0.1,
    durationSec: 120,
  });
  const aSeries = sim.series.find((s) => s.name === "EtOAc");
  const pSeries = sim.series.find((s) => s.name === "EtOH");
  assert.ok(aSeries && pSeries);
  for (let i = 0; i < aSeries.points.length; i++) {
    assert.ok(Math.abs(aSeries.points[i].c + pSeries.points[i].c - 0.1) < 1e-5);
  }

  const v = make();
  v.q["ref:C7H6O3"] = 1;
  v.q["ref:C4H6O3"] = 1;
  assert.equal(detectKineticsReaction(v), "aspirin");
});

test("deterministic unknown labs mask identity, reproduce from seed, and autograde accurately", () => {
  const tit1 = createUnknownLab("titration", 4242);
  const tit2 = createUnknownLab("titration", 4242);
  assert.equal(tit1.assignment.answer, tit2.assignment.answer);
  assert.equal(tit1.items[0].mystery, true);

  const truth = Number(tit1.assignment.answer);
  assert.equal(
    gradeUnknown(tit1.assignment, String(truth * 1.02)).passed,
    true,
  );
  assert.equal(
    gradeUnknown(tit1.assignment, String(truth * 1.15)).passed,
    false,
  );

  const cat = createUnknownLab("cation", 777);
  assert.equal(cat.items[0].mystery, true);
  assert.equal(
    gradeUnknown(cat.assignment, cat.assignment.answer).passed,
    true,
  );
  assert.equal(gradeUnknown(cat.assignment, "Wrong").passed, false);

  const org = createUnknownLab("organic", 999);
  assert.equal(org.items[0].mystery, true);
  assert.equal(
    gradeUnknown(org.assignment, org.assignment.answer).passed,
    true,
  );
  assert.equal(gradeUnknown(org.assignment, "Not it").passed, false);
});

test("mystery vessels mask secret identities across XRD, rotavap, lyophilizer, and synthesis views", () => {
  const org = createUnknownLab("organic", 999);
  const target = org.items[0];
  assert.equal(target.mystery, true);
  for (const id of [
    "xrd",
    "rotavap",
    "lyophilizer",
    "schlenk-line",
    "glovebox",
    "autoclave",
    "desiccator",
    "retort-stand",
  ]) {
    const rep = analyzeWithInstrument(id, target, org.items);
    const serialized = JSON.stringify(rep);
    assert.ok(
      !/Caffeine|C₈H₁₀N₄O₂/i.test(serialized),
      `Spoiler leaked in ${id}: ${serialized}`,
    );
  }
});

test("coupled simultaneous equilibrium solver handles pH-dependent solubility, complexation, and Davies salt effect", () => {
  // 1. CaCO3 dissolves far more at low pH than high pH.
  const lowPh = solveCoupledEquilibrium({
    ml: 100,
    temp: 25,
    q: { "CaCO₃_s": 1, H: 1.5, Cl: 1.5 },
  });
  const highPh = solveCoupledEquilibrium({
    ml: 100,
    temp: 25,
    q: { "CaCO₃_s": 1, Na: 1, OH: 1 },
  });
  assert.equal(lowPh.converged, true);
  assert.equal(highPh.converged, true);
  assert.ok(lowPh.residual < 1e-9);
  assert.ok(highPh.residual < 1e-9);
  assert.ok(
    lowPh.speciation.Ca > highPh.speciation.Ca * 10,
    `Expected CaCO3 far more soluble at low pH: low=${lowPh.speciation.Ca}, high=${highPh.speciation.Ca}`,
  );

  // 2. AgCl dissolves in excess NH3 as Ag(NH3)2+.
  const agNh3 = solveCoupledEquilibrium({
    ml: 100,
    temp: 25,
    q: { AgCl_s: 0.5, "ref:NH3": 100 },
  });
  assert.equal(agNh3.converged, true);
  assert.ok(agNh3.speciation["Ag(NH3)2"] > 0.45);
  assert.ok(agNh3.solids["AgCl_s"] < 0.05);

  // 3. Cu(OH)2 in excess NH3 converges with [Cu(NH3)4]2+ dominating free Cu2+.
  const cuNh3 = solveCoupledEquilibrium({
    ml: 100,
    temp: 25,
    q: { "Cu(OH)₂_s": 0.05, "ref:NH3": 100 },
  });
  assert.equal(
    cuNh3.converged,
    true,
    `Cu(OH)2+NH3 did not converge: residual=${cuNh3.residual}`,
  );
  assert.ok(
    cuNh3.speciation["Cu(NH3)4"] > (cuNh3.speciation.Cu || 0) * 1e6,
    `Expected [Cu(NH3)4]2+ to dominate free Cu2+: complex=${cuNh3.speciation["Cu(NH3)4"]}, free=${cuNh3.speciation.Cu}`,
  );

  // 4. Davies ionic strength salt effect increases CaSO4 solubility in 0.2 M NaCl vs pure water.
  const pureCaSO4 = solveCoupledEquilibrium(
    { ml: 100, temp: 25, q: { "CaSO₄_s": 5 } },
    { useActivities: true },
  );
  const saltyCaSO4 = solveCoupledEquilibrium(
    { ml: 100, temp: 25, q: { "CaSO₄_s": 5, Na: 20, Cl: 20 } },
    { useActivities: true },
  );
  assert.ok(
    saltyCaSO4.speciation.Ca > pureCaSO4.speciation.Ca,
    `Expected Davies salt effect to raise CaSO4 solubility: salt=${saltyCaSO4.speciation.Ca}, pure=${pureCaSO4.speciation.Ca}`,
  );
});

test("coupled bench kinetics defers slow reactions in timed mode and integrates progressively via RK4", () => {
  const v = make();
  const idxHac = library.findIndex((r) => r[1] === "Acetic acid");
  const idxEtOH = library.findIndex((r) => r[1] === "Ethanol");
  const idxHcl = library.findIndex((r) => r[0] === "HCl");

  add(v, idxHac, 20, { deferSlowKinetics: true });
  add(v, idxEtOH, 10, { deferSlowKinetics: true });
  add(v, idxHcl, 5, { deferSlowKinetics: true });
  bath(v, 70, false, { deferSlowKinetics: true });

  assert.equal(v.q["ref:CH3COOC2H5"] ?? 0, 0);
  assert.ok(v.notes.some((n) => /Timed kinetics/i.test(n)));
  const totalAcStart = (v.q.HAc || 0) + (v.q["ref:CH3COOC2H5"] || 0);

  stepBenchKinetics(v, 5);
  const ester5 = v.q["ref:CH3COOC2H5"] || 0;
  assert.ok(
    ester5 > 0,
    `Expected progressive ester formation after 5 s, got ${ester5}`,
  );

  stepBenchKinetics(v, 30);
  const ester35 = v.q["ref:CH3COOC2H5"] || 0;
  assert.ok(
    ester35 >= ester5,
    `Expected ester to increase monotonically: 5s=${ester5}, 35s=${ester35}`,
  );
  assert.ok(
    Math.abs((v.q.HAc || 0) + ester35 - totalAcStart) < 1e-6,
    "Acetate mass balance violated during esterification kinetics",
  );

  // H2O2 decomposition with Fe3+ catalyst evolves more O2 than uncatalysed.
  const idxH2O2 = library.findIndex((r) => r[0] === "H₂O₂");
  const uncatalysed = make();
  add(uncatalysed, idxH2O2, 50, { deferSlowKinetics: true });
  const catalysed = make();
  add(catalysed, idxH2O2, 50, { deferSlowKinetics: true });
  catalysed.q.Fe3 = 0.5;
  catalysed.q.Cl = 1.5;

  stepBenchKinetics(uncatalysed, 60);
  stepBenchKinetics(catalysed, 60);
  assert.ok(
    catalysed.gas > uncatalysed.gas,
    `Expected Fe3+-catalysed H2O2 to evolve more O2: cat=${catalysed.gas}, uncat=${uncatalysed.gas}`,
  );
});

test("custom reagent builder computes molarities, prep recipes, and shifts live pH for weak acids", () => {
  const formic = createCustomReagent({
    name: "Formic acid",
    formula: "HCOOH",
    unit: "M",
    concentration: 0.1,
    pka: [3.75],
  });
  assert.ok(Math.abs(formic.molarMass - 46.025) < 0.05);
  assert.equal(computeCustomMolarity(formic), 0.1);
  const recipe = computePrepRecipe(formic, 250);
  assert.ok(Math.abs(recipe.mmolNeeded - 25) < 1e-8);
  assert.ok(Math.abs(recipe.massGrams - 1.1506) < 0.01);

  const mgMl = createCustomReagent({
    name: "Sodium chloride",
    formula: "NaCl",
    unit: "mg/mL",
    concentration: 58.44,
  });
  assert.ok(Math.abs(computeCustomMolarity(mgMl) - 1.0) < 0.01);

  const wt = createCustomReagent({
    name: "Ethanol 70%",
    formula: "C2H5OH",
    unit: "wt%",
    concentration: 70,
    density: 0.867,
  });
  assert.ok(computeCustomMolarity(wt) > 13 && computeCustomMolarity(wt) < 13.5);

  const neat = createCustomReagent({
    name: "Acetone neat",
    formula: "C3H6O",
    unit: "pure_liquid",
    density: 0.784,
  });
  assert.ok(
    computeCustomMolarity(neat) > 13.4 && computeCustomMolarity(neat) < 13.6,
  );

  const v = make();
  dispenseCustomReagent(v, formic, 100);
  const measuredPh = ph(v);
  assert.ok(
    measuredPh !== null && Math.abs(measuredPh - 2.38) < 0.1,
    `Expected ~2.38 pH for 0.10 M formic acid, got ${measuredPh}`,
  );
});

test("real data analysis fits OLS calibration curves, LOD/LOQ, 95% CI, JCAMP-DX, and peak areas", () => {
  const pts = parseCsvTable(SAMPLE_DATASETS.kmno4_uvvis);
  assert.equal(pts.length, 10);
  const fit = fitCalibrationCurve(pts, { mode: "external" });
  assert.ok(fit.rSquared > 0.999);
  assert.ok(fit.lod > 0 && fit.loq > fit.lod);

  const pred = predictUnknownConcentration(fit, [0.48, 0.482]);
  assert.ok(Math.abs(pred.concentration - 0.2) < 0.01);
  assert.ok(
    pred.ci95 > 0 &&
      pred.lower95 < pred.concentration &&
      pred.upper95 > pred.concentration,
  );

  const stdAdd = fitCalibrationCurve(
    [
      { x: 0, y: 0.2 },
      { x: 1, y: 0.4 },
      { x: 2, y: 0.6 },
      { x: 3, y: 0.8 },
    ],
    { mode: "standard_addition" },
  );
  assert.ok(Math.abs(stdAdd.standardAdditionConc - 1.0) < 1e-8);

  const spec = parseJcampDx(SAMPLE_DATASETS.sample_jcamp);
  assert.ok(spec.points.length >= 20);
  const peaks = detectAndIntegratePeaks(spec.points, {
    thresholdPct: 15,
    invert: true,
  });
  assert.ok(peaks.length >= 1);
  assert.ok(peaks[0].area > 0);
  assert.ok(Math.abs(peaks.reduce((s, p) => s + p.relAreaPct, 0) - 100) < 1e-6);
});

test("GHS safety profiles and pairwise incompatibility matrix detect critical hazards", () => {
  const naGhs = getGhsProfile("element:Na");
  assert.equal(naGhs.signalWord, "Danger");
  assert.ok(naGhs.pictograms.includes("GHS02"));

  const naWater = checkIncompatibilities(["element:Na"], true);
  assert.ok(naWater.some((a) => a.severity === "critical"));

  const oxOrg = checkIncompatibilities(["MnO4", "ref:C2H5OH"], true);
  assert.ok(oxOrg.some((a) => a.severity === "critical"));

  const catH2o2 = checkIncompatibilities(["ref:H2O2", "Fe3"], true);
  assert.ok(catH2o2.some((a) => a.severity === "high"));

  const acidCarb = checkIncompatibilities(["H", "CO3"], true);
  assert.ok(acidCarb.some((a) => a.severity === "high"));
});

test("ELN hash chain detects tampering, tracks inventory status, and redacts mystery samples in SOP export", () => {
  let chain = appendElnEntry([], {
    author: "Dr. Patel",
    action: "Add",
    vesselLabel: "Beaker A",
    summary: "Added 25 mL HCl",
    timestamp: "2026-12-28T10:00:00.000Z",
  });
  chain = appendElnEntry(chain, {
    author: "Dr. Patel",
    action: "Sign-off",
    vesselLabel: "Bench",
    summary: "Verified endpoint",
    signed: true,
    timestamp: "2026-12-28T10:05:00.000Z",
  });
  assert.deepEqual(verifyElnChain(chain), { valid: true, brokenIndex: -1 });

  const tampered = structuredClone(chain);
  tampered[0].summary = "Modified record";
  assert.equal(verifyElnChain(tampered).valid, false);
  assert.equal(verifyElnChain(tampered).brokenIndex, 0);

  const lab = start(false);
  lab.inventory = deductInventory(lab.inventory, "HCl", 450);
  const hclLot = lab.inventory.find((item) => item.formula === "HCl");
  assert.equal(inventoryStatus(hclLot, "2026-12-28"), "low");
  assert.equal(
    inventoryStatus({ ...hclLot, expiryDate: "2025-01-01" }, "2026-12-28"),
    "expired",
  );

  const org = createUnknownLab("organic", 999);
  const sop = buildBatchSopMarkdown(org);
  assert.ok(sop.includes("[Mystery sample redacted]"));
  assert.ok(!/Caffeine|C₈H₁₀N₄O₂/i.test(sop));
});

import { initial, simulate, reading } from "../src/experiment.ts";

test("arbitrary source and target titration preserves charge, material and the starting bench", () => {
  const lab = start(true);
  add(lab.items[0], 0, 10);
  add(lab.items[1], 1, 20);
  const original = structuredClone(lab);
  const protocol = { ...initial, feed: "v1", noise: 0.05, resolution: 0.001 };
  const frames = simulate({ lab, id: 0, protocol });
  assert.deepEqual(lab, original);
  assert.ok(frames[9].values.pH < 4 && frames[11].values.pH > 10);
  assert.ok(Math.abs(frames[10].values.pH - pKw(frames[10].v.temp) / 2) < 0.01);
  assert.equal(frames[20].source.ml, 0);
  assert.ok(Math.abs(frames[20].values.heat - 57) < 1e-6);
  for (const { v, source } of frames) {
    assert.equal(v.ml + source.ml, 30);
    assert.ok(Math.abs((v.q.Na ?? 0) + (source.q.Na ?? 0) - 2) < 1e-8);
    assert.ok(
      Math.abs(
        Object.entries(v.q).reduce(
          (s, [key, n]) => s + n * records.get(key).charge,
          0,
        ),
      ) < 1e-8,
    );
  }
  const replay = simulate({
    lab: upgrade(JSON.parse(JSON.stringify(lab))),
    id: 0,
    protocol,
  });
  assert.deepEqual(
    replay.map((f) => f.values),
    frames.map((f) => f.values),
  );
  assert.equal(
    reading(replay[9], "pH", protocol, 9),
    reading(frames[9], "pH", protocol, 9),
  );
  assert.throws(
    () => simulate({ lab, id: 0, protocol: { ...protocol, count: 21 } }),
    /Not enough liquid/,
  );
  assert.deepEqual(lab, original);
});

test("thermal exchange, pressure and kinetic gas evolution respond to settings", () => {
  const lab = start(true);
  add(lab.items[0], 0, 30);
  add(lab.items[0], 25, 1, { deferSlowKinetics: true });
  assert.equal(lab.items[0].q.Zn_s, 1);
  const run = (changes) =>
    simulate({
      lab,
      id: 0,
      protocol: { ...initial, count: 3, seconds: 10, ...changes },
    }).at(-1);
  const result = run({});
  assert.ok(result.values.H2 > 0);
  assert.ok(Math.abs(result.values.H2 + result.v.q.Zn_s - 1) < 1e-8);
  assert.ok(
    Math.abs(result.values.gas / 2 - run({ pressure: 202.65 }).values.gas) <
      1e-8,
  );
  assert.ok(
    run({ ambient: 60, rpm: 500 }).v.temp > run({ ambient: 60 }).v.temp,
  );
  assert.equal(result.v.elapsedSec, 30);
  assert.throws(() => run({ count: Infinity }));
  assert.throws(() => run({ feed: "missing" }));
});
test("experiment tracks gas from equilibrium and timed steps separately", () => {
  const lab = start(true);
  add(lab.items[0], 0, 10);
  const { values } = simulate({
    lab,
    id: 0,
    protocol: { ...initial, feed: stockIds[15], count: 10 },
  }).at(-1);
  assert.ok(Math.abs(values.CO2 - 1) < 1e-8);
  assert.equal(values.H2, 0);
  assert.equal(values.O2, 0);
  assert.ok(values.conductivity > 0);
});

test("custom solid remains in the source, and boiling cues follow temperature", () => {
  const lab = start(true);
  const sample = createCustomReagent({
    name: "Mystery inert powder",
    formula: "SiO2",
    unit: "solid",
  });
  lab.customReagents.push(sample);
  add(lab.items[0], 5, 30);
  dispenseCustomReagent(lab.items[0], sample, 2);
  const last = simulate({
    lab,
    id: 1,
    protocol: { ...initial, feed: "v0" },
  }).at(-1);
  assert.equal(last.source.q[sample.id], 2);
  assert.equal(last.v.q[sample.id], undefined);
  assert.equal(cue("Heat", last.v).boiling, false);
  bath(last.v, 100);
  assert.equal(cue("Heat", last.v).boiling, true);
});

import { research } from "../src/researchEquipment.ts";
test("virtual research instruments use the selected sample and honor dial settings", () => {
  const v = start().items[0];
  add(v, 1, 25);
  const original = structuredClone(v);
  assert.equal(Object.keys(research).length, 8);
  for (const [id, spec] of Object.entries(research)) {
    const empty = analyzeWithInstrument(id, make(), []);
    assert.equal(empty.plot, undefined, id);
    const r = analyzeWithInstrument(id, v, [v]);
    assert.equal(r.title, spec.name);
    assert.ok(r.plot?.points.length > 100, id);
    assert.ok(
      r.plot.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)),
      id,
    );
    for (const i of [0, 1]) {
      const settings = spec.dials.map((d) => d[4]);
      settings[i] = spec.dials[i][2];
      const adjusted = analyzeWithInstrument(id, v, [v], { settings });
      assert.notDeepEqual(
        adjusted.plot?.points,
        r.plot.points,
        id + " dial " + i,
      );
    }
    const masked = analyzeWithInstrument(id, { ...v, mystery: true }, []);
    assert.ok(
      !masked.rows.some((r) => /copper|sulfate|Cu|SO₄/i.test(r.name)),
      id,
    );
  }
  assert.deepEqual(v, original);
});
test("potentiostat obeys Cottrell scaling and DLS relaxation tracks size", () => {
  const v = start().items[0];
  const current = (area) =>
    analyzeWithInstrument("chrono", v, [v], { settings: [area, 10] }).plot
      .points[0].y;
  assert.ok(Math.abs(current(0.2) / current(0.1) - 2) < 1e-9);
  add(v, 1, 25);
  const delay = (size) =>
    analyzeWithInstrument("dls", v, [v], { settings: [size, 90] }).plot.xMax;
  assert.ok(Math.abs(delay(200) / delay(100) - 2) < 1e-9);
});

import {
  scales,
  calibrate,
  factory,
  calibrateReport,
} from "../src/calibration.ts";
import { prepareImport, parseExperimental } from "../src/compoundData.ts";
import compounds from "../src/pubchem.json" with { type: "json" };
test("all virtual channels correct the raw signal and reject drift", () => {
  for (const scale of Object.values(scales)) {
    const c = factory(scale),
      fit = calibrate(scale, c);
    assert.equal(fit.passed, true, scale.key);
    for (const n of [scale.low, scale.high, scale.check])
      assert.ok(Math.abs(fit.measure(n) - n) < 1e-8, scale.key);
    assert.equal(
      calibrate(scale, { ...c, high: c.high + 10 * scale.tolerance }).passed,
      false,
    );
    assert.throws(() => calibrate(scale, { ...c, high: c.low }));
  }
  const scale = scales.raman;
  const model = {
    id: "raman",
    plot: { points: [{ x: 500, y: 12 }], xMin: 0, xMax: 1000 },
    metrics: [],
    notes: [],
  };
  const c = factory(scale);
  const report = calibrateReport(model, scale, {
    ...c,
    low: c.low + 0.2,
    high: c.high + 0.2,
  });
  assert.ok(Math.abs(report.plot.points[0].x - 499.8) < 0.001);
  assert.equal(model.plot.points[0].x, 500);
  assert.equal(report.calibrations[0].unit, "cm⁻¹");
});
test("bundled structures import with provenance and checked composition", () => {
  const data = compounds.PropertyTable.Properties;
  assert.equal(data.length, 73);
  for (const c of data)
    assert.equal(
      prepareImport(undefined, c).properties["PubChem CID"],
      String(c.CID),
    );
  assert.equal(parseFormula("O4S-2").charge, -2);
  assert.throws(() => parseExperimental({ RecordNumber: 12 }, 13));
  assert.throws(() =>
    prepareImport(
      { formula: "H2O" },
      data.find((c) => c.CID === 753),
    ),
  );
  assert.equal(ChemGraph.lookup("Ethanol").properties["PubChem CID"], "702");
  const draft = prepareImport(
    undefined,
    data.find((c) => c.CID === 753),
  );
  const stock = createCustomReagent({
    ...draft,
    name: "Imported glycerol",
    unit: "pure_liquid",
    density: 1.2613,
  });
  const v = make();
  dispenseCustomReagent(v, stock, 25);
  assert.equal(effectiveWaterMl(v), 0);
  assert.match(
    ChemGraph.get(stock.id).properties["PubChem · Density"],
    /1.261/,
  );
});
test("every element has a loadable stock, atomic identity and explicit data gaps", () => {
  const elements = [...records.values()].filter((e) => e.kind === "Element");
  assert.equal(elements.length, 118);
  assert.equal(
    new Set(elements.map((e) => e.properties["Atomic number"])).size,
    118,
  );
  for (const element of elements) {
    assert.ok(library[element.stock]);
    assert.ok(element.mass > 0);
    for (const key of [
      "Atomic radius",
      "Bonding",
      "Electrons",
      "Oxidation states",
      "State",
      "Density",
      "Melting point",
      "Boiling point",
    ])
      assert.ok(element.properties[key], element.name + " " + key);
  }
  assert.equal(ChemGraph.get("element:Og").properties.Density, "Unavailable");
});

function importedStock(cid, overrides = {}) {
  const data = compounds.PropertyTable.Properties.find((c) => c.CID === cid);
  return createCustomReagent({
    ...prepareImport(undefined, data),
    unit: "M",
    concentration: 0.1,
    ...overrides,
  });
}
test("imported electrolytes predict precipitation from ionic fragments in either order", () => {
  for (const pair of [
    [24470, 5234],
    [5234, 24470],
  ]) {
    const v = make();
    for (const cid of pair) dispenseCustomReagent(v, importedStock(cid), 10);
    assert.ok(v.q.AgCl_s > 0.999 && v.q.AgCl_s <= 1);
    assert.equal(v.q.Na, 1);
    assert.equal(v.q.NO3, 1);
    assert.ok(v.steps.some((s) => s.kind === "Precipitation"));
    assert.match(v.steps[0].reason, /PubChem CID/);
  }
});
test("imported carbonate conserves charge and predicts gas after strong acid addition", () => {
  const v = make();
  dispenseCustomReagent(v, importedStock(10340), 10);
  assert.equal(v.q.Na, 2);
  assert.equal(v.q.CO3, 1);
  dispenseCustomReagent(v, importedStock(313), 20);
  assert.equal(v.gas, 1);
  assert.equal(v.q.Cl, 2);
});
test("imported propionic acid uses PubChem pKa for buffer, neutralisation and reversal", () => {
  const v = make(),
    acid = importedStock(1032);
  dispenseCustomReagent(v, acid, 20);
  assert.ok(ph(v) > 2.9 && ph(v) < 3);
  dispenseCustomReagent(v, importedStock(14798), 10);
  assert.ok(Math.abs(ph(v) - 4.874) < 0.002, ph(v));
  assert.ok(Math.abs(solveCoupledEquilibrium(v).ph - 4.874) < 0.2);
  assert.equal(v.q[acid.id], 1);
  assert.equal(v.q["conjugate:" + acid.id], 1);
  assert.match(v.steps.at(-1).reason, /PubChem dissociation constant/);
  dose(v, "NaOH", 10);
  assert.ok(ph(v) > 8 && ph(v) < 9);
  dose(v, "HCl", 20);
  assert.equal(v.q[acid.id], 2);
  assert.equal(v.q["conjugate:" + acid.id], undefined);
});
test("unsupported isomer and solid imports do not acquire aqueous reactions by formula", () => {
  for (const r of [
    importedStock(1032, { name: "Methyl acetate", smiles: "CC(=O)OC" }),
    importedStock(5234, { unit: "solid", name: "Dry salt" }),
  ]) {
    const v = make();
    dose(v, "NaOH", 10);
    dispenseCustomReagent(v, r, 10);
    assert.equal(v.q.OH, 1);
    assert.ok(v.q[r.id]);
    assert.equal(v.status, "unknown");
  }
});
test("imported ammonia follows the existing base model only for a matching identity", () => {
  const v = make();
  dose(v, "HCl");
  dispenseCustomReagent(v, importedStock(222), 10);
  assert.equal(v.q.NH4, 1);
  assert.ok(v.steps.some((s) => s.kind === "Proton transfer"));
  assert.ok(v.notes.some((s) => s.includes("InChIKey")));
  const other = make();
  dose(other, "HCl");
  dispenseCustomReagent(
    other,
    importedStock(222, {
      name: "Unverified",
      properties: { "PubChem CID": "222", InChIKey: "mismatch" },
    }),
    10,
  );
  assert.equal(other.q.H, 1);
});
test("an imported carboxylic acid evolves CO2 with bicarbonate and retains its conjugate", () => {
  const v = make(),
    acid = importedStock(1032);
  dispenseCustomReagent(v, acid, 10);
  dispenseCustomReagent(v, importedStock(516892), 10);
  assert.equal(v.gas, 1);
  assert.equal(v.q["conjugate:" + acid.id], 1);
  assert.ok(v.steps.some((s) => s.kind === "Gas evolution"));
});

test("sulfuric acid second dissociation matches the independent quadratic over dilution", () => {
  const ka = 0.012;
  for (const c of [0.001, 0.01, 0.1, 0.2]) {
    const v = make();
    dispenseCustomReagent(v, importedStock(1118, { concentration: c }), 10);
    v.temp = 25;
    // x = free sulfate, Ka = x(c+x)/(c-x)
    const x = (Math.sqrt((c + ka) ** 2 + 4 * c * ka) - (c + ka)) / 2;
    const eq = aqueous(v),
      coupled = solveCoupledEquilibrium(v, { useActivities: false });
    assert.ok(Math.abs(eq.hydrogen - c - x) < 1e-10);
    assert.ok(Math.abs(eq.sulfate - x) < 1e-10);
    assert.ok(Math.abs(eq.bisulfate + x - c) < 1e-10);
    assert.ok(Math.abs(coupled.ph + Math.log10(c + x)) < 1e-8);
    assert.ok(
      Math.abs(coupled.speciation.HSO4 + coupled.speciation.SO4 - 10 * c) <
        1e-10,
    );
  }
});
test("acid suppresses calcium sulfate precipitation until enough free sulfate is present", () => {
  const sample = { temp: 25, ml: 10, q: { Ca: 0.1, SO4: 0.1, H: 1, Cl: 1 } };
  const result = AlchemistEngine.evaluate(sample);
  assert.equal(result.q["CaSO₄_s"], undefined);
  assert.ok(
    solveCoupledEquilibrium(sample, { useActivities: false }).saturationIndices[
      "CaSO₄_s"
    ] < 0,
  );
  const saturated = AlchemistEngine.evaluate({
    ...sample,
    q: { ...sample.q, Ca: 0.3, Cl: 1.4 },
  });
  assert.ok(saturated.q["CaSO₄_s"] > 0);
  assert.ok(
    Math.abs((saturated.q.Ca / 10) * aqueous(saturated).sulfate - 2.4e-5) <
      1e-11,
  );
});
test("carboxylate speciation conserves acid, including after complete formal neutralisation", () => {
  const v = make(),
    stock = importedStock(1032);
  dispenseCustomReagent(v, stock, 10);
  for (const n of [0, 5, 5]) {
    if (n) dose(v, "NaOH", n);
    const eq = solveCoupledEquilibrium(v);
    const ha = eq.speciation[stock.id],
      a = eq.speciation["conjugate:" + stock.id];
    assert.ok(ha > 0 && a > 0);
    assert.ok(Math.abs(ha + a - 1) < 1e-9);
    assert.ok(
      Math.abs(eq.activityPh - 4.874 - Math.log10((eq.gamma1 * a) / ha)) < 1e-7,
    );
  }
});
test("hydrogen peroxide uses its weak-acid pKa and conserves both forms", () => {
  const v = make();
  dispenseCustomReagent(v, importedStock(784), 10);
  v.temp = 25;
  const eq = solveCoupledEquilibrium(v);
  assert.ok(Math.abs(ph(v) - 6.3) < 0.01);
  assert.ok(Math.abs(eq.speciation.HO2 + eq.speciation["ref:H2O2"] - 1) < 1e-9);
});
test("ferrous carbonate and hydroxide coexist at their respective solubility products", () => {
  const v = make();
  dispenseCustomReagent(v, importedStock(24393), 10);
  dispenseCustomReagent(v, importedStock(10340), 10);
  const eq = solveCoupledEquilibrium(v);
  assert.ok(eq.converged);
  for (const id of ["FeCO₃_s", "Fe(OH)₂_s"]) {
    assert.ok(eq.solids[id] > 0);
    assert.ok(Math.abs(eq.saturationIndices[id]) < 1e-6);
  }
  assert.ok(
    Math.abs(
      eq.speciation.Fe + eq.solids["FeCO₃_s"] + eq.solids["Fe(OH)₂_s"] - 1,
    ) < 1e-8,
  );
});
test("inert stocks don't cause false reactions and inconsistent PubChem charges are rejected", () => {
  const v = make();
  dispenseCustomReagent(v, importedStock(5234), 10);
  dispenseCustomReagent(v, importedStock(24434), 10);
  assert.equal(v.status, "unchanged");
  assert.match(v.last, /No net reaction/);
  assert.throws(
    () =>
      prepareImport(undefined, {
        ...compounds.PropertyTable.Properties.find((c) => c.CID === 5234),
        Charge: 1,
      }),
    /charge/,
  );
});

test("changed structures cannot inherit reaction rules or pKa from stale PubChem metadata", () => {
  const v = make();
  const stock = importedStock(1032, {
    name: "Changed propionic acid",
    smiles: "CC(=O)OC",
    pka: [4.874],
  });
  dispenseCustomReagent(v, stock, 10);
  assert.equal(v.status, "unknown");
  assert.ok(v.notes.some((n) => n.includes("differs from the PubChem record")));
  assert.ok(Math.abs(ph(v) - pKw(v.temp) / 2) < 1e-8);
});
test("manual acid constants remain pH-only for unsupported neutral molecular imports", () => {
  const v = make();
  const stock = importedStock(222656, {
    name: "User malic acid",
    pka: [3.4, 5.11],
  });
  dispenseCustomReagent(v, stock, 10);
  assert.equal(v.status, "unknown");
  assert.ok(ph(v) > 2 && ph(v) < 2.4);
  assert.ok(v.notes.some((n) => n.includes("pH only")));
});

import { modelUrl } from "../src/tutorModel.ts";
test("tutor endpoints restrict local model discovery and keep API keys out of URLs", () => {
  assert.equal(
    modelUrl("ollama", "http://localhost:11434/api/", "models"),
    "http://localhost:11434/api/tags",
  );
  assert.equal(
    modelUrl("api", "http://127.0.0.1:1234/v1", "chat"),
    "http://127.0.0.1:1234/v1/chat/completions",
  );
  assert.equal(
    modelUrl("api", "https://example.org/custom/chat/completions/", "chat"),
    "https://example.org/custom/chat/completions",
  );
  assert.throws(() => modelUrl("ollama", "https://example.org", "load"));
  for (const url of [
    "http://localhost.example.org",
    "https://name:secret@example.org",
    "https://example.org/?key=secret",
    "file:///tmp/foo",
    "javascript:void(0)",
  ])
    assert.throws(() => modelUrl("api", url, "chat"));
});

import { questionValues, checkCalculation } from "../src/aiCalculation.ts";
test("AI calculator checks results, unit conversions, formula mass and gas law", () => {
  const calc = (question, operation, inputs, result) =>
    checkCalculation(
      JSON.stringify({ operation, inputs, result }),
      question,
      questionValues(question),
    );
  const wrong = calc("25 mL of 0.2 M NaCl", "amount", [1, 0], 0.5);
  assert.equal(wrong.result, "0.005 mol");
  assert.match(wrong.note, /differs/);
  assert.match(
    calc("25 mL of 0.2 M NaCl", "amount", [1, 0], 0.005).note,
    /agrees/,
  );
  assert.ok(
    Math.abs(
      parseFloat(calc("5.844 g of NaCl", "fromMass", [0, "NaCl"], 0.1).result) -
        0.1,
    ) < 0.0001,
  );
  assert.equal(
    calc("Dilute 20 mL of 0.5 M to 250 mL", "dilution", [1, 0, 2], 0.04).result,
    "0.04 M",
  );
  assert.equal(calc("pH at [H+] 1e-5 M", "ph", [0], 5).result, "pH 5");
  assert.equal(
    calc("Actual 500 mg theoretical 1 g", "yield", [0, 1], 50).result,
    "50 %",
  );
  assert.ok(
    Math.abs(
      parseFloat(
        calc("1 mol 0 °C 1 atm", "gasVolume", [0, 1, 2], 22.414).result,
      ) - 22.414,
    ) < 0.001,
  );
  for (const [op, inputs] of [
    ["volume", [0, 1]],
    ["amount", [1, 9]],
    ["constructor", []],
    ["mass", [0, "NaOH"]],
    ["molarity", [0, 1]],
  ]) {
    assert.throws(() => calc("2 mol in 0 L", op, inputs, 1));
  }
  assert.throws(() => checkCalculation("alert(1)", "", []));
});

test("AI reaction review balances trial products and uses only engine yields", () => {
  const v = make();
  dose(v, "CuSO₄", 10);
  dose(v, "NaOH", 10);
  const original = structuredClone(v);
  const plan = {
    group: 0,
    reactants: [1, 0],
    products: ["Cu(OH)2"],
    extent: 100000,
  };
  const result = AlchemistEngine.reviewReaction(v, JSON.stringify(plan));
  assert.equal(result.status, "matched");
  assert.match(result.equation, /2 OH/);
  assert.ok(result.step.extent <= 0.5 && result.step.extent > 0.49);
  assert.deepEqual(v, original);
  for (const bad of [
    { products: ["CuOH"] },
    { products: ["Cu(OH)2^+"] },
    { reactants: [0, 7] },
    { reactants: [0, 0] },
    { group: 34 },
    { products: ["<b>Cu</b>"] },
  ]) {
    assert.throws(() =>
      AlchemistEngine.reviewReaction(v, JSON.stringify({ ...plan, ...bad })),
    );
  }
  assert.throws(() => AlchemistEngine.reactionContext({ ...v, mystery: true }));
  assert.throws(() =>
    AlchemistEngine.reviewReaction(
      { ...v, frozen: true },
      JSON.stringify(plan),
    ),
  );
});
test("AI reaction review leaves unmodeled PubChem proposals unverified and shares no notes", () => {
  const v = make();
  dispenseCustomReagent(
    v,
    importedStock(5234, { lotNumber: "private lot" }),
    10,
  );
  v.notes = ["secret notebook text"];
  const input = JSON.stringify(AlchemistEngine.reactionContext(v));
  assert.doesNotMatch(input, /secret|private lot/);
  const result = AlchemistEngine.reviewReaction(
    v,
    JSON.stringify({ group: 0, reactants: [0, 1], products: ["NaCl"] }),
  );
  assert.equal(result.status, "hypothesis");
  assert.equal(result.step, undefined);
  assert.equal(
    AlchemistEngine.reviewReaction(v, '{"unknown":true}').status,
    "unknown",
  );
  const acid = make();
  dispenseCustomReagent(acid, importedStock(1032), 10);
  assert.equal(
    AlchemistEngine.reactionContext(acid).groups[0].species[0].cid,
    "1032",
  );
});

import { graphContext, readGraphAnswer } from "../src/graphAssistant.ts";
test("ChemGraph AI uses local references and rejects invented evidence", () => {
  const cu = ChemGraph.get("stock:CuSO₄"),
    water = ChemGraph.get("H2O");
  const context = graphContext([cu, water], (e) => ({ Formula: e.formula }));
  const answer = (refs) =>
    readGraphAnswer(
      JSON.stringify({ answer: "Compare the records.", references: refs }),
      context,
    );
  const result = answer(["A1", "A2", "B1"]);
  assert.equal(result.facts[0].value, cu.formula);
  assert.equal(result.facts[1].target, "Cu");
  assert.equal(result.facts[2].value, water.formula);
  assert.throws(() => answer(["A1"]));
  assert.throws(() => answer(["A1", "B1", "C999"]));
  assert.throws(() => readGraphAnswer("unstructured answer", context));
  assert.equal(
    readGraphAnswer('{"insufficient":true}', context).facts.length,
    0,
  );
});
test("ChemGraph AI omits user stock identifiers, lot numbers and notebook text", () => {
  const stock = importedStock(1032, {
    name: "Private alias",
    lotNumber: "private lot",
  });
  dispenseCustomReagent(make(), stock, 5);
  const entry = ChemGraph.get(stock.id);
  const context = graphContext([entry], (e) => ({
    ...e.properties,
    Notes: "private text",
  }));
  assert.doesNotMatch(JSON.stringify(context.data), /private|custom:/i);
  assert.match(JSON.stringify(context.data), /1032/);
});

test("snapshot decoding rebuilds stock properties without changing the active graph", () => {
  const stock = createCustomReagent({
    name: "Validation sample",
    formula: "NaCl",
    unit: "M",
    concentration: 1,
  });
  const lab = start();
  lab.customReagents = [
    { ...stock, unit: "unknown" },
    { ...stock, id: "custom:other" },
    { ...stock, density: -2 },
    { ...stock, pka: "bad" },
    { ...stock, properties: { foo: 42 } },
    { ...stock, molarMass: 1, charge: 4 },
    stock,
  ];
  const restored = upgrade(lab);
  assert.deepEqual(restored.customReagents, [stock]);
  assert.equal(records.has(stock.id), false);
});

test("energy tutor describes net heat with the correct sign", () => {
  const v = make();
  v.ml = 10;
  v.steps = [{ kind: "Displacement", heat: -41.8, reason: "" }];
  assert.match(explainSample(v, "energy"), /absorbed about 41.8 J.*-1 °C/);
  v.steps[0].heat = 41.8;
  assert.match(explainSample(v, "energy"), /released about 41.8 J/);
  assert.doesNotMatch(explainSample(v, "energy"), /neutralisation/);
});
test("calculator preserves signed temperatures and rejects ambiguous numbers", () => {
  assert.equal(questionValues("−10 °C")[0].value, 263.15);
  assert.throws(() => questionValues("−3 mol"), /nonnegative/);
  assert.throws(() => questionValues("1,5 L"), /decimal point/);
});

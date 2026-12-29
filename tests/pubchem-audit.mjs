import assert from "node:assert/strict";
import init from "@rdkit/rdkit";
import compounds from "../src/pubchem.json" with { type: "json" };
import { prepareImport, structureFormula } from "../src/compoundData.ts";
import {
  createCustomReagent,
  dispenseCustomReagent,
} from "../src/customReagents.ts";
import { ph, vessel } from "../src/chemistry.ts";
import { records } from "../src/graph.ts";
import { solveCoupledEquilibrium } from "../src/equilibrium.ts";
const rdkit = await init();
const carboxyl = rdkit.get_qmol("[CX3](=O)[OX2H1]");
const stocks = [];
const coverage = {};
function sample() {
  return vessel("Beaker", 1, 0, 0);
}
function close(a, b, context) {
  assert.ok(Math.abs(a - b) < 1e-7, context + " " + a + " vs " + b);
}
function checkSteps(v) {
  for (const step of v.steps) {
    const residual = new Map();
    for (const [sign, terms] of [
      [1, step.inputs],
      [-1, step.outputs],
    ])
      for (const t of terms) {
        assert.ok(t.mmol > 0 && Number.isFinite(t.mmol), step.equation);
        const { counts, charge } = records.get(t.id);
        for (const [k, n] of Object.entries({ ...counts, charge }))
          residual.set(k, (residual.get(k) || 0) + sign * t.mmol * n);
      }
    for (const [symbol, n] of residual)
      close(n, 0, step.equation + " " + symbol);
  }
}
for (const c of compounds.PropertyTable.Properties) {
  const m = rdkit.get_mol(c.SMILES);
  assert.ok(m, c.Title);
  try {
    const descriptors = JSON.parse(m.get_descriptors());
    const analysis = {
      canonical: m.get_smiles(),
      formula: structureFormula(m.get_json()),
      carboxylGroups: JSON.parse(m.get_substruct_matches(carboxyl)).length ?? 0,
      exact: descriptors.exactmw,
      donors: descriptors.NumHBD,
      acceptors: descriptors.NumHBA,
      rings: descriptors.NumRings,
    };
    const r = createCustomReagent({
      ...prepareImport(analysis, c),
      unit: "M",
      concentration: 0.1,
    });
    const v = sample();
    dispenseCustomReagent(v, r, 10);
    const { kind } = records.get(r.id).importedModel;
    coverage[kind] = (coverage[kind] || 0) + 1;
    checkSteps(v);
    if (kind === "unsupported") {
      assert.equal(v.status, "unknown", c.Title);
      assert.equal(v.q[r.id], 1);
      continue;
    }
    const eq = solveCoupledEquilibrium(v, { useActivities: false });
    assert.ok(eq.converged, c.Title);
    if (Object.values(eq.solids).every((n) => n < 1e-9))
      close(ph(v), eq.ph, c.Title);
    else
      for (const [id, n] of Object.entries(eq.solids))
        if (n > 1e-9)
          assert.ok(
            Math.abs(eq.saturationIndices[id]) < 1e-4,
            c.Title + " " + id + " " + eq.saturationIndices[id],
          );
    stocks.push(r);
  } finally {
    m.delete();
  }
}
carboxyl.delete();
assert.ok(
  stocks.length >= 21,
  "Supported stock coverage fell below the audited baseline",
);
console.log("RDKit/PubChem stock coverage", coverage);
function mix(a, b) {
  const v = sample();
  for (const r of [a, b]) {
    dispenseCustomReagent(v, r, 10);
    checkSteps(v);
  }
  let z = 0;
  for (const [id, mmol] of Object.entries(v.q)) {
    assert.ok(mmol >= 0 && Number.isFinite(mmol), id);
    z += records.get(id).charge * mmol;
  }
  close(z, 0, a.name + " + " + b.name);
  return v;
}
let pairs = 0;
for (let i = 0; i < stocks.length; i++)
  for (const b of stocks.slice(i + 1)) {
    const a = stocks[i],
      x = mix(a, b),
      y = mix(b, a),
      context = a.name + " + " + b.name;
    const eq = solveCoupledEquilibrium(x);
    assert.ok(eq.converged, context + " residual " + eq.residual);
    for (const [id, amount] of Object.entries(eq.solids)) {
      if (amount > 1e-7)
        assert.ok(
          Math.abs(eq.saturationIndices[id]) < 1e-3,
          context + " saturation " + id,
        );
    }
    close(ph(x), ph(y), context + " pH");
    close(x.gas, y.gas, context + " gas");
    for (const id of new Set([...Object.keys(x.q), ...Object.keys(y.q)]))
      close(x.q[id] ?? 0, y.q[id] ?? 0, context + " " + id);
    pairs++;
  }
console.log(pairs, "aqueous pairs checked in both orders");

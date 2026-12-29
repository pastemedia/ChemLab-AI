import { liquidDensity } from "./graph.ts";
import { equilibrate, redox, solveCoupledEquilibrium } from "./equilibrium.ts";
import { ChemGraph as G, nameOf, records, library } from "./graph.ts";
import { balance } from "./formula.ts";

type Term = {
  available?: number;
  id: string;
  coefficient: number;
  mmol: number;
  grams: number;
};

export type Step = {
  kind: string;
  equation: string;
  molecular?: string;
  reason: string;
  inputs: Term[];
  outputs: Term[];
  extent: number;
  limiting: string[];
  heat: number;
};

export type Mixture = { q: Record<string, number>; ml: number; temp: number };

const singleStockSpecies = new Set<string>();
const multiStockSpecies: Set<string>[] = [];
for (const [, , , parts] of library) {
  const list = parts.split(" ").filter(Boolean);
  if (list.length === 1) singleStockSpecies.add(list[0]);
  else if (list.length > 1) multiStockSpecies.push(new Set(list));
}
const reductionSeries = Object.entries(G.potentials).sort(
  (first, second) => second[1] - first[1],
);
const formatSig = (value: number) => Number(value.toPrecision(4));
const coefficientCache = new Map<string, number[]>([
  // All 4 species share H:O = 2:1, making the elemental matrix rank-2; seed exact 1:1:1:1 stoichiometry.
  ["ref:C7H6O3,ref:C4H6O3>ref:C9H8O4,HAc", [1, 1, 1, 1]],
]);

function getCoefficients(left: string[], right: string[]) {
  const key = left.join(",") + ">" + right.join(",");
  if (!coefficientCache.has(key)) {
    coefficientCache.set(key, balance(left.map(G.get), right.map(G.get)));
  }
  return coefficientCache.get(key)!;
}

// Reconstruct a teaching example only for a simple four-ion mixture.
// This is one molecular representation, not a claim about the mixing history.
const binaryStocks = new Map<string, string>();
for (const entry of records.values()) {
  const parts = entry.links
    .filter((linkItem) => linkItem.label === "Dissociates into")
    .map((linkItem) => linkItem.id)
    .sort();
  if (parts.length === 2) binaryStocks.set(parts.join(","), entry.id);
}

const SPECTATOR_IONS = new Set([
  "Na",
  "K",
  "Li",
  "Cl",
  "SO4",
  "NO3",
  "Br",
  "I",
]);

function molecularExample(
  quantities: Mixture["q"],
  left: string[],
  product: string,
) {
  const spectators = Object.keys(quantities).filter(
    (id) => !left.includes(id) && G.get(id)?.charge,
  );
  if (
    spectators.length !== 2 ||
    spectators.some((id) => !SPECTATOR_IONS.has(id))
  ) {
    return;
  }

  const counterIon = (id: string) =>
    spectators.find((other) => G.get(other).charge * G.get(id).charge < 0);
  const findStock = (first: string, second: string) =>
    binaryStocks.get([first, second].sort().join(","));

  const firstStock = findStock(left[0], counterIon(left[0]) || "");
  const secondStock = findStock(left[1], counterIon(left[1]) || "");
  const spectatorSalt = findStock(spectators[0], spectators[1]);
  if (!firstStock || !secondStock || !spectatorSalt) return;

  try {
    const coeffs = getCoefficients(
      [firstStock, secondStock],
      [product, spectatorSalt],
    );
    const terms = [firstStock, secondStock, product, spectatorSalt].map(
      (id, index) =>
        (coeffs[index] === 1 ? "" : coeffs[index]) + G.get(id).formula,
    );
    return terms[0] + " + " + terms[1] + " → " + terms[2] + " + " + terms[3];
  } catch {
    return;
  }
}

function explain(step: Step) {
  const excess = step.inputs.filter((term) => !step.limiting.includes(term.id));
  const limits = !step.limiting.length
    ? "Solubility limits the reaction."
    : excess.length
      ? step.limiting.map(nameOf).join(", ") +
        " limiting, " +
        excess.map((term) => nameOf(term.id)).join(", ") +
        " in excess."
      : "Reactants consumed in stoichiometric proportions.";
  return (
    step.reason +
    " " +
    limits +
    (step.heat ? " About " + formatSig(step.heat) + " J released." : "")
  );
}

const SIMPLE_SPECIES = new Set([
  "Na",
  "K",
  "Li",
  "Cl",
  "Br",
  "I",
  "NO3",
  "SO4",
  "OH",
  "H",
  "PhPh",
  "BTB",
  "MO",
]);

const HAZARD_SPECIES = new Set([
  "MnO4",
  "Ba",
  "Ag",
  "H",
  "OH",
  "Fe3",
  "Cu",
  "Zn",
]);

const DISPLACEMENT_HEAT: Record<string, number> = {
  "Zn/Cu": 217,
  "Fe/Cu": 152,
  "Cu/Ag": 147,
  "Zn/Ag": 364,
  "Fe/Ag": 299,
  "Zn/Fe": 65,
};

function computeWaterMl(quantities: Mixture["q"], totalMl: number) {
  let nonWater = 0;
  for (const [id, mmol] of Object.entries(quantities)) {
    const density = liquidDensity(id);
    if (!density) continue;
    const mass = G.get(id)?.mass ?? 0;
    if (mass > 0 && density > 0) {
      nonWater += (mmol * mass) / (density * 1000);
    }
  }
  const w = totalMl - nonWater;
  return w > 1e-9 ? w : 0;
}

export type EvaluateOptions = { deferSlowKinetics?: boolean };

function evaluate(mixture: Mixture, options?: EvaluateOptions) {
  if (
    !Number.isFinite(mixture.ml) ||
    mixture.ml < 0 ||
    !Number.isFinite(mixture.temp) ||
    Object.values(mixture.q).some(
      (amount) => !Number.isFinite(amount) || amount < 0,
    )
  ) {
    throw Error("Invalid mixture");
  }

  const quantities = { ...mixture.q };
  const volumeMl = mixture.ml;
  const waterMl = computeWaterMl(quantities, volumeMl);
  let temp = mixture.temp;
  let gas = 0;
  const steps: Step[] = [];
  const notes = new Set<string>();
  const isPresent = (id: string) => quantities[id] > 0;

  if (Object.keys(quantities).some((id) => !records.has(id))) {
    notes.add("Unrecognised species. Only known components are evaluated.");
  }

  function applyStep(
    kind: string,
    left: string[],
    right: string[],
    reason: string,
    maxExtent = Infinity,
    heatPerMol = 0,
    allowNonAqueous = false,
  ) {
    if ((!allowNonAqueous && !waterMl) || !volumeMl || !left.every(isPresent))
      return false;

    const coeffs = getCoefficients(left, right);
    const molecular =
      kind === "Precipitation" || (kind === "Neutralisation" && left[0] === "H")
        ? molecularExample(quantities, left, right[0])
        : undefined;
    const availableRatios = left.map(
      (id, index) => quantities[id] / coeffs[index],
    );
    const extent = Math.min(maxExtent, ...availableRatios);
    if (!(extent > 1e-12)) return false;

    const buildTerms = (ids: string[], offset: number) =>
      ids.map((id, index) => {
        const coefficient = coeffs[index + offset];
        const mmol = extent * coefficient;
        return {
          id,
          coefficient,
          mmol,
          available: offset === 0 ? quantities[id] : undefined,
          grams: (mmol * G.get(id).mass) / 1000,
        };
      });

    const inputs = buildTerms(left, 0);
    const outputs = buildTerms(right, left.length);

    for (const { id, mmol } of inputs) {
      quantities[id] -= mmol;
      if (quantities[id] <= 0) delete quantities[id];
    }
    for (const { id, mmol } of outputs) {
      if (id === "CO2" || id === "H2") gas += mmol;
      else if (id !== "H2O") quantities[id] = (quantities[id] || 0) + mmol;
    }

    const heat = extent * heatPerMol;
    temp += heat / (G.water.capacity * Math.max(volumeMl, waterMl));

    const formatSide = (terms: Term[]) =>
      terms
        .map(
          (term) =>
            (term.coefficient === 1 ? "" : String(term.coefficient)) +
            nameOf(term.id) +
            (term.id === "CO2" || term.id === "H2" ? " ↑" : ""),
        )
        .join(" + ");

    steps.push({
      kind,
      molecular,
      equation: formatSide(inputs) + " → " + formatSide(outputs),
      reason,
      extent,
      inputs,
      outputs,
      limiting: left.filter((id) => !isPresent(id)),
      heat,
    });
    return true;
  }

  const acidPairs = new Map<string, { reason: string; pKa: number }>();
  for (const id of Object.keys(quantities)) {
    const parent = id.startsWith("conjugate:")
      ? id.slice("conjugate:".length)
      : id;
    const model = records.get(parent)?.importedModel;
    if (!model) continue;
    if (model.kind === "unsupported") {
      notes.add(nameOf(id) + " · " + model.reason);
      continue;
    }
    if (!waterMl) continue;
    if (model.kind === "known") {
      quantities[model.species] =
        (quantities[model.species] ?? 0) + quantities[id];
      delete quantities[id];
      notes.add(model.reason);
    } else if (model.kind === "electrolyte") {
      applyStep("Dissociation", [id], model.products, model.reason);
    } else {
      acidPairs.set(parent, model);
      notes.add(model.reason);
    }
  }
  const byAcidity = [...acidPairs].sort((a, b) => a[1].pKa - b[1].pKa);
  if (quantities.salt_s && waterMl) {
    const saturationRoom =
      (6.1 + 0.004 * (temp - 20)) * waterMl -
      Math.max(quantities.Na || 0, quantities.Cl || 0);
    applyStep(
      "Dissolution",
      ["salt_s"],
      ["Na", "Cl"],
      "Water separates salt ions up to the estimated saturation limit.",
      saturationRoom,
    );
  }

  if (waterMl) {
    for (const [hydrateId, cationId] of [
      ["ref:CuSO4·5H2O", "Cu"],
      ["ref:MgSO4·7H2O", "Mg"],
      ["ref:CaSO4·2H2O", "Ca"],
    ] as const) {
      if (quantities[hydrateId]) {
        applyStep(
          "Dissolution",
          [hydrateId],
          [cationId, "SO4", "H2O"],
          "Hydrated salt dissolves in water, releasing ions and water of hydration.",
        );
      }
    }
  }

  let esterified = false;
  for (let pass = 0; volumeMl && pass < 8; pass++) {
    const stepsBefore = steps.length;
    if (waterMl) {
      applyStep(
        "Neutralisation",
        ["H", "OH"],
        ["H2O"],
        "Hydrogen and hydroxide ions form water.",
        Infinity,
        G.water.neutralisation,
      );
      for (const [acid, { reason }] of byAcidity) {
        const base = "conjugate:" + acid;
        applyStep(
          "Neutralisation",
          [acid, "OH"],
          [base, "H2O"],
          reason +
            " Hydroxide accepts the proton, forming water and the carboxylate.",
        );
        applyStep(
          "Proton transfer",
          [base, "H"],
          [acid],
          reason + " Strong acid protonates the carboxylate.",
        );
      }
      applyStep(
        "Neutralisation",
        ["HAc", "OH"],
        ["Ac", "H2O"],
        "Acetic acid donates a proton to hydroxide.",
        Infinity,
        56.1,
      );
      applyStep(
        "Proton transfer",
        ["ref:NH3", "H"],
        ["NH4"],
        "Ammonia accepts a proton to form ammonium.",
        Infinity,
        52.2,
      );
      applyStep(
        "Proton transfer",
        ["NH4", "OH"],
        ["ref:NH3", "H2O"],
        "Hydroxide deprotonates ammonium to ammonia and water.",
        Infinity,
        3.6,
      );
      applyStep(
        "Proton transfer",
        ["H", "Ac"],
        ["HAc"],
        "Acetate accepts a proton.",
      );
      applyStep(
        "Proton transfer",
        ["H", "CO3"],
        ["HCO3"],
        "Carbonate accepts a proton.",
      );
      applyStep(
        "Gas evolution",
        ["H", "HCO3"],
        ["H2O", "CO2"],
        "Carbonic acid decomposes and carbon dioxide escapes.",
      );
      for (const [acid, { reason, pKa }] of byAcidity) {
        const base = "conjugate:" + acid;
        applyStep(
          "Proton transfer",
          [acid, "CO3"],
          [base, "HCO3"],
          reason + " Carbonate accepts a proton.",
        );
        if (pKa <= 5.35)
          applyStep(
            "Gas evolution",
            [acid, "HCO3"],
            [base, "H2O", "CO2"],
            reason +
              " The acid is at least one pKₐ unit stronger than carbonic acid. Assume CO₂ escapes the open vessel.",
          );
      }
      applyStep(
        "Proton transfer",
        ["HAc", "CO3"],
        ["Ac", "HCO3"],
        "Carbonate accepts a proton from acetic acid.",
      );
      applyStep(
        "Gas evolution",
        ["HAc", "HCO3"],
        ["Ac", "H2O", "CO2"],
        "Carbon dioxide leaves the open vessel.",
      );
      applyStep(
        "Proton transfer",
        ["OH", "HCO3"],
        ["CO3", "H2O"],
        "Hydroxide removes a proton from bicarbonate.",
      );

      // Organic acid–base extraction workup (benzoic & salicylic acids).
      applyStep(
        "Neutralisation",
        ["ref:C7H6O2", "OH"],
        ["Benzoate", "H2O"],
        "Hydroxide deprotonates benzoic acid into water-soluble benzoate.",
        Infinity,
        55,
      );
      applyStep(
        "Proton transfer",
        ["Benzoate", "H"],
        ["ref:C7H6O2"],
        "Acid re-protonates benzoate to neutral benzoic acid.",
      );
      applyStep(
        "Neutralisation",
        ["ref:C7H6O3", "OH"],
        ["Salicylate", "H2O"],
        "Hydroxide deprotonates salicylic acid into water-soluble salicylate.",
        Infinity,
        55,
      );
      applyStep(
        "Proton transfer",
        ["Salicylate", "H"],
        ["ref:C7H6O3"],
        "Acid re-protonates salicylate to neutral salicylic acid.",
      );

      // Coordination complexes & amphoteric dissolution.
      applyStep(
        "Dissociation",
        ["Cu(NH3)4", "H"],
        ["Cu", "NH4"],
        "Acid protonates the ammine ligands and dissociates the copper(II) complex.",
      );
      applyStep(
        "Complexation",
        ["Cu", "ref:NH3"],
        ["Cu(NH3)4"],
        "Ammonia coordinates copper(II) to form deep royal-blue tetraamminecopper(II).",
        Infinity,
        84,
      );
      applyStep(
        "Complexation",
        ["Cu(OH)₂_s", "ref:NH3"],
        ["Cu(NH3)4", "OH"],
        "Excess ammonia dissolves copper(II) hydroxide into tetraamminecopper(II).",
      );
      applyStep(
        "Precipitation",
        ["Zn(OH)4", "H"],
        ["Zn(OH)₂_s", "H2O"],
        "Acid neutralises tetrahydroxozincate(II) back to zinc hydroxide.",
      );
      if (quantities.OH && quantities.OH / waterMl > 0.05) {
        applyStep(
          "Complexation",
          ["Zn(OH)₂_s", "OH"],
          ["Zn(OH)4"],
          "Amphoteric zinc hydroxide dissolves in excess hydroxide as tetrahydroxozincate(II).",
        );
      }

      // Active metals evolve hydrogen gas with strong acid (H⁺/H₂, E° = 0.000 V).
      if (quantities.H) {
        if (!options?.deferSlowKinetics)
          applyStep(
            "Gas evolution",
            ["Zn_s", "H"],
            ["Zn", "H2"],
            "Zinc reduces H⁺ (E°cell = +0.763 V), releasing hydrogen gas.",
            Infinity,
            153.9,
          );
        applyStep(
          "Gas evolution",
          ["Fe_s", "H"],
          ["Fe", "H2"],
          "Iron reduces H⁺ (E°cell = +0.440 V), releasing hydrogen gas.",
          Infinity,
          89.1,
        );
      }

      for (const solidDef of G.solids) {
        if (solidDef.b === "OH") {
          applyStep(
            "Dissolution",
            [solidDef.id, "H"],
            [solidDef.a, "H2O"],
            "The acid neutralises hydroxide in the solid.",
          );
        }
        if (
          solidDef.b === "CO3" &&
          quantities[solidDef.id] &&
          (quantities.H || quantities.HAc)
        ) {
          const acid = quantities.H ? "H" : "HAc";
          applyStep(
            "Gas evolution",
            [solidDef.id, acid],
            acid === "H"
              ? [solidDef.a, "H2O", "CO2"]
              : [solidDef.a, "H2O", "CO2", "Ac"],
            "Acid reacts with the solid carbonate. Two acid equivalents release one carbon dioxide molecule.",
          );
        }
      }

      const { changes, converged, pool } = equilibrate(
        quantities,
        waterMl,
        temp,
      );
      if (!converged) {
        notes.add(
          "Competing solids did not converge. Results are approximate.",
        );
      }
      for (const change of changes) {
        if (Math.abs(change.extent) > 1e-10) {
          const isForming = change.extent > 0;
          const reason =
            "Initial Q = " +
            formatSig(change.initial) +
            ", Ksp(T) = " +
            formatSig(change.ksp) +
            ". " +
            (isForming ? "Solid forms." : "Solid dissolves.") +
            " Final Q ≈ " +
            formatSig(change.final) +
            ".";
          applyStep(
            isForming ? "Precipitation" : "Dissolution",
            isForming ? [change.a, change.b] : [change.id],
            isForming ? [change.id] : [change.a, change.b],
            reason,
            Math.abs(change.extent),
          );
        } else if (
          !pass &&
          change.initial > 0 &&
          change.initial <= change.ksp
        ) {
          notes.add(
            "Q = " +
              formatSig(change.initial) +
              " does not exceed Ksp(T) = " +
              formatSig(change.ksp) +
              " for " +
              change.id.replace("_s", "") +
              ".",
          );
        }
      }
      if (changes.some((change) => Math.abs(change.extent) > 1e-10)) {
        for (const { a, b, id } of changes) {
          for (const speciesId of [a, b, id]) {
            if (pool[speciesId] > 0) quantities[speciesId] = pool[speciesId];
            else delete quantities[speciesId];
          }
        }
      }

      for (const [donor, donorPotential] of reductionSeries) {
        if (!quantities[donor + "_s"]) continue;
        for (const [acceptor, acceptorPotential] of reductionSeries) {
          if (
            acceptorPotential > donorPotential &&
            quantities[donor + "_s"] &&
            quantities[acceptor]
          ) {
            const electrons =
              getCoefficients(
                [donor + "_s", acceptor],
                [donor, acceptor + "_s"],
              )[0] * G.get(donor).charge;
            const { deltaG, logK } = redox(
              acceptorPotential - donorPotential,
              electrons,
              temp,
            );
            applyStep(
              "Displacement",
              [donor + "_s", acceptor],
              [donor, acceptor + "_s"],
              "Electrons move to " +
                nameOf(acceptor) +
                ". Standard cell potential = " +
                formatSig(acceptorPotential - donorPotential) +
                " V. ΔG° ≈ " +
                formatSig(deltaG) +
                " kJ/mol and log₁₀ K ≈ " +
                formatSig(logK) +
                " for " +
                electrons +
                " transferred electrons. Assumes constant potential and no passivation.",
              Infinity,
              DISPLACEMENT_HEAT[donor + "/" + acceptor] ?? 0,
            );
          }
        }
      }
    }

    // Organic synthesis reactions (run above activation threshold; acid-catalysed where noted).
    if (!options?.deferSlowKinetics) {
      if (
        !esterified &&
        temp >= 55 &&
        quantities.H > 0 &&
        quantities.HAc &&
        quantities["ref:C2H5OH"]
      ) {
        const cap = Math.min(quantities.HAc, quantities["ref:C2H5OH"]) * 0.67;
        if (
          applyStep(
            "Esterification",
            ["HAc", "ref:C2H5OH"],
            ["ref:CH3COOC2H5", "H2O"],
            "Acid-catalysed Fischer esterification reaches ~67% equilibrium yield.",
            cap,
            4,
            true,
          )
        ) {
          esterified = true;
        }
      }
      if (temp >= 45 && (quantities.H > 0 || quantities["ref:H3PO4"] > 0)) {
        applyStep(
          "Acetylation",
          ["ref:C7H6O3", "ref:C4H6O3"],
          ["ref:C9H8O4", "HAc"],
          "Acid-catalysed acetylation of salicylic acid yields aspirin and acetic acid.",
          Infinity,
          58,
          true,
        );
      }
      if (temp >= 45 && waterMl) {
        applyStep(
          "Saponification",
          ["ref:CH3COOC2H5", "OH"],
          ["Ac", "ref:C2H5OH"],
          "Base-promoted ester hydrolysis irreversibly yields acetate and ethanol.",
          Infinity,
          54,
        );
        applyStep(
          "Hydrolysis",
          ["ref:C9H8O4", "OH"],
          ["Salicylate", "HAc"],
          "Alkaline hydrolysis cleaves aspirin into salicylate and acetic acid.",
          Infinity,
          48,
        );
      }
      if (temp >= 50) {
        applyStep(
          "Oxidation",
          ["ref:C2H5OH", "ref:H2O2"],
          ["ref:C2H4O", "H2O"],
          "Peroxide oxidation converts ethanol to acetaldehyde.",
          Infinity,
          140,
          true,
        );
        applyStep(
          "Oxidation",
          ["ref:C3H8O", "ref:H2O2"],
          ["ref:C3H6O", "H2O"],
          "Peroxide oxidation converts isopropanol to acetone.",
          Infinity,
          150,
          true,
        );
      }
    } else if (
      (quantities.Zn_s && quantities.H) ||
      (quantities.HAc && quantities["ref:C2H5OH"]) ||
      (quantities["ref:CH3COOC2H5"] && quantities.OH) ||
      (quantities["ref:C7H6O3"] && quantities["ref:C4H6O3"]) ||
      (quantities["ref:C9H8O4"] && quantities.OH) ||
      quantities["ref:H2O2"]
    ) {
      notes.add(
        "Timed kinetics active: advance the reaction clock to progress slow reactions.",
      );
    }

    if (steps.length === stepsBefore) break;
    if (pass === 7) {
      notes.add("Iteration limit reached. Further changes are uncertain.");
    }
  }

  const remainingKeys = Object.keys(quantities);
  const hasHazard =
    remainingKeys.some((id) => HAZARD_SPECIES.has(id)) || gas > 0;
  const isStock =
    (remainingKeys.length === 1 && singleStockSpecies.has(remainingKeys[0])) ||
    multiStockSpecies.some((ions) => remainingKeys.every((id) => ions.has(id)));
  const isSimple =
    isStock || remainingKeys.every((id) => SIMPLE_SPECIES.has(id));

  const custom = remainingKeys.some(
    (id) => id.startsWith("custom:") && !acidPairs.has(id),
  );
  if (custom)
    notes.add(
      "Custom reagents use supplied properties. Reactions beyond supported acid equilibria are uncertain.",
    );
  const hasUnknown = !!(
    remainingKeys.some((id) => !records.has(id)) ||
    (waterMl > 0 &&
      (quantities.MnO4 ||
        (quantities.Fe3 && quantities.I) ||
        (quantities.Cu && quantities.I) ||
        (quantities.Ag && quantities.OH) ||
        (quantities.H &&
          remainingKeys.some(
            (id) => id.endsWith("_s") && id !== "Zn_s" && id !== "Fe_s",
          )) ||
        (quantities.CO3 && (quantities.Cu || quantities.Fe3))))
  );

  if (hasUnknown) {
    notes.add(
      "Some redox, complexation or solid reactions are outside this model. Results may be partial.",
    );
  }
  if (
    steps.some((step) => step.kind === "Precipitation") &&
    Math.abs(temp - 25) > 5
  ) {
    notes.add("Ksp adjusted via van 't Hoff ΔH°sol estimate from 25 °C.");
  }
  if (volumeMl > 0 && waterMl === 0) {
    notes.add(
      "Non-aqueous organic medium; aqueous acid–base reactions are skipped.",
    );
  }
  if (temp >= G.water.boil) {
    notes.add(
      "Above normal boiling point; vapour-pressure equilibrium requires pressurised containment.",
    );
  }

  // Resolving an already dissolved stock into analytical ions is not
  // evidence that a new chemical reaction occurred in the mixture.
  const netSteps = steps.filter((step) => step.kind !== "Dissociation");
  const status = netSteps.length
    ? "reacted"
    : custom || hasUnknown || (waterMl > 0 && !isSimple && !notes.size)
      ? "unknown"
      : "unchanged";

  const last = netSteps.length
    ? netSteps.map((step) => step.kind).join(", ")
    : status === "unknown"
      ? "Insufficient data for a further prediction"
      : quantities.BTB || quantities.PhPh || quantities.MO
        ? "Indicator colour follows pH"
        : "No net reaction in this model";

  if (steps.length && !netSteps.length) notes.add(last + ".");
  return {
    q: quantities,
    temp,
    ml: volumeMl,
    steps,
    gas,
    status,
    last,
    notes: [...notes],
    warning: hasHazard
      ? "Virtual only · Reagents may be hazardous. Never reproduce mixtures."
      : "",
    events: steps.map((step) =>
      [step.kind, step.equation, explain(step)].join("|"),
    ),
  };
}

export const AlchemistEngine = {
  evaluate,
  explain,
  solveCoupled: solveCoupledEquilibrium,
};

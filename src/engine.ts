import { equilibrate, redox } from "./equilibrium.ts";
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
const coefficientCache = new Map<string, number[]>();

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
      (id, index) => (coeffs[index] === 1 ? "" : coeffs[index]) + G.get(id).formula,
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

function evaluate(mixture: Mixture) {
  if (
    !Number.isFinite(mixture.ml) ||
    mixture.ml < 0 ||
    !Number.isFinite(mixture.temp) ||
    Object.values(mixture.q).some((amount) => !Number.isFinite(amount) || amount < 0)
  ) {
    throw Error("Invalid mixture");
  }

  const quantities = { ...mixture.q };
  const volumeMl = mixture.ml;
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
  ) {
    if (!volumeMl || !left.every(isPresent)) return false;

    const coeffs = getCoefficients(left, right);
    const molecular =
      kind === "Precipitation" || (kind === "Neutralisation" && left[0] === "H")
        ? molecularExample(quantities, left, right[0])
        : undefined;
    const availableRatios = left.map((id, index) => quantities[id] / coeffs[index]);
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
      if (id === "CO2") gas += mmol;
      else if (id !== "H2O") quantities[id] = (quantities[id] || 0) + mmol;
    }

    const heat = extent * heatPerMol;
    temp += heat / (G.water.capacity * volumeMl);

    const formatSide = (terms: Term[]) =>
      terms
        .map(
          (term) =>
            (term.coefficient === 1 ? "" : String(term.coefficient)) +
            nameOf(term.id) +
            (term.id === "CO2" ? " ↑" : ""),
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

  if (quantities.salt_s && volumeMl) {
    const saturationRoom =
      (6.1 + 0.004 * (temp - 20)) * volumeMl -
      Math.max(quantities.Na || 0, quantities.Cl || 0);
    applyStep(
      "Dissolution",
      ["salt_s"],
      ["Na", "Cl"],
      "Water separates salt ions up to the estimated saturation limit.",
      saturationRoom,
    );
  }

  if (volumeMl) {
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

  for (let pass = 0; volumeMl && pass < 8; pass++) {
    const stepsBefore = steps.length;
    applyStep(
      "Neutralisation",
      ["H", "OH"],
      ["H2O"],
      "Hydrogen and hydroxide ions form water.",
      Infinity,
      G.water.neutralisation,
    );
    applyStep(
      "Neutralisation",
      ["HAc", "OH"],
      ["Ac", "H2O"],
      "Acetic acid donates a proton to hydroxide.",
    );
    applyStep("Proton transfer", ["H", "Ac"], ["HAc"], "Acetate accepts a proton.");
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

    for (const solidDef of G.solids) {
      if (solidDef.b === "OH") {
        applyStep(
          "Dissolution",
          [solidDef.id, "H"],
          [solidDef.a, "H2O"],
          "The acid neutralises hydroxide in the solid.",
        );
      }
      if (solidDef.b === "CO3" && quantities[solidDef.id] && (quantities.H || quantities.HAc)) {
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

    const { changes, converged, pool } = equilibrate(quantities, volumeMl);
    if (!converged) {
      notes.add("Competing solids did not converge. Results are approximate.");
    }
    for (const change of changes) {
      if (Math.abs(change.extent) > 1e-10) {
        const isForming = change.extent > 0;
        const reason =
          "Initial Q = " +
          formatSig(change.initial) +
          ", Ksp = " +
          change.ksp +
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
      } else if (!pass && change.initial > 0 && change.initial <= change.ksp) {
        notes.add(
          "Q = " +
            formatSig(change.initial) +
            " does not exceed Ksp = " +
            change.ksp +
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
            getCoefficients([donor + "_s", acceptor], [donor, acceptor + "_s"])[0] *
            G.get(donor).charge;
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
          );
        }
      }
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
    multiStockSpecies.some((ions) =>
      remainingKeys.every((id) => ions.has(id)),
    );
  const isSimple = isStock || remainingKeys.every((id) => SIMPLE_SPECIES.has(id));

  const hasUnknown = !!(
    remainingKeys.some((id) => !records.has(id)) ||
    quantities.MnO4 ||
    (quantities.Fe3 && quantities.I) ||
    (quantities.Cu && quantities.I) ||
    (quantities.Ag && quantities.OH) ||
    (quantities.H && remainingKeys.some((id) => id.endsWith("_s"))) ||
    (quantities.OH > 1e-4 * volumeMl && quantities["Zn(OH)₂_s"]) ||
    (quantities.CO3 && (quantities.Cu || quantities.Fe3))
  );

  if (hasUnknown) {
    notes.add(
      "Some redox, complexation or solid reactions are outside this model. Results may be partial.",
    );
  }
  if (steps.some((step) => step.kind === "Precipitation") && Math.abs(temp - 25) > 5) {
    notes.add("Solubility thresholds use 25 °C data.");
  }
  if (temp >= G.water.boil) {
    notes.add("Boiling is outside the solution model.");
  }

  const status = steps.length
    ? "reacted"
    : hasUnknown || (!isSimple && !notes.size)
      ? "unknown"
      : "unchanged";

  const last = steps.length
    ? steps.map((step) => step.kind).join(", ")
    : status === "unknown"
      ? "Insufficient data for a further prediction"
      : quantities.BTB || quantities.PhPh || quantities.MO
        ? "Indicator colour follows pH"
        : "No net reaction in this model";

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
    events: steps.map((step) => [step.kind, step.equation, explain(step)].join("|")),
  };
}

export const AlchemistEngine = { evaluate, explain };

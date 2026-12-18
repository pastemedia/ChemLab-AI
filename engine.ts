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
const stockSpecies = library.map(([, , , parts]) => new Set(parts.split(" ")));
const reductionSeries = Object.entries(G.potentials).sort(
  (a, b) => b[1] - a[1],
);
const sig = (x: number) => Number(x.toPrecision(4));
const cache = new Map<string, number[]>();
function coefficients(left: string[], right: string[]) {
  const key = left.join(",") + ">" + right.join(",");
  if (!cache.has(key))
    cache.set(key, balance(left.map(G.get), right.map(G.get)));
  return cache.get(key)!;
}
// Reconstruct a teaching example only for a simple four-ion mixture.
// This is one molecular representation, not a claim about the mixing history.
const binaryStocks = new Map<string, string>();
for (const e of records.values()) {
  const parts = e.links
    .filter((l) => l.label === "Dissociates into")
    .map((l) => l.id)
    .sort();
  if (parts.length === 2) binaryStocks.set(parts.join(","), e.id);
}
function molecularExample(q: Mixture["q"], left: string[], product: string) {
  const spectator = Object.keys(q).filter(
    (id) => !left.includes(id) && G.get(id)?.charge,
  );
  if (
    spectator.length !== 2 ||
    spectator.some(
      (id) => !["Na", "K", "Li", "Cl", "SO4", "NO3", "Br", "I"].includes(id),
    )
  )
    return;
  const partner = (id: string) =>
    spectator.find((k) => G.get(k).charge * G.get(id).charge < 0);
  const stock = (a: string, b: string) =>
    binaryStocks.get([a, b].sort().join(","));
  const a = stock(left[0], partner(left[0]) || ""),
    b = stock(left[1], partner(left[1]) || ""),
    salt = stock(spectator[0], spectator[1]);
  if (!a || !b || !salt) return;
  try {
    const c = coefficients([a, b], [product, salt]);
    const terms = [a, b, product, salt].map(
      (k, i) => (c[i] === 1 ? "" : c[i]) + G.get(k).formula,
    );
    return terms[0] + " + " + terms[1] + " → " + terms[2] + " + " + terms[3];
  } catch {
    return;
  }
}
function explain(s: Step) {
  const excess = s.inputs.filter((t) => !s.limiting.includes(t.id));
  const limits = !s.limiting.length
    ? "Solubility limits the reaction."
    : excess.length
      ? s.limiting.map(nameOf).join(", ") +
        " limiting, " +
        excess.map((t) => nameOf(t.id)).join(", ") +
        " in excess."
      : "Reactants consumed in stoichiometric proportions.";
  return (
    s.reason +
    " " +
    limits +
    (s.heat ? " About " + sig(s.heat) + " J released." : "")
  );
}
function evaluate(input: Mixture) {
  if (
    !Number.isFinite(input.ml) ||
    input.ml < 0 ||
    !Number.isFinite(input.temp) ||
    Object.values(input.q).some((n) => !Number.isFinite(n) || n < 0)
  )
    throw Error("Invalid mixture");
  const q = { ...input.q },
    ml = input.ml;
  let temp = input.temp,
    gas = 0;
  const steps: Step[] = [],
    notes = new Set<string>();
  const present = (k: string) => q[k] > 0;
  if (Object.keys(q).some((k) => !records.has(k)))
    notes.add("Unrecognised species. Only known components are evaluated.");
  function apply(
    kind: string,
    left: string[],
    right: string[],
    reason: string,
    max = Infinity,
    heatPerMol = 0,
  ) {
    if (!ml || !left.every(present)) return false;
    const c = coefficients(left, right);
    const molecular =
      kind === "Precipitation" || (kind === "Neutralisation" && left[0] === "H")
        ? molecularExample(q, left, right[0])
        : undefined;
    const available = left.map((id, i) => q[id] / c[i]);
    const extent = Math.min(max, ...available);
    if (!(extent > 1e-12)) return false;
    const terms = (ids: string[], offset: number) =>
      ids.map((id, i) => {
        const coefficient = c[i + offset],
          mmol = extent * coefficient;
        return {
          id,
          coefficient,
          mmol,
          available: offset === 0 ? q[id] : undefined,
          grams: (mmol * G.get(id).mass) / 1000,
        };
      });
    const inputs = terms(left, 0),
      outputs = terms(right, left.length);
    for (const { id, mmol } of inputs) {
      q[id] -= mmol;
      if (q[id] <= 0) delete q[id];
    }
    for (const { id, mmol } of outputs) {
      if (id === "CO2") gas += mmol;
      else if (id !== "H2O") q[id] = (q[id] || 0) + mmol;
    }
    const heat = extent * heatPerMol;
    temp += heat / (G.water.capacity * ml);
    const side = (terms: Term[]) =>
      terms
        .map(
          (t) =>
            (t.coefficient === 1 ? "" : String(t.coefficient)) +
            nameOf(t.id) +
            (t.id === "CO2" ? " ↑" : ""),
        )
        .join(" + ");
    steps.push({
      kind,
      molecular,
      equation: side(inputs) + " → " + side(outputs),
      reason,
      extent,
      inputs,
      outputs,
      limiting: left.filter((k) => !present(k)),
      heat,
    });
    return true;
  }
  if (q.salt_s && ml) {
    const room =
      (6.1 + 0.004 * (temp - 20)) * ml - Math.max(q.Na || 0, q.Cl || 0);
    apply(
      "Dissolution",
      ["salt_s"],
      ["Na", "Cl"],
      "Water separates salt ions up to the estimated saturation limit.",
      room,
    );
  }
  for (let pass = 0; ml && pass < 8; pass++) {
    const before = steps.length;
    apply(
      "Neutralisation",
      ["H", "OH"],
      ["H2O"],
      "Hydrogen and hydroxide ions form water.",
      Infinity,
      G.water.neutralisation,
    );
    apply(
      "Neutralisation",
      ["HAc", "OH"],
      ["Ac", "H2O"],
      "Acetic acid donates a proton to hydroxide.",
    );
    apply("Proton transfer", ["H", "Ac"], ["HAc"], "Acetate accepts a proton.");
    apply(
      "Proton transfer",
      ["H", "CO3"],
      ["HCO3"],
      "Carbonate accepts a proton.",
    );
    apply(
      "Gas evolution",
      ["H", "HCO3"],
      ["H2O", "CO2"],
      "Carbonic acid decomposes and carbon dioxide escapes.",
    );
    apply(
      "Proton transfer",
      ["HAc", "CO3"],
      ["Ac", "HCO3"],
      "Carbonate accepts a proton from acetic acid.",
    );
    apply(
      "Gas evolution",
      ["HAc", "HCO3"],
      ["Ac", "H2O", "CO2"],
      "Carbon dioxide leaves the open vessel.",
    );
    apply(
      "Proton transfer",
      ["OH", "HCO3"],
      ["CO3", "H2O"],
      "Hydroxide removes a proton from bicarbonate.",
    );
    for (const s of G.solids) {
      if (s.b === "OH")
        apply(
          "Dissolution",
          [s.id, "H"],
          [s.a, "H2O"],
          "The acid neutralises hydroxide in the solid.",
        );
      if (s.b === "CO3" && q[s.id] && (q.H || q.HAc)) {
        const acid = q.H ? "H" : "HAc";
        apply(
          "Gas evolution",
          [s.id, acid],
          acid === "H" ? [s.a, "H2O", "CO2"] : [s.a, "H2O", "CO2", "Ac"],
          "Acid reacts with the solid carbonate. Two acid equivalents release one carbon dioxide molecule.",
        );
      }
    }
    const { changes, converged, pool } = equilibrate(q, ml);
    if (!converged)
      notes.add("Competing solids did not converge. Results are approximate.");
    for (const s of changes) {
      if (Math.abs(s.extent) > 1e-10) {
        const forming = s.extent > 0;
        const why =
          "Initial Q = " +
          sig(s.initial) +
          ", Ksp = " +
          s.ksp +
          ". " +
          (forming ? "Solid forms." : "Solid dissolves.") +
          " Final Q ≈ " +
          sig(s.final) +
          ".";
        apply(
          forming ? "Precipitation" : "Dissolution",
          forming ? [s.a, s.b] : [s.id],
          forming ? [s.id] : [s.a, s.b],
          why,
          Math.abs(s.extent),
        );
      } else if (!pass && s.initial > 0 && s.initial <= s.ksp)
        notes.add(
          "Q = " +
            sig(s.initial) +
            " does not exceed Ksp = " +
            s.ksp +
            " for " +
            s.id.replace("_s", "") +
            ".",
        );
    }
    if (changes.some((c) => Math.abs(c.extent) > 1e-10)) {
      for (const { a, b, id } of changes)
        for (const k of [a, b, id]) {
          if (pool[k] > 0) q[k] = pool[k];
          else delete q[k];
        }
    }
    for (const [donor, E] of reductionSeries) {
      if (!q[donor + "_s"]) continue;
      for (const [acceptor, F] of reductionSeries) {
        if (F > E && q[donor + "_s"] && q[acceptor]) {
          const electrons =
            coefficients(
              [donor + "_s", acceptor],
              [donor, acceptor + "_s"],
            )[0] * G.get(donor).charge;
          const { deltaG, logK } = redox(F - E, electrons, temp);
          apply(
            "Displacement",
            [donor + "_s", acceptor],
            [donor, acceptor + "_s"],
            "Electrons move to " +
              nameOf(acceptor) +
              ". Standard cell potential = " +
              sig(F - E) +
              " V. ΔG° ≈ " +
              sig(deltaG) +
              " kJ/mol and log₁₀ K ≈ " +
              sig(logK) +
              " for " +
              electrons +
              " transferred electrons. Assumes constant potential and no passivation.",
          );
        }
      }
    }
    if (steps.length === before) break;
    if (pass === 7)
      notes.add("Iteration limit reached. Further changes are uncertain.");
  }
  const keys = Object.keys(q);
  const hazard =
    keys.some((k) =>
      ["MnO4", "Ba", "Ag", "H", "OH", "Fe3", "Cu", "Zn"].includes(k),
    ) || gas > 0;
  const stock = stockSpecies.some((ions) => keys.every((k) => ions.has(k)));
  const simple =
    stock ||
    keys.every((k) =>
      [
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
      ].includes(k),
    );
  const unknown = !!(
    keys.some((k) => !records.has(k)) ||
    q.MnO4 ||
    (q.Fe3 && q.I) ||
    (q.Cu && q.I) ||
    (q.Ag && q.OH) ||
    (q.H && keys.some((k) => k.endsWith("_s"))) ||
    (q.OH > 1e-4 * ml && q["Zn(OH)₂_s"]) ||
    (q.CO3 && (q.Cu || q.Fe3))
  );
  if (unknown)
    notes.add(
      "Some redox, complexation or solid reactions are outside this model. Results may be partial.",
    );
  if (steps.some((s) => s.kind === "Precipitation") && Math.abs(temp - 25) > 5)
    notes.add("Solubility thresholds use 25 °C data.");
  if (temp >= G.water.boil) notes.add("Boiling is outside the solution model.");
  const status = steps.length
    ? "reacted"
    : unknown || (!simple && !notes.size)
      ? "unknown"
      : "unchanged";
  const last = steps.length
    ? steps.map((e) => e.kind).join(", ")
    : status === "unknown"
      ? "Insufficient data for a further prediction"
      : q.BTB || q.PhPh || q.MO
        ? "Indicator colour follows pH"
        : "No net reaction in this model";
  return {
    q,
    temp,
    ml,
    steps,
    gas,
    status,
    last,
    notes: [...notes],
    warning: hazard
      ? "Virtual only · Reagents may be hazardous. Never reproduce mixtures."
      : "",
    events: steps.map((s) => [s.kind, s.equation, explain(s)].join("|")),
  };
}
export const AlchemistEngine = { evaluate, explain };

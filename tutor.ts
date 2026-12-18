import { AlchemistEngine } from "./engine.ts";
import { aqueous } from "./equilibrium.ts";
import { add, ph, type Vessel } from "./chemistry.ts";
import { nameOf } from "./graph.ts";

// Nearest-example intent classifier using inverse document frequency weights.
// Only the engine or a named reference tool supplies numeric answers.
const examples = {
  reaction: [
    "why did this happen explain reaction",
    "what formed products equation",
    "explain what happened when mixed",
    "why no reaction",
  ],
  acid: [
    "why this ph",
    "is acidic alkaline basic neutral",
    "hydrogen ions acidity buffer",
  ],
  energy: [
    "why temperature change heat released",
    "is exothermic endothermic",
    "delta g free energy redox voltage thermodynamics",
  ],
  yield: [
    "how much mass formed grams yield",
    "which limiting reactant excess reagent",
    "calculate stoichiometry moles product",
  ],
  solid: [
    "why precipitate precipitated solid cloudy crystals",
    "solubility ksp equilibrium dissolve saturation",
  ],
  gas: ["why bubbles gas fizzing carbon dioxide"],
  contents: [
    "what inside vessel contents",
    "concentration solution volume mixture ions",
  ],
  color: ["why colour color change blue pink indicator"],
  structure: [
    "functional groups",
    "exact molecular mass structure chemmcp",
    "hydrogen bonds rings",
  ],
};
type Intent = keyof typeof examples;
const tokens = (x: string) =>
  new Set(
    x
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.filter(
        (w) =>
          ![
            "is",
            "the",
            "a",
            "it",
            "did",
            "why",
            "what",
            "this",
            "how",
            "formed",
            "change",
            "which",
            "in",
            "my",
            "of",
            "when",
            "does",
            "are",
            "do",
            "with",
            "to",
          ].includes(w),
      ) || [],
  );
const training = (Object.keys(examples) as Intent[]).flatMap((label) =>
  examples[label].map((text) => ({ label, words: tokens(text) })),
);
const weights = new Map(
  [...new Set(training.flatMap((x) => [...x.words]))].map((w) => [
    w,
    Math.log(
      1 + training.length / training.filter((x) => x.words.has(w)).length,
    ),
  ]),
);
export function classify(text: string) {
  const input = tokens(text);
  let best = 0,
    label: Intent | "unknown" = "unknown";
  for (const doc of training) {
    let score = 0;
    for (const w of doc.words) if (input.has(w)) score += weights.get(w)! ** 2;
    score /= Math.sqrt(doc.words.size || 1);
    if (score > best) {
      best = score;
      label = doc.label;
    }
  }
  return label;
}
const fmt = (n: number) => Number(n.toPrecision(4));
export function predict(v: Vessel, index: number, quantity: number) {
  const trial = structuredClone(v);
  add(trial, index, quantity);
  return trial;
}
export function explainSample(v: Vessel, intent: Intent | "unknown") {
  const eq = aqueous(v),
    steps = v.steps || [];
  const fallback = v.events.length
    ? v.events.map((e) => e.split("|").slice(1).join(". ")).join(" ")
    : v.last;
  if (intent === "acid") {
    if (!eq || v.frozen)
      return "Select liquid water or a solution to calculate pH.";
    const p = ph(v)!;
    return (
      "pH " +
      p.toFixed(2) +
      " is " +
      (Math.abs(p - eq.neutral) < 0.01
        ? "neutral"
        : p < eq.neutral
          ? "acidic"
          : "basic") +
      " at " +
      v.temp.toFixed(1) +
      " °C. Neutral pH here is " +
      eq.neutral.toFixed(2) +
      ". Estimated [H⁺] = " +
      fmt(eq.hydrogen) +
      " M and [OH⁻] = " +
      fmt(eq.hydroxide) +
      " M. The solver balances charge, including water and supported weak acids."
    );
  }
  if (intent === "energy") {
    const heat = steps.reduce((a, s) => a + s.heat, 0);
    return (
      "Temperature " +
      v.temp.toFixed(2) +
      " °C. " +
      (heat
        ? "Strong acid–base neutralisation released about " +
          fmt(heat) +
          " J. Using 4.18 J/(g·K) and 1 g/mL gives a rise of " +
          fmt(heat / (4.18 * v.ml)) +
          " °C."
        : "No heat estimate for this step. This does not imply zero heat.") +
      " " +
      steps
        .filter((s) => s.kind === "Displacement")
        .map((s) => s.reason)
        .join(" ")
    );
  }
  if (intent === "yield")
    return steps.length
      ? steps
          .map(
            (s) =>
              s.equation +
              "\n" +
              s.outputs
                .map(
                  (t) =>
                    nameOf(t.id) +
                    " · " +
                    fmt(t.mmol) +
                    " mmol, " +
                    fmt(t.grams) +
                    " g",
                )
                .join("\n") +
              "\n" +
              AlchemistEngine.explain(s),
          )
          .join("\n")
      : "No calculated yield for this action. " + fallback;
  if (intent === "solid")
    return (
      "Q is the product of dissolved ion concentrations raised to their coefficients. Above Ksp, solid can form. Below Ksp, an existing solid can dissolve. " +
      (steps
        .filter((s) => ["Dissolution", "Precipitation"].includes(s.kind))
        .map((s) => s.reason)
        .join(" ") || "No solid change was recorded for this step.")
    );
  if (intent === "gas")
    return v.gas
      ? "The model released " +
          fmt(v.gas) +
          " mmol of CO₂ from carbonate chemistry. Gas escapes from the open vessel."
      : "The model reports no gas release for this step.";
  if (intent === "contents")
    return (
      v.label +
      " · " +
      fmt(v.ml) +
      " mL. " +
      Object.entries(v.q)
        .map(
          ([k, n]) =>
            nameOf(k) +
            " " +
            fmt(n) +
            " mmol" +
            (v.ml && !k.endsWith("_s") ? " (" + fmt(n / v.ml) + " M)" : ""),
        )
        .join(", ")
    );
  if (intent === "color")
    return (
      (v.q.PhPh
        ? "Phenolphthalein becomes pink above about pH 8.2. "
        : v.q.BTB
          ? "Bromothymol blue shifts from yellow to blue between pH 6 and 7.6. "
          : v.q.MO
            ? "Methyl orange changes from red to yellow near pH 3.1–4.4. "
            : "") +
      (v.q.Cu
        ? "Dissolved Cu²⁺ contributes blue. "
        : v.q.MnO4
          ? "Permanganate contributes purple. "
          : "") +
      "Solution colour is schematic. Concentration, indicators and the presence of solids affect the display."
    );
  if (intent === "reaction")
    return steps.length
      ? steps
          .map((s) => s.equation + "\n" + AlchemistEngine.explain(s))
          .join("\n")
      : fallback + " Try asking about pH or contents.";
  return "I can explain the current reaction, pH, precipitates, mass, heat, gas and colour. Use Predict to test a mixture, or ask about functional groups.";
}

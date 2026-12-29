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

const STOP_WORDS = new Set([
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
]);

const tokenize = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.filter((word) => !STOP_WORDS.has(word)) || [],
  );

const trainingDocs = (Object.keys(examples) as Intent[]).flatMap((label) =>
  examples[label].map((text) => ({ label, words: tokenize(text) })),
);

const idfWeights = new Map(
  [...new Set(trainingDocs.flatMap((doc) => [...doc.words]))].map((word) => [
    word,
    Math.log(
      1 +
        trainingDocs.length /
          trainingDocs.filter((doc) => doc.words.has(word)).length,
    ),
  ]),
);

export function classify(question: string) {
  const inputWords = tokenize(question);
  let bestScore = 0;
  let bestLabel: Intent | "unknown" = "unknown";

  for (const doc of trainingDocs) {
    let score = 0;
    for (const word of doc.words) {
      if (inputWords.has(word)) score += idfWeights.get(word)! ** 2;
    }
    score /= Math.sqrt(doc.words.size || 1);
    if (score > bestScore) {
      bestScore = score;
      bestLabel = doc.label;
    }
  }
  return bestLabel;
}

const formatSig = (value: number) => Number(value.toPrecision(4));

export function predict(
  currentVessel: Vessel,
  reagentIndex: number,
  quantity: number,
) {
  const trial = structuredClone(currentVessel);
  add(trial, reagentIndex, quantity);
  return trial;
}

export function explainSample(sample: Vessel, intent: Intent | "unknown") {
  const eq = aqueous(sample);
  const steps = sample.steps || [];
  const fallback = sample.events.length
    ? sample.events
        .map((event) => event.split("|").slice(1).join(". "))
        .join(" ")
    : sample.last;

  if (intent === "acid") {
    if (!eq || sample.frozen) {
      return "Select liquid water or a solution to calculate pH.";
    }
    const currentPh = ph(sample)!;
    return (
      "pH " +
      currentPh.toFixed(2) +
      " is " +
      (Math.abs(currentPh - eq.neutral) < 0.01
        ? "neutral"
        : currentPh < eq.neutral
          ? "acidic"
          : "basic") +
      " at " +
      sample.temp.toFixed(1) +
      " °C. Neutral pH here is " +
      eq.neutral.toFixed(2) +
      ". Estimated [H⁺] = " +
      formatSig(eq.hydrogen) +
      " M and [OH⁻] = " +
      formatSig(eq.hydroxide) +
      " M. The solver balances charge, including water and supported weak acids."
    );
  }

  if (intent === "energy") {
    const totalHeat = steps.reduce((sum, step) => sum + step.heat, 0);
    return (
      "Temperature " +
      sample.temp.toFixed(2) +
      " °C. " +
      (totalHeat
        ? "The simulated reactions " +
          (totalHeat > 0 ? "released" : "absorbed") +
          " about " +
          formatSig(Math.abs(totalHeat)) +
          " J." +
          (sample.ml > 0
            ? " Assuming 4.18 J/(g·K) and 1 g/mL, the estimated temperature change is " +
              formatSig(totalHeat / (4.18 * sample.ml)) +
              " °C."
            : "")
        : "No heat estimate for this step. This does not imply zero heat.") +
      " " +
      steps
        .filter((step) => step.kind === "Displacement")
        .map((step) => step.reason)
        .join(" ")
    );
  }

  if (intent === "yield") {
    return steps.length
      ? steps
          .map(
            (step) =>
              step.equation +
              "\n" +
              step.outputs
                .map(
                  (term) =>
                    nameOf(term.id) +
                    " · " +
                    formatSig(term.mmol) +
                    " mmol, " +
                    formatSig(term.grams) +
                    " g",
                )
                .join("\n") +
              "\n" +
              AlchemistEngine.explain(step),
          )
          .join("\n")
      : "No calculated yield for this action. " + fallback;
  }

  if (intent === "solid") {
    return (
      "Q is the product of dissolved ion concentrations raised to their coefficients. Above Ksp, solid can form. Below Ksp, an existing solid can dissolve. " +
      (steps
        .filter((step) => ["Dissolution", "Precipitation"].includes(step.kind))
        .map((step) => step.reason)
        .join(" ") || "No solid change was recorded for this step.")
    );
  }

  if (intent === "gas") {
    return sample.gas
      ? "The model released " +
          formatSig(sample.gas) +
          " mmol of CO₂ from carbonate chemistry. Gas escapes from the open vessel."
      : "The model reports no gas release for this step.";
  }

  if (intent === "contents") {
    return (
      sample.label +
      " · " +
      formatSig(sample.ml) +
      " mL. " +
      Object.entries(sample.q)
        .map(
          ([id, amount]) =>
            nameOf(id) +
            " " +
            formatSig(amount) +
            " mmol" +
            (sample.ml && !id.endsWith("_s")
              ? " (" + formatSig(amount / sample.ml) + " M)"
              : ""),
        )
        .join(", ")
    );
  }

  if (intent === "color") {
    return (
      (sample.q.PhPh
        ? "Phenolphthalein becomes pink above about pH 8.2. "
        : sample.q.BTB
          ? "Bromothymol blue shifts from yellow to blue between pH 6 and 7.6. "
          : sample.q.MO
            ? "Methyl orange changes from red to yellow near pH 3.1–4.4. "
            : "") +
      (sample.q.Cu
        ? "Dissolved Cu²⁺ contributes blue. "
        : sample.q.MnO4
          ? "Permanganate contributes purple. "
          : "") +
      "Solution colour is schematic. Concentration, indicators and the presence of solids affect the display."
    );
  }

  if (intent === "reaction") {
    return steps.length
      ? steps
          .map((step) => step.equation + "\n" + AlchemistEngine.explain(step))
          .join("\n")
      : fallback + " Try asking about pH or contents.";
  }

  return "I can explain the current reaction, pH, precipitates, mass, heat, gas and colour. Use Predict to test a mixture, or ask about functional groups.";
}

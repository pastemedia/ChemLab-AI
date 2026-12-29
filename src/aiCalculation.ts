import { parseFormula } from "./formula.ts";

export type Quantity = { label: string; value: number; unit: string };
const units: Record<string, [string, number]> = {
  mol: ["mol", 1],
  mmol: ["mol", 1e-3],
  µmol: ["mol", 1e-6],
  umol: ["mol", 1e-6],
  L: ["L", 1],
  mL: ["L", 1e-3],
  ml: ["L", 1e-3],
  l: ["L", 1],
  µL: ["L", 1e-6],
  M: ["M", 1],
  mM: ["M", 1e-3],
  "mol/L": ["M", 1],
  "mmol/L": ["M", 1e-3],
  g: ["g", 1],
  mg: ["g", 1e-3],
  kg: ["g", 1000],
  "g/mol": ["g/mol", 1],
  K: ["K", 1],
  "°C": ["K", 1],
  kPa: ["kPa", 1],
  atm: ["kPa", 101.325],
  Pa: ["kPa", 0.001],
};
export function questionValues(question: string): Quantity[] {
  question = question.replace(/−/g, "-");
  if (/\d,\d/.test(question))
    throw Error("Use a decimal point and omit thousands separators.");
  const values: Quantity[] = [];
  const pattern =
    /(?<![\w.])([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?)\s*(mmol\/L|mol\/L|g\/mol|mmol|µmol|umol|mol|mL|ml|µL|L|l|mM|M|mg|kg|g|K|°C|kPa|atm|Pa)(?![\w/])/gu;
  for (const [label, n, u] of question.matchAll(pattern)) {
    const [unit, factor] = units[u];
    const value = Number(n) * factor + (u === "°C" ? 273.15 : 0);
    if (!Number.isFinite(value) || value < 0)
      throw Error(
        "Use finite, nonnegative quantities and temperatures above absolute zero.",
      );
    values.push({ label, value, unit });
  }
  return values;
}
const rules = {
  molarity: ["mol L", "c = n / V", "M", (n: number, v: number) => n / v],
  amount: ["M L", "n = c × V", "mol", (c: number, v: number) => c * v],
  volume: ["mol M", "V = n / c", "L", (n: number, c: number) => n / c],
  dilution: [
    "M L L",
    "c₂ = c₁ × V₁ / V₂",
    "M",
    (c: number, v: number, f: number) => (c * v) / f,
  ],
  stockVolume: [
    "M L M",
    "V₁ = c₂ × V₂ / c₁",
    "L",
    (c: number, v: number, s: number) => (c * v) / s,
  ],
  molarMass: ["g/mol", "M = sum of atomic masses", "g/mol", (m: number) => m],
  mass: ["mol g/mol", "m = n × M", "g", (n: number, m: number) => n * m],
  fromMass: ["g g/mol", "n = m / M", "mol", (m: number, w: number) => m / w],
  solutionMass: [
    "M L g/mol",
    "m = c × V × M",
    "g",
    (c: number, v: number, m: number) => c * v * m,
  ],
  fromSolute: [
    "g g/mol L",
    "c = m / (M × V)",
    "M",
    (m: number, w: number, v: number) => m / (w * v),
  ],
  yield: [
    "g g",
    "Yield = actual / theoretical × 100",
    "%",
    (a: number, t: number) => (100 * a) / t,
  ],
  ph: ["M", "pH = −log₁₀([H⁺] / 1 M)", "pH", (h: number) => -Math.log10(h)],
  gasPressure: [
    "mol K L",
    "P = n × 8.314462618 × T / V",
    "kPa",
    (n: number, t: number, v: number) => (n * 8.314462618 * t) / v,
  ],
  gasVolume: [
    "mol K kPa",
    "V = n × 8.314462618 × T / P",
    "L",
    (n: number, t: number, p: number) => (n * 8.314462618 * t) / p,
  ],
} as const;
export const calculationPrompt =
  `You are a chemistry calculator. Return one JSON object only: {"operation":"amount","inputs":[0,1],"result":0.005}. Choose an operation matching the question. inputs are ZERO-BASED indices into the provided quantities, in formula order. Values are already converted. Use each index once. For a molar mass operand you may instead supply an exact chemical formula string present in the question, e.g. {"operation":"fromMass","inputs":[0,"NaCl"],"result":0.1}. Compute the numeric result in the stated output unit. Use ph only for explicit hydrogen ion concentrations, never infer dissociation. Use sample data only if asked. No procedures or invented facts. If insufficient or unsupported return {"operation":"unsupported"}. Operations with ordered input units, equations and result units:\n` +
  Object.entries(rules)
    .map(
      ([op, [args, equation, out]]) =>
        op + " (" + args + ") " + equation + " → " + out,
    )
    .join("\n");
const fmt = (v: number) => String(Number(v.toPrecision(7)));
export function checkCalculation(
  raw: string,
  question: string,
  quantities: Quantity[],
) {
  const invalid = () =>
    new Error(
      "Cannot verify the model’s calculation. Include all quantities, units and any chemical formula in your question.",
    );
  let plan;
  try {
    plan = JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, ""),
    );
  } catch {
    throw invalid();
  }
  if (
    typeof plan?.operation !== "string" ||
    !Object.hasOwn(rules, plan.operation) ||
    !Array.isArray(plan.inputs)
  )
    throw invalid();
  const [args, equation, out, compute] =
    rules[plan.operation as keyof typeof rules];
  const expected = args.split(" ");
  if (
    expected.length !== plan.inputs.length ||
    new Set(plan.inputs).size !== expected.length
  )
    throw invalid();
  const values = expected.map((unit, i) => {
    const input = plan.inputs[i];
    if (unit === "g/mol" && typeof input === "string") {
      if (!input || !question.match(/[A-Za-z0-9₀-₉()[\]·]+/gu)?.includes(input))
        throw invalid();
      const value = parseFormula(input).mass;
      if (!(value > 0)) throw invalid();
      return { label: input, value, unit };
    }
    const q = quantities[input];
    if (
      !Number.isInteger(input) ||
      !q ||
      q.unit !== unit ||
      !Number.isFinite(q.value) ||
      q.value < 0 ||
      (unit === "K" && q.value === 0)
    )
      throw invalid();
    return q;
  });
  const [a, b, c] = values.map((q) => q.value);
  if (
    (plan.operation === "dilution" && c < b) ||
    (plan.operation === "stockVolume" && a > c)
  )
    throw Error(
      "Dilution requires a final volume at least as large as the stock volume and a concentration no higher than the stock.",
    );
  if (
    plan.operation === "ph" &&
    !/hydrogen ion|hydronium|H[₃3]?O?[⁺+]/i.test(question) &&
    values[0].label !== "Ideal [H⁺]"
  )
    throw Error(
      "For ideal pH, specify [H⁺] or include the sample’s hydrogen ion concentration.",
    );
  const result = compute(a, b, c);
  if (!Number.isFinite(result)) throw invalid();
  const display = (n: number) =>
    out === "pH" ? "pH " + fmt(n) : fmt(n) + " " + out;
  const matched =
    Number.isFinite(plan.result) &&
    Math.abs(plan.result - result) <= Math.abs(result) * 0.001;
  const note = matched
    ? "AI arithmetic agrees within 0.1%."
    : Number.isFinite(plan.result)
      ? "AI returned " +
        display(plan.result) +
        ". The local calculation differs."
      : "The model selected the formula. ChemLab calculated the result.";
  return {
    result: display(result),
    equation,
    inputs: values
      .map((q) => q.label + " → " + fmt(q.value) + " " + q.unit)
      .join("\n"),
    note,
  };
}

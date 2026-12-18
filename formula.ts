import elements from "periodic-table/data.json" with { type: "json" };
export { elements };
const masses = new Map(
  elements.map((e) => [e.symbol, parseFloat(String(e.atomicMass))]),
);
type Counts = Record<string, number>;
export function parseFormula(input: string) {
  let formula = input.trim().replace(/\s+/g, "").replace(/−/g, "-");
  if (!formula || formula.length > 150)
    throw Error("Enter a formula up to 150 characters.");
  let charge = 0;
  formula = formula.replace(
    /(\^\d*|[⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻+-])$/,
    (_, n: string, s: string) => {
      const val = Number(n.replace("^", "").normalize("NFKC") || 1);
      if (val < 1 || val > 100) throw Error("Invalid charge");
      charge = val * ("⁺+".includes(s) ? 1 : -1);
      return "";
    },
  );
  formula = formula.replace(/[₀-₉]/g, (x) => x.normalize("NFKC"));
  const counts: Counts = {};
  const fail = () => {
    throw Error("Check symbols and groups. Use CuSO4·5H2O or SO4^2−.");
  };
  function merge(a: Counts, b: Counts, n: number) {
    for (const [k, m] of Object.entries(b)) {
      a[k] = (a[k] || 0) + m * n;
      if (a[k] > 1e6) fail();
    }
  }
  for (const [i, part] of formula.split(/[·.]/).entries()) {
    let j = 0;
    function number() {
      const digits = part.slice(j).match(/^\d+/)?.[0];
      if (!digits) return 1;
      if (digits.startsWith("0") || digits.length > 6) fail();
      j += digits.length;
      return Number(digits);
    }
    function group(end = ""): Counts {
      const atoms: Counts = {};
      while (j < part.length && part[j] !== end) {
        let token = part[j];
        if ("([".includes(token)) {
          j++;
          const inner = group(token === "(" ? ")" : "]");
          merge(atoms, inner, number());
        } else {
          const symbol = part.slice(j).match(/^[A-Z][a-z]?/)?.[0] || "";
          if (!masses.has(symbol)) fail();
          j += symbol.length;
          merge(atoms, { [symbol]: 1 }, number());
        }
      }
      if (!Object.keys(atoms).length || (end && part[j++] !== end)) fail();
      return atoms;
    }
    const copies = i ? number() : 1;
    merge(counts, group(), copies);
  }
  const mass = Object.entries(counts).reduce(
    (sum, [k, v]) => sum + masses.get(k)! * v,
    0,
  );
  return { counts, charge, mass };
}
export type Composition = ReturnType<typeof parseFormula>;
export const FormulaParser = { parse: parseFormula };
// Solve the homogeneous conservation equations for a single independent reaction.
export function balance(left: Composition[], right: Composition[]) {
  const all = [...left, ...right],
    n = all.length;
  const rows = [
    ...new Set(all.flatMap((c) => Object.keys(c.counts))),
    "charge",
  ].map((k) =>
    all.map(
      (c, i) =>
        (i < left.length ? 1 : -1) *
        (k === "charge" ? c.charge : c.counts[k] || 0),
    ),
  );
  const pivots: number[] = [];
  for (let j = 0; j < n; j++) {
    const i = pivots.length,
      k = rows.findIndex((row, r) => r >= i && Math.abs(row[j]) > 1e-9);
    if (k < 0) continue;
    [rows[i], rows[k]] = [rows[k], rows[i]];
    const divisor = rows[i][j];
    rows[i] = rows[i].map((v) => v / divisor);
    rows.forEach((row, r) => {
      if (r !== i) {
        let m = row[j];
        rows[r] = row.map((v, c) => v - m * rows[i][c]);
      }
    });
    pivots.push(j);
  }
  if (pivots.length === n - 1) {
    const free = all.findIndex((_, i) => !pivots.includes(i));
    const ratios = all.map((_, i) =>
      i === free ? 1 : -rows[pivots.indexOf(i)][free],
    );
    for (let d = 1; d <= 100; d++) {
      const result = ratios.map((x) => x * d);
      if (result.every((x) => x > 0 && Math.abs(x - Math.round(x)) < 1e-8))
        return result.map(Math.round);
    }
  }
  throw Error("No unique positive balance");
}
export const EquationBalancer = { balance };

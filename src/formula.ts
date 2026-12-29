import elements from "periodic-table/data.json" with { type: "json" };

export { elements };

const atomicMasses = new Map(
  elements.map((element) => [
    element.symbol,
    parseFloat(String(element.atomicMass)),
  ]),
);

type ElementCounts = Record<string, number>;

export function parseFormula(input: string) {
  let formula = input.trim().replace(/\s+/g, "").replace(/−/g, "-");
  if (!formula || formula.length > 150) {
    throw Error("Enter a formula up to 150 characters.");
  }

  // PubChem puts the sign first in multivalent ion charges.
  formula = formula.replace(/([+-])(\d+)$/, "^$2$1");
  let charge = 0;
  formula = formula.replace(
    /(\^\d*|[⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻+-])$/,
    (_, magnitudeText: string, signChar: string) => {
      const magnitude = Number(
        magnitudeText.replace("^", "").normalize("NFKC") || 1,
      );
      if (magnitude < 1 || magnitude > 100) throw Error("Invalid charge");
      charge = magnitude * ("⁺+".includes(signChar) ? 1 : -1);
      return "";
    },
  );

  formula = formula.replace(/[₀-₉]/g, (digit) => digit.normalize("NFKC"));

  const counts: ElementCounts = {};
  const fail = (): never => {
    throw Error("Check symbols and groups. Use CuSO4·5H2O or SO4^2−.");
  };

  function mergeCounts(
    target: ElementCounts,
    addition: ElementCounts,
    multiplier: number,
  ) {
    for (const [symbol, amount] of Object.entries(addition)) {
      target[symbol] = (target[symbol] || 0) + amount * multiplier;
      if (target[symbol] > 1e6) fail();
    }
  }

  for (const [partIndex, part] of formula.split(/[·.]/).entries()) {
    let cursor = 0;

    function parseNumber(): number {
      const digits = part.slice(cursor).match(/^\d+/)?.[0];
      if (!digits) return 1;
      if (digits.startsWith("0") || digits.length > 6) fail();
      cursor += digits.length;
      return Number(digits);
    }

    function parseGroup(closingDelimiter = ""): ElementCounts {
      const groupCounts: ElementCounts = {};
      while (cursor < part.length && part[cursor] !== closingDelimiter) {
        const token = part[cursor];
        if ("([".includes(token)) {
          cursor++;
          const nested = parseGroup(token === "(" ? ")" : "]");
          mergeCounts(groupCounts, nested, parseNumber());
        } else {
          const symbol = part.slice(cursor).match(/^[A-Z][a-z]?/)?.[0] || "";
          if (!atomicMasses.has(symbol)) fail();
          cursor += symbol.length;
          mergeCounts(groupCounts, { [symbol]: 1 }, parseNumber());
        }
      }
      if (
        !Object.keys(groupCounts).length ||
        (closingDelimiter && part[cursor++] !== closingDelimiter)
      ) {
        fail();
      }
      return groupCounts;
    }

    const hydrateMultiplier = partIndex ? parseNumber() : 1;
    mergeCounts(counts, parseGroup(), hydrateMultiplier);
  }

  const mass = Object.entries(counts).reduce(
    (sum, [symbol, count]) => sum + atomicMasses.get(symbol)! * count,
    0,
  );
  return { counts, charge, mass };
}

export type Composition = ReturnType<typeof parseFormula>;
export const FormulaParser = { parse: parseFormula };

// Solve the homogeneous conservation equations for a single independent reaction.
export function balance(left: Composition[], right: Composition[]) {
  const allSpecies = [...left, ...right];
  const speciesCount = allSpecies.length;
  const rows = [
    ...new Set(allSpecies.flatMap((comp) => Object.keys(comp.counts))),
    "charge",
  ].map((key) =>
    allSpecies.map(
      (comp, index) =>
        (index < left.length ? 1 : -1) *
        (key === "charge" ? comp.charge : comp.counts[key] || 0),
    ),
  );

  const pivotCols: number[] = [];
  for (let col = 0; col < speciesCount; col++) {
    const pivotRow = pivotCols.length;
    const matchRow = rows.findIndex(
      (row, rowIndex) => rowIndex >= pivotRow && Math.abs(row[col]) > 1e-9,
    );
    if (matchRow < 0) continue;

    [rows[pivotRow], rows[matchRow]] = [rows[matchRow], rows[pivotRow]];
    const divisor = rows[pivotRow][col];
    rows[pivotRow] = rows[pivotRow].map((value) => value / divisor);

    rows.forEach((row, rowIndex) => {
      if (rowIndex !== pivotRow) {
        const factor = row[col];
        rows[rowIndex] = row.map(
          (value, c) => value - factor * rows[pivotRow][c],
        );
      }
    });
    pivotCols.push(col);
  }

  if (pivotCols.length === speciesCount - 1) {
    const freeCol = allSpecies.findIndex((_, col) => !pivotCols.includes(col));
    const ratios = allSpecies.map((_, col) =>
      col === freeCol ? 1 : -rows[pivotCols.indexOf(col)][freeCol],
    );
    for (let denominator = 1; denominator <= 100; denominator++) {
      const scaled = ratios.map((ratio) => ratio * denominator);
      if (
        scaled.every(
          (value) => value > 0 && Math.abs(value - Math.round(value)) < 1e-8,
        )
      ) {
        return scaled.map(Math.round);
      }
    }
  }

  throw Error("No unique positive balance");
}

export const EquationBalancer = { balance };

import { react, type Vessel } from "./chemistry.ts";
import type { EvaluateOptions } from "./engine.ts";
import { registerCustomWeakAcid } from "./equilibrium.ts";
import { parseFormula } from "./formula.ts";
import { inferImportedModel, conjugateEntry } from "./importedChemistry.ts";
import { registerCustomEntry, records, type Entry } from "./graph.ts";

const concentrationUnits = [
  "M",
  "mg/mL",
  "wt%",
  "solid",
  "pure_liquid",
] as const;
export type ConcentrationUnit = (typeof concentrationUnits)[number];

export type CustomReagent = {
  id: string;
  name: string;
  formula: string;
  smiles?: string;
  molarMass: number;
  charge: number;
  unit: ConcentrationUnit;
  concentration: number;
  density: number;
  pka?: number[];
  ksp?: number;
  color: string;
  lotNumber?: string;
  notes?: string;
  properties?: Record<string, string>;
};

export type CustomReagentInput = {
  name: string;
  formula: string;
  smiles?: string;
  unit: ConcentrationUnit;
  concentration?: number;
  density?: number;
  pka?: number[];
  ksp?: number;
  color?: string;
  lotNumber?: string;
  notes?: string;
  properties?: Record<string, string>;
};

export type PrepRecipe = {
  targetVolumeMl: number;
  molarity: number;
  mmolNeeded: number;
  massGrams: number;
  massMg: number;
  neatLiquidMl: number;
  summary: string;
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function createCustomReagent(input: CustomReagentInput): CustomReagent {
  if (!concentrationUnits.includes(input.unit))
    throw Error("Invalid concentration unit.");
  if (input.pka !== undefined && !Array.isArray(input.pka))
    throw Error("Expected a list of pKa values.");
  if (
    input.properties !== undefined &&
    (!input.properties ||
      typeof input.properties !== "object" ||
      Array.isArray(input.properties) ||
      Object.values(input.properties).some(
        (value) => typeof value !== "string",
      ))
  )
    throw Error("Invalid reagent properties.");
  const name = input.name.trim();
  const formula = input.formula.trim();
  if (!name) throw Error("Enter a reagent name.");
  const parsed = parseFormula(formula);
  if (!(parsed.mass > 0)) throw Error("Formula must have positive molar mass.");

  const density = input.density ?? 1.0;
  if (!Number.isFinite(density) || density <= 0) {
    throw Error("Density must be a positive number (g/mL).");
  }

  let concentration = input.concentration ?? 0.1;
  if (input.unit === "solid" || input.unit === "pure_liquid") {
    concentration = input.unit === "pure_liquid" ? density : 0;
  } else if (!Number.isFinite(concentration) || concentration <= 0) {
    throw Error("Concentration must be a positive number.");
  }

  if (input.unit === "wt%" && concentration > 100) {
    throw Error("Weight percent (wt%) must be between 0 and 100.");
  }

  let pka: number[] | undefined;
  if (input.pka?.length) {
    pka = input.pka.map((val) => {
      if (!Number.isFinite(val) || val < -2 || val > 16) {
        throw Error("Each pKa must be between -2 and 16.");
      }
      return val;
    });
  }

  let ksp: number | undefined;
  if (input.ksp !== undefined) {
    if (!Number.isFinite(input.ksp) || input.ksp <= 0)
      throw Error("Ksp must be greater than 0.");
    ksp = input.ksp;
  }

  const slug = slugify(`${name}-${formula}`) || "reagent";
  return {
    id: `custom:${slug}`,
    name,
    formula,
    smiles: input.smiles?.trim() || undefined,
    molarMass: parsed.mass,
    charge: parsed.charge,
    unit: input.unit,
    concentration,
    density,
    pka,
    ksp,
    color: input.color?.trim() || "#7048ec",
    lotNumber: input.lotNumber?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    properties: input.properties,
  };
}

export function computeCustomMolarity(reagent: CustomReagent): number {
  if (reagent.molarMass <= 0) return 0;
  switch (reagent.unit) {
    case "M":
      return reagent.concentration;
    case "mg/mL":
      return reagent.concentration / reagent.molarMass;
    case "wt%":
      return (
        ((reagent.concentration / 100) * reagent.density * 1000) /
        reagent.molarMass
      );
    case "pure_liquid":
      return (reagent.density * 1000) / reagent.molarMass;
    case "solid":
      return 0;
  }
}

export function computePrepRecipe(
  reagent: CustomReagent,
  targetVolumeMl: number,
): PrepRecipe {
  if (!Number.isFinite(targetVolumeMl) || targetVolumeMl <= 0) {
    throw Error("Target volume must be positive.");
  }
  const molarity = computeCustomMolarity(reagent);
  const mmolNeeded = reagent.unit === "solid" ? 0 : molarity * targetVolumeMl;
  const massGrams = (mmolNeeded * reagent.molarMass) / 1000;
  const massMg = massGrams * 1000;
  const neatLiquidMl = reagent.density > 0 ? massGrams / reagent.density : 0;

  let summary = "";
  if (reagent.unit === "solid") {
    summary = `Weigh solid ${reagent.name} (${reagent.molarMass.toFixed(3)} g/mol) directly in mmol or grams.`;
  } else if (reagent.unit === "pure_liquid") {
    summary = `Measure ${targetVolumeMl.toFixed(1)} mL neat ${reagent.name} (≈ ${massGrams.toFixed(2)} g at ${reagent.density.toFixed(3)} g/mL, ${molarity.toFixed(2)} M).`;
  } else {
    summary = `Dissolve ${massGrams >= 1 ? massGrams.toFixed(4) + " g" : massMg.toFixed(2) + " mg"} ${reagent.name} (${mmolNeeded.toFixed(3)} mmol) and dilute to ${targetVolumeMl.toFixed(1)} mL (${molarity.toFixed(4)} M).`;
  }

  return {
    targetVolumeMl,
    molarity,
    mmolNeeded,
    massGrams,
    massMg,
    neatLiquidMl,
    summary,
  };
}

export function registerCustomReagent(reagent: CustomReagent) {
  const parsed = parseFormula(reagent.formula);
  const molarity = computeCustomMolarity(reagent);
  const properties: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(reagent.properties ?? {}).filter(
        ([key, value]) =>
          /^(PubChem|RDKit|InChIKey|IUPAC name)/.test(key) &&
          typeof value === "string",
      ),
    ),
    Source: reagent.properties?.["PubChem CID"]
      ? "PubChem · user-defined stock"
      : reagent.properties?.["RDKit exact mass"]
        ? "RDKit · user-defined stock"
        : "User supplied · unverified",
    Class: "Custom reagent",
    "Lab form":
      reagent.unit === "solid"
        ? "Solid"
        : reagent.unit === "pure_liquid"
          ? "Pure liquid"
          : `${molarity.toFixed(4)} mol/L aqueous`,
    "Density (g/mL)": String(reagent.density),
  };
  if (reagent.smiles) properties.SMILES = reagent.smiles;
  if (reagent.pka?.length) properties.pKa = reagent.pka.join(", ");
  if (reagent.ksp !== undefined) properties.Ksp = reagent.ksp.toExponential(2);
  if (reagent.lotNumber) properties["Lot #"] = reagent.lotNumber;

  const importedModel = inferImportedModel(reagent);
  if (importedModel) properties["Alchemist prediction"] = importedModel.reason;
  if (importedModel?.kind === "acid")
    properties.pKa = String(importedModel.pKa);
  const entry: Entry = {
    importedModel,
    id: reagent.id,
    formula: reagent.formula,
    name: reagent.name,
    kind: "Custom reagent",
    counts: parsed.counts,
    charge: parsed.charge,
    mass: parsed.mass,
    properties,
    links: [],
  };
  registerCustomEntry(entry);

  if (importedModel?.kind === "acid") {
    const base = conjugateEntry(entry);
    records.set(base.id, base);
    entry.links.push({ id: base.id, label: "Conjugate base" });
    registerCustomWeakAcid(entry.id, [10 ** -importedModel.pKa]);
  } else if (importedModel?.kind === "known") {
    registerCustomWeakAcid(entry.id, []);
    entry.links.push({ id: importedModel.species, label: "Aqueous model" });
  } else if (importedModel?.kind === "electrolyte") {
    registerCustomWeakAcid(entry.id, []);
    for (const id of importedModel.products)
      entry.links.push({ id, label: "Dissociates into" });
  } else if (
    (!importedModel || importedModel.manualAcid) &&
    reagent.pka?.length &&
    reagent.unit !== "solid"
  ) {
    registerCustomWeakAcid(
      reagent.id,
      reagent.pka.map((p) => 10 ** -p),
    );
  } else registerCustomWeakAcid(reagent.id, []);
}

export function dispenseCustomReagent(
  target: Vessel,
  reagent: CustomReagent,
  amount: number,
  options?: EvaluateOptions,
) {
  if (target.frozen) throw Error("Melt the ice before adding a reagent.");
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Error("Choose a positive quantity.");
  }
  registerCustomReagent(reagent);

  if (reagent.unit === "solid") {
    target.q[reagent.id] = (target.q[reagent.id] || 0) + amount;
  } else {
    if (target.ml + amount > target.cap + 1e-7) {
      throw Error("Not enough space in " + target.label);
    }
    const molarity = computeCustomMolarity(reagent);
    target.temp =
      (target.temp * target.ml + amount * 22) / (target.ml + amount);
    target.ml += amount;
    target.q[reagent.id] = (target.q[reagent.id] || 0) + amount * molarity;
  }

  react(target, options);
}

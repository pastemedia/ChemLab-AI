import dataset from "./pubchem.json" with { type: "json" };
import { prepareImport } from "./compoundData.ts";
import { matchesEntry } from "./structure-utils.ts";
import { elements, parseFormula, type Composition } from "./formula.ts";

export const library = [
  ["HCl", "Hydrochloric acid", "Acids", "H Cl", "#ef6579"],
  ["NaOH", "Sodium hydroxide", "Bases", "Na OH", "#9073f9"],
  ["CuSO₄", "Copper sulfate", "Salts", "Cu SO4", "#229af8"],
  ["H₂SO₄", "Sulfuric acid", "Acids", "H H SO4", "#ffae39"],
  ["NaCl", "Sodium chloride", "Salts", "Na Cl", "#48ccaf"],
  ["H₂O", "Distilled water", "Other", "", "#7bc9fc"],
  ["KMnO₄", "Potassium permanganate", "Salts", "K MnO4", "#973fd8"],
  ["FeCl₃", "Iron(III) chloride", "Salts", "Fe3 Cl Cl Cl", "#eb8a24"],
  ["AgNO₃", "Silver nitrate", "Salts", "Ag NO3", "#9ca9bc"],
  ["HNO₃", "Nitric acid", "Acids", "H NO3", "#ef6579"],
  ["KOH", "Potassium hydroxide", "Bases", "K OH", "#987afa"],
  ["CaCl₂", "Calcium chloride", "Salts", "Ca Cl Cl", "#23b899"],
  ["BaCl₂", "Barium chloride", "Salts", "Ba Cl Cl", "#40bcad"],
  ["Na₂CO₃", "Sodium carbonate", "Salts", "Na Na CO3", "#34bcac"],
  ["K₂CO₃", "Potassium carbonate", "Salts", "K K CO3", "#34bcac"],
  ["NaHCO₃", "Sodium bicarbonate", "Salts", "Na HCO3", "#34bcac"],
  ["Na₂SO₄", "Sodium sulfate", "Salts", "Na Na SO4", "#34bcac"],
  ["KCl", "Potassium chloride", "Salts", "K Cl", "#34bcac"],
  ["KNO₃", "Potassium nitrate", "Salts", "K NO3", "#34bcac"],
  ["NaNO₃", "Sodium nitrate", "Salts", "Na NO3", "#34bcac"],
  ["KI", "Potassium iodide", "Salts", "K I", "#34bcac"],
  ["MgCl₂", "Magnesium chloride", "Salts", "Mg Cl Cl", "#34bcac"],
  ["ZnSO₄", "Zinc sulfate", "Salts", "Zn SO4", "#34bcac"],
  ["FeSO₄", "Iron(II) sulfate", "Salts", "Fe SO4", "#73b98b"],
  ["CuCl₂", "Copper chloride", "Salts", "Cu Cl Cl", "#219fe9"],
  ["Zn", "Zinc", "Metals", "Zn_s", "#8c98ac"],
  ["Fe", "Iron", "Metals", "Fe_s", "#86848a"],
  ["Cu", "Copper", "Metals", "Cu_s", "#cd7344"],
  ["NaCl (s)", "Salt crystals", "Solids", "salt_s", "#adb6c5"],
  ["PhPh", "Phenolphthalein", "Indicators", "PhPh", "#ff509f"],
  ["BTB", "Bromothymol blue", "Indicators", "BTB", "#418ae1"],
  ["MO", "Methyl orange", "Indicators", "MO", "#ffa029"],
];

export const species: Record<string, string> = {
  H: "H⁺",
  OH: "OH⁻",
  Na: "Na⁺",
  Cl: "Cl⁻",
  K: "K⁺",
  SO4: "SO₄²⁻",
  HSO4: "HSO₄⁻",
  HO2: "HO₂⁻",
  Cu: "Cu²⁺",
  NO3: "NO₃⁻",
  Ag: "Ag⁺",
  Zn: "Zn²⁺",
  Fe: "Fe²⁺",
  Fe3: "Fe³⁺",
  Mg: "Mg²⁺",
  Ba: "Ba²⁺",
  Ca: "Ca²⁺",
  CO3: "CO₃²⁻",
  HCO3: "HCO₃⁻",
  I: "I⁻",
  MnO4: "MnO₄⁻",
  salt_s: "NaCl (s)",
  Zn_s: "Zn (s)",
  Cu_s: "Cu (s)",
  Fe_s: "Fe (s)",
  Ag_s: "Ag (s)",
};

export const sub = (text: string) =>
  text
    .split("·")
    .map((part, index) => {
      const prefix = index ? part.match(/^\d+/)?.[0] || "" : "";
      const body = prefix ? part.slice(prefix.length) : part;
      return prefix + body.replace(/\d/g, (digit) => "₀₁₂₃₄₅₆₇₈₉"[+digit]);
    })
    .join("·");

export const colours: Record<string, [string, string]> = {
  Cu: ["Blue", "#009ffc"],
  "Cu(NH3)4": ["Deep royal blue", "#1d4ed8"],
  Fe3: ["Yellow-orange", "#ffa721"],
  Fe: ["Pale green", "#50bc80"],
  MnO4: ["Purple", "#9521db"],
};

export const potentials: Record<string, number> = {
  Zn: -0.763,
  Fe: -0.44,
  Cu: 0.34,
  Ag: 0.8,
};

export const acids = { bisulfate: 0.012, acetate: 1.8e-5, carbonate: 4.7e-11 };

export const windows: Record<string, number[]> = {
  PhPh: [8.2, 10],
  BTB: [6, 7.6],
  MO: [3.1, 4.4],
};

const indicators: Record<string, string> = {
  PhPh: "C20H14O4",
  BTB: "C27H28Br2O5S",
  MO: "C14H14N3NaO3S",
};

Object.assign(species, {
  Li: "Li⁺",
  Sr: "Sr²⁺",
  Br: "Br⁻",
  Ac: "CH₃COO⁻",
  HAc: "CH₃COOH",
  H2O: "H₂O",
  CO2: "CO₂",
  H2: "H₂",
  NH4: "NH₄⁺",
  "Cu(NH3)4": "[Cu(NH₃)₄]²⁺",
  "Zn(OH)4": "[Zn(OH)₄]²⁻",
  Benzoate: "C₇H₅O₂⁻",
  Salicylate: "C₇H₅O₃⁻",
  ...Object.fromEntries(
    Object.entries(indicators).map(([id, formula]) => [id, sub(formula)]),
  ),
});

export const nameOf = (id: string) =>
  species[id] ||
  (id.endsWith("_s")
    ? id.replace("_s", " (s)")
    : records.get(id)?.formula || id);

export const ions: Record<string, string> = {
  H: "Hydrogen",
  Na: "Sodium",
  K: "Potassium",
  Li: "Lithium",
  Mg: "Magnesium",
  Ca: "Calcium",
  Ba: "Barium",
  Sr: "Strontium",
  Fe: "Iron(II)",
  Fe3: "Iron(III)",
  Cu: "Copper(II)",
  Zn: "Zinc",
  Ag: "Silver",
  OH: "Hydroxide",
  Cl: "Chloride",
  Br: "Bromide",
  I: "Iodide",
  NO3: "Nitrate",
  SO4: "Sulfate",
  HSO4: "Hydrogen sulfate",
  HO2: "Hydroperoxide",
  CO3: "Carbonate",
  HCO3: "Bicarbonate",
  MnO4: "Permanganate",
  Ac: "Acetate",
};

const parseIon = (id: string) => parseFormula(species[id]);

function buildSalt(cation: string, anion: string) {
  let cationCount = -parseIon(anion).charge;
  let anionCount = parseIon(cation).charge;
  if (cationCount === anionCount) {
    cationCount = 1;
    anionCount = 1;
  }
  const formatTerm = (ionId: string, count: number) => {
    const base = species[ionId].replace(/[⁺⁻²³]/g, "");
    if (count === 1) return base;
    const isPolyatomic = Object.keys(parseIon(ionId).counts).length > 1;
    return (isPolyatomic ? "(" + base + ")" : base) + sub(String(count));
  };
  return {
    formula: formatTerm(cation, cationCount) + formatTerm(anion, anionCount),
    parts: [
      ...Array(cationCount).fill(cation),
      ...Array(anionCount).fill(anion),
    ].join(" "),
    name: ions[cation] + " " + ions[anion].toLowerCase(),
  };
}

for (const [cation, anionList] of Object.entries({
  Na: "Br I Ac",
  K: "Br HCO3 Ac",
  Li: "Cl Br I NO3 SO4 Ac",
  Mg: "Br I NO3 SO4 Ac",
  Ca: "Br I NO3 Ac",
  Sr: "Cl Br I NO3 Ac",
  Ba: "Br I NO3 Ac",
  Zn: "Cl Br I NO3 Ac",
  Fe: "Cl Br",
  Fe3: "NO3 SO4",
  Cu: "NO3 Ac",
})) {
  for (const anion of anionList.split(" ")) {
    const saltInfo = buildSalt(cation, anion);
    library.push([
      saltInfo.formula,
      saltInfo.name,
      "Salts",
      saltInfo.parts,
      "#34bcac",
    ]);
  }
}

library.push(
  ["CH₃COOH", "Acetic acid", "Acids", "HAc", "#ee6872"],
  ["LiOH", "Lithium hydroxide", "Bases", "Li OH", "#977bfb"],
);

// Selected approximate 25 °C textbook solubility products.
export const solids = (
  [
    ["Ag", "I", 8.3e-17],
    ["Ag", "Br", 5.4e-13],
    ["Ag", "Cl", 1.8e-10],
    ["Ba", "SO4", 1.1e-10],
    ["Sr", "SO4", 3.2e-7],
    ["Ca", "SO4", 2.4e-5],
    ["Ca", "CO3", 3.3e-9],
    ["Ba", "CO3", 2.6e-9],
    ["Sr", "CO3", 5.6e-10],
    ["Mg", "CO3", 6.8e-6],
    ["Ag", "CO3", 8.1e-12],
    ["Zn", "CO3", 1.5e-10],
    ["Fe", "CO3", 3.1e-11],
    ["Cu", "OH", 2.2e-20],
    ["Fe3", "OH", 2.8e-39],
    ["Fe", "OH", 4.9e-17],
    ["Zn", "OH", 3e-17],
    ["Mg", "OH", 5.6e-12],
    ["Ca", "OH", 5.5e-6],
  ] as [string, string, number][]
).map(([cation, anion, ksp]) => {
  const saltInfo = buildSalt(cation, anion);
  return { ...saltInfo, a: cation, b: anion, ksp, id: saltInfo.formula + "_s" };
});

export type Entry = Composition & {
  importedModel?: import("./importedChemistry.ts").ImportedModel;
  id: string;
  formula: string;
  name: string;
  kind: string;
  properties: Record<string, string>;
  stock?: number;
  links: { id: string; label: string }[];
};

export const records = new Map<string, Entry>();
const elementKey = (symbol: string) => "element:" + symbol;

function registerEntry(
  id: string,
  formula: string,
  name: string,
  kind: string,
  properties: Record<string, string> = {},
) {
  const composition = parseFormula(formula);
  const entry: Entry = {
    ...composition,
    id,
    formula,
    name,
    kind,
    properties,
    links: [],
  };
  records.set(id, entry);
  return entry;
}

function linkEntries(
  sourceId: string,
  targetId: string,
  forwardLabel: string,
  reverseLabel: string,
) {
  if (sourceId === targetId) return;
  records.get(sourceId)!.links.push({ id: targetId, label: forwardLabel });
  records.get(targetId)!.links.push({ id: sourceId, label: reverseLabel });
}

for (const element of elements) {
  const properties: Record<string, string> = {
    "Atomic number": String(element.atomicNumber),
    Family: element.groupBlock,
    State: element.standardState || "Unknown · simulated form assumed",
    "Atomic mass (source)": String(element.atomicMass) + " u",
    "Year discovered": String(element.yearDiscovered || "Unknown"),
    "Oxidation states": String(element.oxidationStates) || "Unavailable",
    Electrons: element.electronicConfiguration || "Unavailable",
    Bonding: element.bondingType || "Unavailable",
  };
  for (const [label, value, unit] of [
    ["Electronegativity", element.electronegativity, "Pauling"],
    ["Ionic radius", element.ionRadius, "pm"],
    ["van der Waals radius", element.vanDelWaalsRadius, "pm"],
    ["Atomic radius", element.atomicRadius, "pm"],
    ["Ionisation energy", element.ionizationEnergy, "kJ/mol"],
    ["Electron affinity", element.electronAffinity, "kJ/mol"],
    ["Melting point", element.meltingPoint, "K"],
    ["Boiling point", element.boilingPoint, "K"],
    ["Density", element.density, "g/cm³"],
  ] as const) {
    properties[label] = value !== "" ? value + " " + unit : "Unavailable";
  }
  registerEntry(
    elementKey(element.symbol),
    element.symbol,
    element.name,
    "Element",
    properties,
  );
}

for (const [id, ionName] of Object.entries(ions)) {
  const entry = registerEntry(id, species[id], ionName + " ion", "Ion", {
    Phase: "Aqueous",
  });
  if (colours[id]) entry.properties["Colour"] = colours[id][0];
  if (id in potentials) {
    entry.properties["Reduction potential"] = potentials[id] + " V vs SHE";
  }
  if (id === "HSO4") entry.properties.Ka = String(acids.bisulfate);
  if (id === "Ac") entry.properties["Kb"] = String(1e-14 / acids.acetate);
  if (id === "CO3") {
    entry.properties["Kb"] = (1e-14 / acids.carbonate).toPrecision(3);
  }
}

for (const metal of Object.keys(potentials)) {
  registerEntry(
    metal + "_s",
    metal,
    ions[metal].split("(")[0] + " metal",
    "Metal",
    {
      Phase: "Solid",
    },
  );
  linkEntries(metal + "_s", metal, "Oxidises to", "Reduces to");
}

for (const solidDef of solids) {
  registerEntry(solidDef.id, solidDef.formula, solidDef.name, "Precipitate", {
    Ksp: String(solidDef.ksp),
    Phase: "Solid",
    Solubility: "Sparingly soluble",
  });
  for (const ionId of [solidDef.a, solidDef.b]) {
    linkEntries(
      solidDef.id,
      ionId,
      "In equilibrium with",
      "Can precipitate as",
    );
  }
}

export const stockIds: string[] = [];

function registerStock(
  [formula, name, category, parts]: string[],
  index: number,
  labFormOverride?: string,
) {
  const id =
    records.has(parts) && index >= 75
      ? parts
      : category === "Metals" ||
          category === "Indicators" ||
          category === "Solids" ||
          parts === "HAc"
        ? parts
        : index === 5
          ? "H2O"
          : "stock:" + formula;
  stockIds.push(id);

  const entry =
    records.get(id) ??
    registerEntry(
      id,
      sub(indicators[parts] || formula.replace(" (s)", "")),
      name,
      category,
    );
  entry.stock = index;
  entry.properties["Lab form"] =
    labFormOverride ??
    (index === 5
      ? "Pure liquid"
      : category === "Indicators"
        ? "Indicator solution"
        : category === "Solids" ||
            category === "Metals" ||
            category === "Oxides"
          ? "Solid"
          : category === "Gases"
            ? "Gas"
            : "0.10 mol/L aqueous");

  if (windows[parts]) {
    entry.properties["pH transition"] = windows[parts].join(" – ");
  }
  if (category === "Acids" || category === "Bases") {
    entry.properties["Safety"] = "Acid or base · eye and skin hazard";
  }
  if (/Barium|Silver|Copper|permanganate|Zinc/i.test(name)) {
    entry.properties["Safety"] = "Potential toxicity or environmental hazard";
  }
  const pigment = parts.split(" ").find((speciesId) => colours[speciesId]);
  if (pigment) entry.properties["Solution colour"] = colours[pigment][0];
  if (
    index < 75 &&
    (category === "Salts" || category === "Bases" || id === "salt_s")
  ) {
    entry.properties.Bonding = "Ionic lattice in solid form";
  }
  if (category === "Acids") {
    entry.properties.Strength =
      id === "HAc" || id.startsWith("ref:")
        ? "Weak"
        : "Strong first dissociation";
  }
  if (category === "Bases") {
    entry.properties.Strength = id === "ref:NH3" ? "Weak" : "Strong";
  }
  if (category === "Salts" && index < 75) {
    entry.properties["Solubility"] = "Soluble at stock concentration";
  }
  if (!records.has(parts)) {
    for (const partId of new Set(parts.split(" ").filter(Boolean))) {
      linkEntries(id, partId, "Dissociates into", "Supplied by");
    }
  }
}

// Keep indices 0..74 identical for existing saved labs and tests.
library.forEach((row, index) => registerStock(row, index));

linkEntries("salt_s", "Na", "Dissolves to", "In crystal");
linkEntries("salt_s", "Cl", "Dissolves to", "In crystal");
linkEntries("HAc", "Ac", "Conjugate base", "Conjugate acid");
records.get("HAc")!.properties.Ka = String(acids.acetate);
records.get("HAc")!.properties.pKa = (-Math.log10(acids.acetate)).toFixed(2);

const formatThermo = (enthalpy: number, gibbs: number, entropy: number) => ({
  "ΔH°f": enthalpy + " kJ/mol",
  "ΔG°f": gibbs + " kJ/mol",
  "S°": entropy + " J/(mol·K)",
});

export const water = {
  freeze: 0,
  boil: 100,
  capacity: 4.18,
  neutralisation: 57,
};

Object.assign(
  records.get("H2O")!.properties,
  formatThermo(-285.83, -237.13, 69.91),
  {
    "Melting point": "0 °C at 1 atm",
    "Boiling point": "100 °C at 1 atm",
  },
);

registerEntry(
  "CO2",
  "CO₂",
  "Carbon dioxide",
  "Gas",
  formatThermo(-393.51, -394.36, 213.8),
);
linkEntries("CO2", "HCO3", "Forms from", "Can release");

registerEntry("H2", "H₂", "Hydrogen", "Gas", formatThermo(0, 0, 130.7));
registerEntry(
  "NH4",
  "NH₄⁺",
  "Ammonium ion",
  "Ion",
  formatThermo(-132.5, -79.3, 113.4),
);
registerEntry("Cu(NH3)4", "[Cu(NH₃)₄]²⁺", "Tetraamminecopper(II) ion", "Ion", {
  Phase: "Aqueous",
  Colour: "Deep royal blue",
});
registerEntry("Zn(OH)4", "[Zn(OH)₄]²⁻", "Tetrahydroxozincate(II) ion", "Ion", {
  Phase: "Aqueous",
  Behaviour: "Amphoteric complex",
});
registerEntry("Benzoate", "C₇H₅O₂⁻", "Benzoate ion", "Ion", {
  Phase: "Aqueous",
});
registerEntry("Salicylate", "C₇H₅O₃⁻", "Salicylate ion", "Ion", {
  Phase: "Aqueous",
});
linkEntries("Cu", "Cu(NH3)4", "Complexes with NH₃ to", "Dissociates to");
linkEntries(
  "Zn(OH)₂_s",
  "Zn(OH)4",
  "Dissolves in excess OH⁻ as",
  "Precipitates as",
);

// Approximate standard enthalpies of dissolution ΔH°sol (kJ/mol) for van 't Hoff Ksp(T).
export const SOLID_DH_SOL: Record<string, number> = {
  AgCl_s: 65.5,
  AgBr_s: 84.4,
  AgI_s: 112.2,
  "BaSO₄_s": 26.5,
  "SrSO₄_s": -2.1,
  "CaSO₄_s": -18.0,
  "CaCO₃_s": -12.3,
  "BaCO₃_s": 4.2,
  "SrCO₃_s": -3.5,
  "MgCO₃_s": -25.3,
  "Ag₂CO₃_s": 39.9,
  "ZnCO₃_s": -16.8,
  "FeCO₃_s": -24.0,
  "Cu(OH)₂_s": 54.0,
  "Fe(OH)₃_s": 105.0,
  "Fe(OH)₂_s": 25.0,
  "Zn(OH)₂_s": 29.0,
  "Mg(OH)₂_s": -3.0,
  "Ca(OH)₂_s": -16.7,
};

export type PureLiquidProp = {
  density: number;
  bp: number;
  miscible: boolean;
  volatile: boolean;
  logP: number;
};

export const PURE_LIQUID_PROPS: Record<string, PureLiquidProp> = {
  "ref:C2H5OH": {
    density: 0.789,
    bp: 78.4,
    miscible: true,
    volatile: true,
    logP: -0.31,
  },
  "ref:CH3OH": {
    density: 0.792,
    bp: 64.7,
    miscible: true,
    volatile: true,
    logP: -0.77,
  },
  "ref:C3H6O": {
    density: 0.784,
    bp: 56.1,
    miscible: true,
    volatile: true,
    logP: -0.24,
  },
  "ref:C6H6": {
    density: 0.876,
    bp: 80.1,
    miscible: false,
    volatile: true,
    logP: 2.13,
  },
  "ref:C3H8O3": {
    density: 1.261,
    bp: 290,
    miscible: true,
    volatile: false,
    logP: -1.76,
  },
  "ref:C8H11N": {
    density: 0.965,
    bp: 195,
    miscible: false,
    volatile: true,
    logP: 1.41,
  },
  "ref:H2O2": {
    density: 1.11,
    bp: 108,
    miscible: true,
    volatile: false,
    logP: -1.57,
  },
  "ref:CH3COOC2H5": {
    density: 0.902,
    bp: 77.1,
    miscible: false,
    volatile: true,
    logP: 0.73,
  },
  "ref:C4H6O3": {
    density: 1.082,
    bp: 139.8,
    miscible: false,
    volatile: true,
    logP: -0.58,
  },
  "ref:C3H8O": {
    density: 0.786,
    bp: 82.6,
    miscible: true,
    volatile: true,
    logP: 0.05,
  },
  "ref:C2H4O": {
    density: 0.784,
    bp: 20.2,
    miscible: true,
    volatile: true,
    logP: -0.34,
  },
  "element:Br": {
    density: 3.12,
    bp: 58.8,
    miscible: false,
    volatile: true,
    logP: 1.03,
  },
  "element:Hg": {
    density: 13.53,
    bp: 356.7,
    miscible: false,
    volatile: false,
    logP: 0.62,
  },
};

const referenceRows = `NH3 Ammonia
CH4 Methane
C2H6 Ethane
C3H8 Propane
C2H4 Ethene
C2H2 Ethyne
CH3OH Methanol
C2H5OH Ethanol
C6H12O6 Glucose
C12H22O11 Sucrose
CO Carbon monoxide
SiO2 Silicon dioxide
MgO Magnesium oxide
CaO Calcium oxide
Al2O3 Aluminium oxide
Fe2O3 Iron(III) oxide
CuO Copper(II) oxide
ZnO Zinc oxide
Na2O Sodium oxide
H2O2 Hydrogen peroxide
H3PO4 Phosphoric acid
H2CO3 Carbonic acid
NH4Cl Ammonium chloride
(NH4)2SO4 Ammonium sulfate
Na3PO4 Sodium phosphate
Ca3(PO4)2 Calcium phosphate
CuSO4·5H2O Copper sulfate pentahydrate
MgSO4·7H2O Epsom salt
CaSO4·2H2O Gypsum
CH4N2O Urea
C6H8O7 Citric acid
C3H8O3 Glycerol
C3H6O Acetone
AlCl3 Aluminium chloride
Al2(SO4)3 Aluminium sulfate
C3H6O3 Lactic acid
C2H2O4 Oxalic acid
NaF Sodium fluoride
CaF2 Calcium fluoride
Na2SO3 Sodium sulfite
SO2 Sulfur dioxide
NO2 Nitrogen dioxide
C8H10N4O2 Caffeine
C9H8O4 Aspirin
C8H11N Phenethylamine
O2 Oxygen
C6H6 Benzene
CH3COOC2H5 Ethyl acetate
C7H6O3 Salicylic acid
C4H6O3 Acetic anhydride
C7H6O2 Benzoic acid
C3H8O Isopropanol
C2H4O Acetaldehyde`.split("\n");

const GAS_FORMULAS = new Set([
  "NH3",
  "CH4",
  "C2H6",
  "C3H8",
  "C2H4",
  "C2H2",
  "CO",
  "SO2",
  "NO2",
  "O2",
]);

const LIQUID_FORMULAS = new Set([
  "CH3OH",
  "C2H5OH",
  "H2O2",
  "C3H8O3",
  "C3H6O",
  "C8H11N",
  "C6H6",
  "CH3COOC2H5",
  "C4H6O3",
  "C3H8O",
  "C2H4O",
]);

const ORGANIC_FORMULAS = new Set([
  "CH3OH",
  "C2H5OH",
  "C6H12O6",
  "C12H22O11",
  "CH4N2O",
  "C3H8O3",
  "C3H6O",
  "C8H10N4O2",
  "C9H8O4",
  "C8H11N",
  "C6H6",
  "CH3COOC2H5",
  "C7H6O3",
  "C4H6O3",
  "C7H6O2",
  "C3H8O",
  "C2H4O",
]);

const SOLID_REF_SALTS = new Set(["Ca3(PO4)2", "CaF2"]);

const LIQUID_ORGANIC_FORMULAS = new Set([
  "CH3OH",
  "C2H5OH",
  "C3H8O3",
  "C3H6O",
  "C8H11N",
  "C6H6",
  "CH3COOC2H5",
  "C4H6O3",
  "C3H8O",
  "C2H4O",
]);

const ELEMENT_GROUP_COLORS: Record<string, string> = {
  "alkali metal": "#ef6579",
  "alkaline earth metal": "#ff9f43",
  "transition metal": "#6c8eef",
  metal: "#7f8fa6",
  metalloid: "#20bf9f",
  nonmetal: "#48ccaf",
  halogen: "#f7b731",
  "noble gas": "#9b6bff",
  lanthanoid: "#c471ed",
  actinoid: "#e86fa4",
};

const refLibraryMeta: { row: string[]; labForm: string }[] = [];

for (const row of referenceRows) {
  const [rawFormula, ...nameParts] = row.split(" ");
  const displayName = nameParts.join(" ");
  const isGas = GAS_FORMULAS.has(rawFormula);
  const isLiquid = LIQUID_FORMULAS.has(rawFormula);
  const phase =
    rawFormula === "H2CO3"
      ? "Aqueous equilibrium"
      : rawFormula === "C3H6O3"
        ? "Depends on stereochemistry"
        : isGas
          ? "Gas"
          : isLiquid
            ? "Liquid"
            : "Solid";

  const compoundClass = rawFormula.includes("·")
    ? "Hydrated salt"
    : rawFormula === "SiO2"
      ? "Network covalent"
      : rawFormula === "NH3"
        ? "Weak base"
        : ["C6H8O7", "C3H6O3", "C2H2O4", "H3PO4", "H2CO3"].includes(rawFormula)
          ? "Weak acid"
          : /^(NH4|\(NH4|Na3P|Ca3|AlCl|Al2\(|NaF|CaF|Na2S)/.test(rawFormula)
            ? "Salt"
            : /^(MgO|CaO|Al2O|Fe2O|CuO|ZnO|Na2O)/.test(rawFormula)
              ? "Metal oxide"
              : ORGANIC_FORMULAS.has(rawFormula)
                ? rawFormula === "C9H8O4"
                  ? "Organic weak acid"
                  : "Organic"
                : "Molecular";

  const entry = registerEntry(
    "ref:" + rawFormula,
    sub(rawFormula),
    displayName,
    "Reference",
    {
      "Form at 25 °C": phase,
      Class: compoundClass,
    },
  );
  if (rawFormula.includes("·")) {
    linkEntries(entry.id, "H2O", "Water of hydration", "Bound in");
  }
  if (rawFormula === "CuSO4·5H2O") {
    linkEntries(entry.id, "stock:CuSO₄", "Related solution", "Hydrate");
  }
  if (rawFormula === "NH3") entry.properties.Kb = "1.8 × 10⁻⁵ at 25 °C";

  let category = "Other";
  let color = "#6c8eef";
  let labForm = "0.10 mol/L aqueous";

  if (rawFormula === "NH3") {
    category = "Bases";
    color = "#9073f9";
    labForm = "0.10 mol/L aqueous";
  } else if (
    ["H3PO4", "H2CO3", "C6H8O7", "C3H6O3", "C2H2O4"].includes(rawFormula)
  ) {
    category = "Acids";
    color = "#ee6872";
    labForm = "0.10 mol/L aqueous";
  } else if (
    rawFormula.includes("·") ||
    SOLID_REF_SALTS.has(rawFormula) ||
    rawFormula === "SiO2"
  ) {
    category = "Solids";
    color =
      rawFormula === "CuSO4·5H2O"
        ? "#229af8"
        : rawFormula === "SiO2"
          ? "#a4b0be"
          : "#adb6c5";
    labForm = "Solid";
  } else if (compoundClass === "Salt") {
    category = "Salts";
    color = "#34bcac";
    labForm = "0.10 mol/L aqueous";
  } else if (compoundClass === "Metal oxide") {
    category = "Oxides";
    color =
      rawFormula === "Fe2O3"
        ? "#a64a20"
        : rawFormula === "CuO"
          ? "#4b5563"
          : "#9aa5b4";
    labForm = "Solid";
  } else if (ORGANIC_FORMULAS.has(rawFormula)) {
    category = "Organics";
    color = LIQUID_ORGANIC_FORMULAS.has(rawFormula) ? "#20bf9f" : "#9c88ff";
    labForm = LIQUID_ORGANIC_FORMULAS.has(rawFormula) ? "Pure liquid" : "Solid";
  } else if (isGas) {
    category = "Gases";
    color = rawFormula === "O2" ? "#45aaf2" : "#8ba2c7";
    labForm = "Gas";
  } else if (rawFormula === "H2O2") {
    category = "Other";
    color = "#65c7f7";
    labForm = "0.10 mol/L aqueous";
  }

  refLibraryMeta.push({
    row: [sub(rawFormula), displayName, category, entry.id, color],
    labForm,
  });
}

// Append remaining dataset compounds & elements to the bench library (indices 75+).
const PRECIPITATE_SWATCHES: Record<string, string> = {
  "Cu(OH)₂_s": "#39bcef",
  "Fe(OH)₃_s": "#a64a20",
  AgI_s: "#ffdf4e",
};

const appendedStocks: { row: string[]; labForm?: string }[] = [
  { row: ["Ag", "Silver", "Metals", "Ag_s", "#cfd6e2"], labForm: "Solid" },
  ...solids.map((solidDef) => ({
    row: [
      solidDef.formula + " (s)",
      solidDef.name,
      "Solids",
      solidDef.id,
      PRECIPITATE_SWATCHES[solidDef.id] || "#adb6c5",
    ],
    labForm: "Solid",
  })),
  { row: ["CO₂", "Carbon dioxide", "Gases", "CO2", "#8ba2c7"], labForm: "Gas" },
  ...refLibraryMeta,
  ...elements
    .filter((element) => !["Zn", "Fe", "Cu", "Ag"].includes(element.symbol))
    .map((element) => {
      const state = String(element.standardState || "").toLowerCase();
      const labForm =
        state === "gas" ? "Gas" : state === "liquid" ? "Pure liquid" : "Solid";
      const color =
        ELEMENT_GROUP_COLORS[String(element.groupBlock || "").toLowerCase()] ||
        "#7f8fa6";
      return {
        row: [
          element.symbol,
          element.name,
          "Elements",
          elementKey(element.symbol),
          color,
        ],
        labForm,
      };
    }),
  { row: ["H₂", "Hydrogen", "Gases", "H2", "#9ec5fe"], labForm: "Gas" },
];

for (const { row, labForm } of appendedStocks) {
  const index = library.length;
  library.push(row);
  registerStock(row, index, labForm);
}

// Mirror metal stock indices onto their corresponding Element records so Periodic Table links offer "Add to lab".
for (const symbol of Object.keys(potentials)) {
  const metalEntry = records.get(symbol + "_s");
  const elementEntry = records.get(elementKey(symbol));
  if (metalEntry?.stock !== undefined && elementEntry) {
    elementEntry.stock = metalEntry.stock;
  }
}

export function stockForm(reagentIndex: number) {
  const id = stockIds[reagentIndex];
  return (
    (id && records.get(id)?.properties["Lab form"]) || "0.10 mol/L aqueous"
  );
}

// Identity requires a curated name or CID alias as well as matching composition.
const aliases: Record<number, string> = {
  962: "H2O",
  6325: "ref:C2H4",
  6326: "ref:C2H2",
  24261: "ref:SiO2",
  9989226: "ref:Al2O3",
  14829: "ref:CuO",
  24393: "stock:FeSO₄",
};
for (const compound of dataset.PropertyTable.Properties) {
  const match = [...records.values()].find(
    (e) =>
      (e.name.toLowerCase() === compound.Title.toLowerCase() ||
        e.id === aliases[compound.CID]) &&
      matchesEntry(e, compound),
  );
  if (match)
    Object.assign(
      match.properties,
      prepareImport(undefined, compound).properties,
      { SMILES: compound.SMILES },
    );
}

export function pureLiquidVolumeMl(
  quantities: Record<string, number>,
  filter?: (prop: (typeof PURE_LIQUID_PROPS)[string]) => boolean,
) {
  let vol = 0;
  for (const id of Object.keys(quantities)) {
    const density = liquidDensity(id);
    if (!density) continue;
    if (filter && (!PURE_LIQUID_PROPS[id] || !filter(PURE_LIQUID_PROPS[id])))
      continue;
    const mass = records.get(id)?.mass ?? 0;
    if (mass > 0 && density > 0) {
      vol += (quantities[id] * mass) / (density * 1000);
    }
  }
  return vol;
}

export function aqueousWaterMl(
  quantities: Record<string, number>,
  totalMl: number,
) {
  const water = totalMl - pureLiquidVolumeMl(quantities);
  return water > 1e-9 ? water : 0;
}

export function liquidDensity(id: string) {
  const entry = records.get(id);
  if (PURE_LIQUID_PROPS[id]) return PURE_LIQUID_PROPS[id].density;
  if (entry?.properties["Lab form"] !== "Pure liquid" || id === "H2O") return 0;
  const density = Number(
    entry.properties["Density (g/mL)"] ??
      entry.properties.Density?.split(" ")[0],
  );
  return Number.isFinite(density) && density > 0 ? density : 0;
}

for (const entry of records.values()) {
  if (entry.kind === "Element") {
    entry.properties.Source = "periodic-table 0.0.8";
  } else if (
    "Ksp" in entry.properties ||
    "Ka" in entry.properties ||
    "Reduction potential" in entry.properties ||
    "ΔH°f" in entry.properties
  ) {
    entry.properties.Conditions = "25 °C · approximate reference values";
    entry.properties.Uncertainty = "Not specified";
  }
}

for (const entry of records.values()) {
  for (const [symbol, count] of Object.entries(entry.counts)) {
    linkEntries(entry.id, elementKey(symbol), "Contains ×" + count, "Found in");
  }
}

const normalizeQuery = (text: string) =>
  text.normalize("NFKC").replace(/−/g, "-");

export const ChemGraph = {
  lookup(query: string) {
    const normalized = normalizeQuery(query);
    const lowered = query.toLowerCase();
    return (
      [...records.values()].find(
        (entry) =>
          normalizeQuery(entry.formula) === normalized ||
          entry.name.toLowerCase() === lowered,
      ) ?? records.get(query)
    );
  },
  get(id: string) {
    return records.get(id)!;
  },
  related(id: string) {
    return (
      records.get(id)?.links.map((linkItem) => ({
        ...linkItem,
        entry: records.get(linkItem.id)!,
      })) || []
    );
  },
  solids,
  potentials,
  windows,
  acids,
  water,
  colours,
};

export function removeCustomEntry(id: string) {
  if (!id.startsWith("custom:")) return;
  const old = records.get(id);
  if (!old) return;
  for (const link of old.links) {
    const target = records.get(link.id);
    if (target) target.links = target.links.filter((l) => l.id !== id);
  }
  records.delete("conjugate:" + id);
  records.delete(id);
}
export function registerCustomEntry(entry: Entry) {
  if (!entry.id.startsWith("custom:"))
    throw Error("Invalid custom reagent identifier");
  removeCustomEntry(entry.id);
  records.set(entry.id, entry);
  for (const [symbol, count] of Object.entries(entry.counts))
    linkEntries(entry.id, elementKey(symbol), "Contains ×" + count, "Found in");
}

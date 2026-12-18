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
import { elements, parseFormula, type Composition } from "./formula.ts";
export const sub = (s: string) => s.replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[+d]);
export const colours: Record<string, [string, string]> = {
  Cu: ["Blue", "#009ffc"],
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
export const acids = { acetate: 1.8e-5, carbonate: 4.7e-11 };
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
  ...Object.fromEntries(
    Object.entries(indicators).map(([k, f]) => [k, sub(f)]),
  ),
});
export const nameOf = (id: string) => species[id] || id.replace("_s", " (s)");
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
  CO3: "Carbonate",
  HCO3: "Bicarbonate",
  MnO4: "Permanganate",
  Ac: "Acetate",
};
const ion = (k: string) => parseFormula(species[k]);
function salt(a: string, b: string) {
  let m = -ion(b).charge,
    n = ion(a).charge;
  if (m === n) m = n = 1;
  const term = (k: string, c: number) => {
    const base = species[k].replace(/[⁺⁻²³]/g, "");
    return c === 1
      ? base
      : (Object.keys(ion(k).counts).length > 1 ? "(" + base + ")" : base) +
          sub(String(c));
  };
  return {
    formula: term(a, m) + term(b, n),
    parts: [...Array(m).fill(a), ...Array(n).fill(b)].join(" "),
    name: ions[a] + " " + ions[b].toLowerCase(),
  };
}
for (const [a, bs] of Object.entries({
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
  for (const b of bs.split(" ")) {
    const s = salt(a, b);
    library.push([s.formula, s.name, "Salts", s.parts, "#34bcac"]);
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
).map(([a, b, ksp]) => {
  const s = salt(a, b);
  return { ...s, a, b, ksp, id: s.formula + "_s" };
});
export type Entry = Composition & {
  id: string;
  formula: string;
  name: string;
  kind: string;
  properties: Record<string, string>;
  stock?: number;
  links: { id: string; label: string }[];
};
export const records = new Map<string, Entry>();
const key = (s: string) => "element:" + s;
function add(
  id: string,
  formula: string,
  name: string,
  kind: string,
  props: Record<string, string> = {},
) {
  const composition = parseFormula(formula);
  const e: Entry = {
    ...composition,
    id,
    formula,
    name,
    kind,
    properties: props,
    links: [],
  };
  records.set(id, e);
  return e;
}
function link(a: string, b: string, label: string, reverse: string) {
  if (a === b) return;
  records.get(a)!.links.push({ id: b, label });
  records.get(b)!.links.push({ id: a, label: reverse });
}
for (const e of elements) {
  const p: Record<string, string> = {
    "Atomic number": String(e.atomicNumber),
    Family: e.groupBlock,
    State: e.standardState,
    "Oxidation states": String(e.oxidationStates),
    Electrons: e.electronicConfiguration,
    Bonding: e.bondingType,
  };
  for (const [k, value, unit] of [
    ["Electronegativity", e.electronegativity, "Pauling"],
    ["Atomic radius", e.atomicRadius, "pm"],
    ["Ionisation energy", e.ionizationEnergy, "kJ/mol"],
    ["Electron affinity", e.electronAffinity, "kJ/mol"],
    ["Melting point", e.meltingPoint, "K"],
    ["Boiling point", e.boilingPoint, "K"],
    ["Density", e.density, "g/cm³"],
  ] as const)
    if (value !== "") p[k] = value + " " + unit;
  add(key(e.symbol), e.symbol, e.name, "Element", p);
}
for (const [id, n] of Object.entries(ions)) {
  const e = add(id, species[id], n + " ion", "Ion", { Phase: "Aqueous" });
  if (colours[id]) e.properties["Colour"] = colours[id][0];
  if (id in potentials)
    e.properties["Reduction potential"] = potentials[id] + " V vs SHE";
  if (id === "Ac") e.properties["Kb"] = String(1e-14 / acids.acetate);
  if (id === "CO3")
    e.properties["Kb"] = (1e-14 / acids.carbonate).toPrecision(3);
}
for (const m of Object.keys(potentials)) {
  add(m + "_s", m, ions[m].split("(")[0] + " metal", "Metal", {
    Phase: "Solid",
  });
  link(m + "_s", m, "Oxidises to", "Reduces to");
}
for (const s of solids) {
  add(s.id, s.formula, s.name, "Precipitate", {
    Ksp: String(s.ksp),
    Phase: "Solid",
    Solubility: "Sparingly soluble",
  });
  for (const k of [s.a, s.b])
    link(s.id, k, "In equilibrium with", "Can precipitate as");
}
export const stockIds: string[] = [];
library.forEach(([f, n, c, d], i) => {
  const id =
    c === "Metals" || c === "Indicators" || c === "Solids" || d === "HAc"
      ? d
      : i === 5
        ? "H2O"
        : "stock:" + f;
  stockIds.push(id);
  const e =
    records.get(id) ??
    add(id, sub(indicators[d] || f.replace(" (s)", "")), n, c);
  e.stock = i;
  e.properties["Lab form"] =
    i === 5
      ? "Pure liquid"
      : c === "Indicators"
        ? "Indicator solution"
        : c === "Solids" || c === "Metals"
          ? "Solid"
          : "0.10 mol/L aqueous";
  if (windows[d]) e.properties["pH transition"] = windows[d].join(" – ");
  if (c === "Acids" || c === "Bases")
    e.properties["Safety"] = "Acid or base · eye and skin hazard";
  if (/Barium|Silver|Copper|permanganate|Zinc/i.test(n))
    e.properties["Safety"] = "Potential toxicity or environmental hazard";
  const pigment = d.split(" ").find((k) => colours[k]);
  if (pigment) e.properties["Solution colour"] = colours[pigment][0];
  if (c === "Salts" || c === "Bases" || id === "salt_s")
    e.properties.Bonding = "Ionic lattice in solid form";
  if (c === "Acids")
    e.properties.Strength = id === "HAc" ? "Weak" : "Strong first dissociation";
  if (c === "Bases") e.properties.Strength = "Strong";
  if (c === "Salts")
    e.properties["Solubility"] = "Soluble at stock concentration";
  for (const k of new Set(d.split(" ").filter(Boolean)))
    link(id, k, "Dissociates into", "Supplied by");
});
link("salt_s", "Na", "Dissolves to", "In crystal");
link("salt_s", "Cl", "Dissolves to", "In crystal");
link("HAc", "Ac", "Conjugate base", "Conjugate acid");
records.get("HAc")!.properties.Ka = String(acids.acetate);
records.get("HAc")!.properties.pKa = (-Math.log10(acids.acetate)).toFixed(2);
const thermo = (h: number, g: number, s: number) => ({
  "ΔH°f": h + " kJ/mol",
  "ΔG°f": g + " kJ/mol",
  "S°": s + " J/(mol·K)",
});
export const water = {
  freeze: 0,
  boil: 100,
  capacity: 4.18,
  neutralisation: 57,
};
Object.assign(records.get("H2O")!.properties, thermo(-285.83, -237.13, 69.91), {
  "Melting point": "0 °C at 1 atm",
  "Boiling point": "100 °C at 1 atm",
});
add("CO2", "CO₂", "Carbon dioxide", "Gas", thermo(-393.51, -394.36, 213.8));
link("CO2", "HCO3", "Forms from", "Can release");
for (const row of `NH3 Ammonia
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
NO2 Nitrogen dioxide`.split("\n")) {
  const [f, ...name] = row.split(" ");
  const gas = [
    "NH3",
    "CH4",
    "C2H6",
    "C3H8",
    "C2H4",
    "C2H2",
    "CO",
    "SO2",
    "NO2",
  ].includes(f);
  const liquid = ["CH3OH", "C2H5OH", "H2O2", "C3H8O3", "C3H6O"].includes(f);
  const phase =
    f === "H2CO3"
      ? "Aqueous equilibrium"
      : f === "C3H6O3"
        ? "Depends on stereochemistry"
        : gas
          ? "Gas"
          : liquid
            ? "Liquid"
            : "Solid";
  const type = f.includes("·")
    ? "Hydrated salt"
    : f === "SiO2"
      ? "Network covalent"
      : f === "NH3"
        ? "Weak base"
        : ["C6H8O7", "C3H6O3", "C2H2O4", "H3PO4", "H2CO3"].includes(f)
          ? "Weak acid"
          : /^(NH4|\(NH4|Na3P|Ca3|AlCl|Al2\(|NaF|CaF|Na2S)/.test(f)
            ? "Salt"
            : /^(MgO|CaO|Al2O|Fe2O|CuO|ZnO|Na2O)/.test(f)
              ? "Metal oxide"
              : "Molecular";
  const e = add("ref:" + f, sub(f), name.join(" "), "Reference", {
    "Form at 25 °C": phase,
    Class: type,
  });
  if (f.includes("·")) link(e.id, "H2O", "Water of hydration", "Bound in");
  if (f === "CuSO4·5H2O")
    link(e.id, "stock:CuSO₄", "Related solution", "Hydrate");
  if (f === "NH3") e.properties.Kb = "1.8 × 10⁻⁵ at 25 °C";
}
for (const e of records.values()) {
  if (e.kind === "Element") e.properties.Source = "periodic-table 0.0.8";
  else if (
    "Ksp" in e.properties ||
    "Ka" in e.properties ||
    "Reduction potential" in e.properties ||
    "ΔH°f" in e.properties
  ) {
    e.properties.Conditions = "25 °C · approximate reference values";
    e.properties.Uncertainty = "Not specified";
  }
}
for (const e of records.values())
  for (const [a, n] of Object.entries(e.counts))
    link(e.id, key(a), "Contains ×" + n, "Found in");
const norm = (x: string) => x.normalize("NFKC").replace(/−/g, "-");
export const ChemGraph = {
  lookup(q: string) {
    return (
      [...records.values()].find(
        (e) =>
          norm(e.formula) === norm(q) ||
          e.name.toLowerCase() === q.toLowerCase(),
      ) ?? records.get(q)
    );
  },
  get(id: string) {
    return records.get(id)!;
  },
  related(id: string) {
    return (
      records
        .get(id)
        ?.links.map((l) => ({ ...l, entry: records.get(l.id)! })) || []
    );
  },
  solids,
  potentials,
  windows,
  acids,
  water,
  colours,
};

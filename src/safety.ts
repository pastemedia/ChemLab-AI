import { records } from "./graph.ts";

export type GhsPictogramCode =
  | "GHS01"
  | "GHS02"
  | "GHS03"
  | "GHS04"
  | "GHS05"
  | "GHS06"
  | "GHS07"
  | "GHS08"
  | "GHS09";

export type GhsProfile = {
  name: string;
  signalWord: "Danger" | "Warning" | "None";
  pictograms: GhsPictogramCode[];
  hStatements: string[];
  pStatements: string[];
  source: "Curated" | "Periodic" | "PubChem";
};

export type IncompatibilitySeverity = "critical" | "high" | "moderate";

export type IncompatibilityAlert = {
  severity: IncompatibilitySeverity;
  pair: [string, string];
  hazard: string;
  mitigation: string;
};

export const GHS_PICTOGRAM_META: Record<
  GhsPictogramCode,
  { label: string; short: string; color: string }
> = {
  GHS01: { label: "Explosive", short: "Explos.", color: "#c92a2a" },
  GHS02: { label: "Flammable", short: "Flamm.", color: "#d9480f" },
  GHS03: { label: "Oxidizer", short: "Oxid.", color: "#e67700" },
  GHS04: { label: "Compressed Gas", short: "Gas", color: "#1971c2" },
  GHS05: { label: "Corrosive", short: "Corros.", color: "#9c36b5" },
  GHS06: { label: "Acute Toxicity", short: "Toxic", color: "#a61e4d" },
  GHS07: { label: "Irritant / Harmful", short: "Irrit.", color: "#e8590c" },
  GHS08: { label: "Health Hazard", short: "Health", color: "#862e9c" },
  GHS09: { label: "Environmental", short: "Env.", color: "#2b8a3e" },
};

const GHS_DATABASE: Record<string, Omit<GhsProfile, "source">> = {
  H: {
    name: "Strong acid (H⁺)",
    signalWord: "Danger",
    pictograms: ["GHS05"],
    hStatements: ["H314 Causes severe skin burns and eye damage"],
    pStatements: ["P280 Wear protective gloves/eye protection"],
  },
  OH: {
    name: "Strong base (OH⁻)",
    signalWord: "Danger",
    pictograms: ["GHS05"],
    hStatements: ["H314 Causes severe skin burns and eye damage"],
    pStatements: ["P280 Wear protective gloves/eye protection"],
  },
  HAc: {
    name: "Acetic acid",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS05"],
    hStatements: [
      "H226 Flammable liquid and vapour",
      "H314 Causes severe skin burns and eye damage",
    ],
    pStatements: ["P210 Keep away from heat/sparks", "P280 Wear PPE"],
  },
  "ref:NH3": {
    name: "Ammonia",
    signalWord: "Danger",
    pictograms: ["GHS05", "GHS06", "GHS09"],
    hStatements: [
      "H314 Causes severe skin burns and eye damage",
      "H400 Very toxic to aquatic life",
    ],
    pStatements: ["P273 Avoid release to environment", "P280 Wear PPE"],
  },
  MnO4: {
    name: "Permanganate (MnO₄⁻)",
    signalWord: "Danger",
    pictograms: ["GHS03", "GHS07", "GHS09"],
    hStatements: [
      "H272 May intensify fire; oxidiser",
      "H302 Harmful if swallowed",
      "H410 Very toxic to aquatic life",
    ],
    pStatements: ["P220 Keep away from combustibles", "P273 Avoid release"],
  },
  "ref:H2O2": {
    name: "Hydrogen peroxide",
    signalWord: "Danger",
    pictograms: ["GHS03", "GHS05", "GHS07"],
    hStatements: [
      "H272 May intensify fire; oxidiser",
      "H318 Causes serious eye damage",
    ],
    pStatements: ["P220 Store away from organics/catalysts"],
  },
  NO3: {
    name: "Nitrate ion (NO₃⁻)",
    signalWord: "Warning",
    pictograms: ["GHS03"],
    hStatements: ["H272 Oxidiser (when concentrated/solid)"],
    pStatements: ["P220 Keep away from reducing agents"],
  },
  Ba: {
    name: "Barium ion (Ba²⁺)",
    signalWord: "Danger",
    pictograms: ["GHS06"],
    hStatements: ["H301 Toxic if swallowed"],
    pStatements: ["P264 Wash hands thoroughly", "P270 Do not eat/drink"],
  },
  Ag: {
    name: "Silver ion (Ag⁺)",
    signalWord: "Danger",
    pictograms: ["GHS05", "GHS09"],
    hStatements: [
      "H314 Causes burns (as AgNO₃)",
      "H410 Very toxic to aquatic life",
    ],
    pStatements: ["P273 Dispose as heavy-metal waste"],
  },
  Cu: {
    name: "Copper(II) ion (Cu²⁺)",
    signalWord: "Warning",
    pictograms: ["GHS07", "GHS09"],
    hStatements: [
      "H302 Harmful if swallowed",
      "H410 Very toxic to aquatic life",
    ],
    pStatements: ["P273 Dispose as heavy-metal waste"],
  },
  Fe3: {
    name: "Iron(III) ion (Fe³⁺)",
    signalWord: "Warning",
    pictograms: ["GHS05", "GHS07"],
    hStatements: ["H315 Causes skin irritation", "H318 Serious eye damage"],
    pStatements: ["P280 Wear goggles and gloves"],
  },
  Zn: {
    name: "Zinc ion (Zn²⁺)",
    signalWord: "Warning",
    pictograms: ["GHS07", "GHS09"],
    hStatements: ["H318 Serious eye damage", "H410 Very toxic to aquatic life"],
    pStatements: ["P273 Avoid release to environment"],
  },
  "ref:CH3OH": {
    name: "Methanol",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS06", "GHS08"],
    hStatements: [
      "H225 Highly flammable liquid and vapour",
      "H301+H311+H331 Toxic if swallowed/skin/inhaled",
      "H370 Causes damage to optic nerve",
    ],
    pStatements: ["P210 Keep away from ignition", "P260 Do not breathe vapour"],
  },
  "ref:C2H5OH": {
    name: "Ethanol",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07"],
    hStatements: [
      "H225 Highly flammable liquid and vapour",
      "H319 Causes serious eye irritation",
    ],
    pStatements: ["P210 Keep away from heat/sparks/open flames"],
  },
  "ref:C3H6O": {
    name: "Acetone",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07"],
    hStatements: [
      "H225 Highly flammable liquid and vapour",
      "H319 Causes serious eye irritation",
      "H336 May cause drowsiness",
    ],
    pStatements: ["P210 Keep away from ignition sources"],
  },
  "ref:C6H6": {
    name: "Benzene",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07", "GHS08"],
    hStatements: [
      "H225 Highly flammable",
      "H340 May cause genetic defects",
      "H350 May cause cancer",
    ],
    pStatements: ["P201 Obtain special instructions", "P260 Use fume hood"],
  },
  "ref:CH3COOC2H5": {
    name: "Ethyl acetate",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07"],
    hStatements: [
      "H225 Highly flammable liquid and vapour",
      "H319 Causes serious eye irritation",
    ],
    pStatements: ["P210 Keep away from ignition sources"],
  },
  "ref:C4H6O3": {
    name: "Acetic anhydride",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS05", "GHS06"],
    hStatements: [
      "H226 Flammable liquid",
      "H314 Causes severe burns",
      "H332 Harmful if inhaled",
    ],
    pStatements: ["P260 Use in fume hood; avoid moisture/water"],
  },
  "ref:C7H6O3": {
    name: "Salicylic acid",
    signalWord: "Danger",
    pictograms: ["GHS05", "GHS07"],
    hStatements: [
      "H302 Harmful if swallowed",
      "H318 Causes serious eye damage",
    ],
    pStatements: ["P280 Wear eye protection"],
  },
  "ref:C7H6O2": {
    name: "Benzoic acid",
    signalWord: "Danger",
    pictograms: ["GHS05", "GHS08"],
    hStatements: [
      "H318 Causes serious eye damage",
      "H372 Lung damage (prolonged inhalation)",
    ],
    pStatements: ["P260 Avoid breathing dust"],
  },
  "ref:C2H4O": {
    name: "Acetaldehyde",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07", "GHS08"],
    hStatements: [
      "H224 Extremely flammable",
      "H351 Suspected of causing cancer",
    ],
    pStatements: ["P210 Keep cold and away from sparks"],
  },
  "ref:C3H8O": {
    name: "Isopropanol",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS07"],
    hStatements: [
      "H225 Highly flammable liquid and vapour",
      "H319 Causes serious eye irritation",
    ],
    pStatements: ["P210 Keep away from ignition"],
  },
  "ref:C8H10N4O2": {
    name: "Caffeine",
    signalWord: "Warning",
    pictograms: ["GHS07"],
    hStatements: ["H302 Harmful if swallowed"],
    pStatements: ["P264 Wash hands after handling"],
  },
  "ref:H3PO4": {
    name: "Phosphoric acid",
    signalWord: "Danger",
    pictograms: ["GHS05"],
    hStatements: ["H314 Causes severe skin burns and eye damage"],
    pStatements: ["P280 Wear PPE"],
  },
  "ref:C2H2O4": {
    name: "Oxalic acid",
    signalWord: "Warning",
    pictograms: ["GHS05", "GHS07"],
    hStatements: ["H302+H312 Harmful", "H318 Serious eye damage"],
    pStatements: ["P280 Wear gloves/goggles"],
  },
  CO3: {
    name: "Carbonate (CO₃²⁻)",
    signalWord: "Warning",
    pictograms: ["GHS07"],
    hStatements: ["H319 Causes serious eye irritation"],
    pStatements: ["P264 Wash hands; emits CO₂ with acids"],
  },
  HCO3: {
    name: "Bicarbonate (HCO₃⁻)",
    signalWord: "None",
    pictograms: [],
    hStatements: ["Low hazard; emits CO₂ gas with strong acids"],
    pStatements: ["P280 Standard lab goggles"],
  },
  Zn_s: {
    name: "Zinc metal",
    signalWord: "Danger",
    pictograms: ["GHS02", "GHS09"],
    hStatements: [
      "H250/H260 Powder may evolve flammable H₂ with acid/moisture",
      "H410 Very toxic to aquatic life",
    ],
    pStatements: ["P210 Keep away from ignition sources"],
  },
  Fe_s: {
    name: "Iron metal",
    signalWord: "Warning",
    pictograms: ["GHS02"],
    hStatements: ["H228 Flammable solid (fine dust); emits H₂ in strong acid"],
    pStatements: ["P210 Avoid dust ignition"],
  },
};

const ALKALI = new Set(["Li", "Na", "K", "Rb", "Cs", "Fr"]);
const HALOGENS = new Set(["F", "Cl", "Br", "I"]);
const HEAVY_TOXIC = new Set([
  "Pb",
  "Hg",
  "Cd",
  "As",
  "Cr",
  "Ni",
  "Tl",
  "Os",
  "Be",
  "Ba",
  "Sb",
]);
const FLAMMABLE_ORG = new Set([
  "ref:CH3OH",
  "ref:C2H5OH",
  "ref:C3H6O",
  "ref:C6H6",
  "ref:CH3COOC2H5",
  "ref:C3H8O",
  "ref:C2H4O",
  "ref:C4H6O3",
]);
const OXIDIZERS = new Set(["MnO4", "ref:H2O2", "NO3"]);
const ACIDS = new Set(["H", "HAc", "ref:H3PO4", "ref:C2H2O4"]);
const ACTIVE_METALS = new Set(["Zn_s", "Fe_s", "element:Mg", "element:Al"]);

export function getGhsProfile(speciesId: string): GhsProfile {
  const known = GHS_DATABASE[speciesId];
  if (known) return { ...known, source: "Curated" };

  if (speciesId.startsWith("element:")) {
    const sym = speciesId.slice(8);
    const entry = records.get(speciesId);
    const name = entry?.name ?? sym;
    const family = entry?.properties.Family?.toLowerCase() ?? "";
    if (ALKALI.has(sym)) {
      return {
        name,
        signalWord: "Danger",
        pictograms: ["GHS02", "GHS05"],
        hStatements: [
          "H260 In contact with water releases flammable gases which may ignite spontaneously",
          "H314 Causes severe skin burns and eye damage",
        ],
        pStatements: [
          "P231+P232 Handle under inert gas; store under mineral oil",
        ],
        source: "Periodic",
      };
    }
    if (HALOGENS.has(sym)) {
      return {
        name,
        signalWord: "Danger",
        pictograms: ["GHS03", "GHS05", "GHS06", "GHS09"],
        hStatements: [
          "H314 Causes severe skin burns",
          "H330 Fatal if inhaled (elemental halogen)",
          "H400 Very toxic to aquatic life",
        ],
        pStatements: ["P260 Use certified fume hood exclusively"],
        source: "Periodic",
      };
    }
    if (family.includes("actinoid")) {
      return {
        name,
        signalWord: "Danger",
        pictograms: ["GHS06", "GHS08"],
        hStatements: [
          "Radioactive / severe systemic toxicity hazard (ALARA controls)",
        ],
        pStatements: ["Licensed radiation handling required"],
        source: "Periodic",
      };
    }
    if (HEAVY_TOXIC.has(sym)) {
      return {
        name,
        signalWord: "Danger",
        pictograms: ["GHS06", "GHS08", "GHS09"],
        hStatements: [
          "H301/H331 Toxic by ingestion or inhalation",
          "H373 Organ damage; chronic aquatic hazard",
        ],
        pStatements: ["P273 Dispose as heavy-metal hazardous waste"],
        source: "Periodic",
      };
    }
  }

  const entry = records.get(speciesId);
  return {
    name: entry?.name ?? speciesId,
    signalWord: "None",
    pictograms: [],
    hStatements: ["No curated GHS record — consult supplier SDS before use."],
    pStatements: ["Standard laboratory PPE (goggles, coat, gloves)"],
    source: "Curated",
  };
}

export function checkIncompatibilities(
  speciesIds: string[],
  hasWater = true,
): IncompatibilityAlert[] {
  const set = new Set(speciesIds);
  const alerts: IncompatibilityAlert[] = [];
  const hasAny = (list: Iterable<string>) => {
    for (const id of list) if (set.has(id)) return id;
    return "";
  };

  const alkali = [...set].find(
    (id) => id.startsWith("element:") && ALKALI.has(id.slice(8)),
  );
  if (alkali && (hasWater || hasAny(ACIDS))) {
    alerts.push({
      severity: "critical",
      pair: [alkali.slice(8), hasAny(ACIDS) ? "Acid" : "H₂O"],
      hazard:
        "Violent exothermic reaction; ignitable H₂ gas and possible explosion.",
      mitigation:
        "Never add water; handle under inert gas/oil. Keep Class D extinguisher ready.",
    });
  }

  const halogenEl = [...set].find(
    (id) => id.startsWith("element:") && HALOGENS.has(id.slice(8)),
  );
  const oxidizer = hasAny(OXIDIZERS) || halogenEl || "";
  const flamOrg = hasAny(FLAMMABLE_ORG);
  if (oxidizer && flamOrg) {
    alerts.push({
      severity: "critical",
      pair: [getGhsProfile(oxidizer).name, getGhsProfile(flamOrg).name],
      hazard:
        "Strong oxidizer + flammable organic may cause fire or violent oxidation.",
      mitigation:
        "Segregate storage cabinets; perform controlled additions behind blast shield.",
    });
  }

  if (set.has("ref:C4H6O3") && (hasWater || set.has("OH"))) {
    alerts.push({
      severity: "critical",
      pair: ["Acetic anhydride", set.has("OH") ? "Strong base" : "Water"],
      hazard: "Vigorous exothermic hydrolysis with splashing and acid fumes.",
      mitigation:
        "Quench slowly with cooling inside a fume hood; never cap tightly.",
    });
  }

  const strongBase = set.has("OH") ? "OH⁻" : set.has("ref:NH3") ? "NH₃" : "";
  if (set.has("H") && strongBase) {
    alerts.push({
      severity: "high",
      pair: ["Strong acid (H⁺)", strongBase],
      hazard:
        "Rapid neutralisation exotherm with boiling/splatter risk at high concentration.",
      mitigation: "Add acid slowly to water/base with cooling and stirring.",
    });
  }

  const acid = hasAny(ACIDS);
  const carbonate =
    set.has("CO3") ||
    set.has("HCO3") ||
    [...set].some((id) => id.includes("CO₃"));
  if (acid && carbonate) {
    alerts.push({
      severity: "high",
      pair: [getGhsProfile(acid).name, "Carbonate / bicarbonate"],
      hazard: "Rapid CO₂ gas evolution causes foaming and over-pressurisation.",
      mitigation:
        "Keep vessel vented inside a fume hood and add acid dropwise.",
    });
  }

  const activeMetal = hasAny(ACTIVE_METALS);
  if (set.has("H") && activeMetal) {
    alerts.push({
      severity: "high",
      pair: ["Strong acid (H⁺)", getGhsProfile(activeMetal).name],
      hazard: "Exothermic evolution of flammable H₂ gas.",
      mitigation: "Eliminate ignition sources and vent inside a fume hood.",
    });
  }

  const h2o2Cat = ["Fe3", "Cu", "MnO4", "I"].find((id) => set.has(id));
  if (set.has("ref:H2O2") && h2o2Cat) {
    alerts.push({
      severity: "high",
      pair: ["H₂O₂", getGhsProfile(h2o2Cat).name],
      hazard: "Catalytic decomposition rapidly releases O₂ gas and heat.",
      mitigation:
        "Never seal vessel; monitor temperature and keep away from organics.",
    });
  }

  const halide = ["I", "Br", "Cl"].find((id) => set.has(id));
  if (["MnO4", "Fe3", "ref:H2O2"].some((id) => set.has(id)) && halide) {
    alerts.push({
      severity: "moderate",
      pair: ["Oxidizer", `Halide (${halide}⁻)`],
      hazard: "May oxidise halide ions to toxic halogen vapour (I₂/Br₂/Cl₂).",
      mitigation: "Work inside fume hood and avoid unnecessary heating.",
    });
  }

  return alerts;
}

export type PubChemGhsResult = {
  source: "PubChem" | "Local";
  cid?: number;
  name: string;
  signalWord: string;
  pictograms: GhsPictogramCode[];
  hStatements: string[];
  note?: string;
};

const pubchemGhsCache = new Map<string, PubChemGhsResult>();

function collectGhsStrings(
  node: unknown,
  out: { h: Set<string>; p: Set<string>; signal: string },
) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectGhsStrings(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.String === "string") {
    const s = obj.String.trim();
    if (/^H\d{3}/i.test(s)) out.h.add(s);
    else if (s === "Danger" || s === "Warning") out.signal = s;
  }
  if (obj.Extra && typeof obj.Extra === "string") {
    const match = obj.Extra.match(/GHS0[1-9]/i);
    if (match) out.p.add(match[0].toUpperCase());
  }
  for (const val of Object.values(obj)) {
    collectGhsStrings(val, out);
  }
}

export async function fetchPubChemGhs(
  query: string,
): Promise<PubChemGhsResult> {
  const clean = query.trim();
  if (!clean) throw Error("Enter a chemical name or formula.");
  const key = clean.toLowerCase();
  if (pubchemGhsCache.has(key)) return pubchemGhsCache.get(key)!;

  try {
    const cidRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(clean)}/cids/JSON`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!cidRes.ok) throw Error("Compound not found on PubChem");
    const cidData = (await cidRes.json()) as {
      IdentifierList?: { CID?: number[] };
    };
    const cid = cidData.IdentifierList?.CID?.[0];
    if (!cid) throw Error("No CID returned");

    const ghsRes = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${cid}/JSON?heading=GHS+Classification`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!ghsRes.ok) throw Error("GHS section unavailable");
    const ghsJson = await ghsRes.json();
    const collected = {
      h: new Set<string>(),
      p: new Set<string>(),
      signal: "Warning",
    };
    collectGhsStrings(ghsJson, collected);

    const result: PubChemGhsResult = {
      source: "PubChem",
      cid,
      name: clean,
      signalWord: collected.signal,
      pictograms: [...collected.p].sort() as GhsPictogramCode[],
      hStatements: [...collected.h].slice(0, 12),
    };
    pubchemGhsCache.set(key, result);
    return result;
  } catch {
    const match = [...records.values()].find(
      (entry) =>
        entry.name.toLowerCase() === key ||
        entry.formula.toLowerCase() === key ||
        entry.id.toLowerCase() === key,
    );
    const local = getGhsProfile(match?.id ?? clean);
    return {
      source: "Local",
      name: local.name,
      signalWord: local.signalWord,
      pictograms: local.pictograms,
      hStatements: local.hStatements,
      note: "Offline or PubChem unavailable — showing local GHS profile.",
    };
  }
}

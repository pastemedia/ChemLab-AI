import {
  effectiveWaterMl,
  isSolidPhase,
  nameOf,
  ph,
  type Vessel,
} from "../chemistry.ts";
import {
  aqueous,
  solveCoupledEquilibrium,
  type CoupledEquilibriumResult,
} from "../equilibrium.ts";
import { records } from "../graph.ts";
import { EQUIPMENT_ITEMS } from "../equipment.ts";
import type {
  InstrumentMetric,
  InstrumentOptions,
  InstrumentPlot,
  InstrumentPlotPoint,
  InstrumentReport,
  InstrumentRow,
} from "./types.ts";

// Limiting molar ionic conductivities at 25 °C (S·cm²·mol⁻¹)
export const IONIC_CONDUCTIVITY: Record<string, number> = {
  H: 349.6,
  OH: 198.3,
  NH4: 73.5,
  Na: 50.1,
  K: 73.5,
  Li: 38.7,
  Cl: 76.3,
  Br: 78.1,
  I: 76.8,
  NO3: 71.5,
  SO4: 160.0,
  HSO4: 50, // approximate limiting ionic conductivity at 25 °C
  CO3: 138.6,
  HCO3: 44.5,
  Ac: 40.9,
  Ca: 119.0,
  Mg: 106.0,
  Ba: 127.3,
  Sr: 118.9,
  Cu: 107.2,
  "Cu(NH3)4": 110.0,
  Zn: 105.6,
  "Zn(OH)4": 115.0,
  Fe: 108.0,
  Fe3: 204.0,
  Ag: 61.9,
  MnO4: 61.3,
};

// Monoisotopic masses (Da) for accurate MS calculation & M+2 isotope clusters.
export const MONOISOTOPIC_MASS: Record<string, number> = {
  H: 1.007825,
  Li: 7.016004,
  C: 12.0,
  N: 14.003074,
  O: 15.994915,
  F: 18.998403,
  Na: 22.989769,
  Mg: 23.985042,
  Al: 26.981539,
  Si: 27.976927,
  P: 30.973762,
  S: 31.972071,
  Cl: 34.968853,
  K: 38.963707,
  Ca: 39.962591,
  Fe: 55.934937,
  Cu: 62.929598,
  Zn: 63.929142,
  Br: 78.918337,
  Sr: 87.905612,
  Ag: 106.905097,
  I: 126.904473,
  Ba: 137.905247,
  Au: 196.966569,
  Hg: 201.970643,
  Pb: 207.976652,
  Mn: 54.938044,
};

export const M2_ISOTOPE_RATIO: Record<
  string,
  { delta: number; ratio: number; label: string }
> = {
  Cl: { delta: 1.997, ratio: 0.32, label: "³⁷Cl" },
  Br: { delta: 1.998, ratio: 0.973, label: "⁸¹Br" },
  Cu: { delta: 1.998, ratio: 0.446, label: "⁶⁵Cu" },
  Ag: { delta: 1.999, ratio: 0.929, label: "¹⁰⁹Ag" },
};

const ALKALI_METALS = new Set(["Li", "Na", "K", "Rb", "Cs", "Fr"]);
const HALOGEN_SYMBOLS = new Set(["F", "Cl", "Br", "I"]);
const HEAVY_TOXIC_SYMBOLS = new Set([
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
  "Ag",
  "Cu",
  "Zn",
  "Mn",
  "Co",
  "Sb",
]);

const METAL_IDS = new Set([
  "Na",
  "K",
  "Li",
  "Mg",
  "Ca",
  "Ba",
  "Sr",
  "Fe",
  "Fe3",
  "Cu",
  "Cu(NH3)4",
  "Zn",
  "Zn(OH)4",
  "Ag",
  "Cu_s",
  "Fe_s",
  "Zn_s",
  "Ag_s",
]);

export const VOLATILE_ORGS = new Set([
  "ref:CH3OH",
  "ref:C2H5OH",
  "ref:C3H6O",
  "ref:C6H6",
  "ref:C8H11N",
]);

export const FLAMMABLE_IDS = new Set([
  "H2",
  "ref:CH3OH",
  "ref:C2H5OH",
  "ref:C3H6O",
  "ref:C6H6",
  "ref:CH4",
  "ref:C2H6",
  "ref:C3H8",
  "ref:C2H4",
  "ref:C2H2",
  "ref:CO",
]);

const TOXIC_IDS = new Set([
  "Ba",
  "Ag",
  "Cu",
  "Zn",
  "MnO4",
  "ref:CH3OH",
  "ref:C6H6",
  "ref:CO",
  "ref:NO2",
  "ref:SO2",
  "element:Hg",
  "element:Pb",
  "element:As",
  "element:Cd",
]);

export const OXIDIZER_IDS = new Set(["MnO4", "NO3", "ref:H2O2", "ref:O2"]);

export const CORROSIVE_IDS = new Set([
  "H",
  "OH",
  "HAc",
  "ref:NH3",
  "ref:H3PO4",
  "ref:C2H2O4",
]);

// Specific rotation [α]_D^20 in deg·mL/(g·dm)
export const SPECIFIC_ROTATION: Record<string, number> = {
  "ref:C6H12O6": 52.7,
  "ref:C12H22O11": 66.5,
  "ref:C3H6O3": 2.6,
};

export const SKIP_EQUILIBRATED_IONS = new Set([
  "SO4",
  "H",
  "OH",
  "NH4",
  "Ac",
  "HAc",
  "CO3",
  "HCO3",
]);

export const fmt = (value: number, digits = 4) =>
  value && Math.abs(value) < 0.001
    ? Number(value.toPrecision(3)).toString()
    : Number(value.toFixed(digits)).toString();

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export function findItemMeta(instrumentId: string) {
  return (
    EQUIPMENT_ITEMS.find((item) => item.id === instrumentId) ?? {
      id: instrumentId,
      name: instrumentId,
      detail: "Laboratory instrument",
    }
  );
}

export function speciesMassGrams(id: string, mmol: number) {
  const entry = records.get(id);
  return entry ? (mmol * entry.mass) / 1000 : 0;
}

export function monoisotopicMassOf(id: string) {
  const entry = records.get(id);
  if (!entry) return 0;
  let sum = 0;
  let ok = true;
  for (const [symbol, count] of Object.entries(entry.counts)) {
    const m = MONOISOTOPIC_MASS[symbol];
    if (m === undefined) {
      ok = false;
      break;
    }
    sum += m * count;
  }
  return ok && sum > 0 ? sum : entry.mass;
}

export function isMetalSpecies(id: string) {
  if (METAL_IDS.has(id)) return true;
  if (id.startsWith("element:")) {
    const family = records.get(id)?.properties.Family?.toLowerCase() || "";
    return (
      family.includes("metal") ||
      family.includes("lanthanoid") ||
      family.includes("actinoid")
    );
  }
  return false;
}

export function isActinoid(id: string) {
  if (!id.startsWith("element:")) return false;
  const family = records.get(id)?.properties.Family?.toLowerCase() || "";
  return family.includes("actinoid");
}

export function isAlkaliMetal(id: string) {
  return id.startsWith("element:") && ALKALI_METALS.has(id.slice(8));
}

export function isHalogenElement(id: string) {
  return id.startsWith("element:") && HALOGEN_SYMBOLS.has(id.slice(8));
}

export function isHeavyOrToxic(id: string) {
  if (TOXIC_IDS.has(id) || isActinoid(id)) return true;
  if (id.startsWith("element:")) return HEAVY_TOXIC_SYMBOLS.has(id.slice(8));
  const counts = records.get(id)?.counts ?? {};
  return Object.keys(counts).some((symbol) => HEAVY_TOXIC_SYMBOLS.has(symbol));
}

export function classifyWasteStream(vessel: Vessel) {
  const keys = Object.keys(vessel.q);
  if (keys.some(isActinoid)) return "Radioactive / specialized actinide waste";
  if (keys.some(isAlkaliMetal))
    return "Water-reactive alkali metal bin (under oil)";
  if (keys.some(isHeavyOrToxic))
    return "Heavy metal / toxic aqueous or solid waste carboy";
  if (keys.some(isHalogenElement)) return "Halogenated corrosive waste carboy";

  const hasOrganics = keys.some((id) => {
    const entry = records.get(id);
    return (
      id.startsWith("ref:") &&
      (entry?.properties.Class?.includes("Organic") || FLAMMABLE_IDS.has(id))
    );
  });
  const hasHalogenOrg =
    hasOrganics &&
    keys.some(
      (id) =>
        id === "Cl" ||
        id === "Br" ||
        id === "I" ||
        id === "element:Cl" ||
        id === "element:Br" ||
        id === "element:I",
    );
  const currentPh = ph(vessel);

  if (hasHalogenOrg) return "Halogenated organic solvent carboy";
  if (hasOrganics) return "Non-halogenated organic solvent carboy";
  if (currentPh !== null && (currentPh < 3 || currentPh > 11)) {
    return currentPh < 3
      ? "Acidic corrosive waste carboy (neutralise only under supervision)"
      : "Alkaline corrosive waste carboy";
  }
  if (!vessel.ml && keys.length > 0) return "Dry chemical solid waste bin";
  if (!vessel.ml && keys.length === 0) return "Empty — no waste present";
  return "General non-hazardous aqueous waste";
}

export function gaussianCurve(
  xMin: number,
  xMax: number,
  step: number,
  peaks: { center: number; height: number; width: number }[],
) {
  const points: InstrumentPlotPoint[] = [];
  for (let x = xMin; x <= xMax + 1e-9; x += step) {
    let y = 0;
    for (const p of peaks) {
      const z = (x - p.center) / p.width;
      y += p.height * Math.exp(-0.5 * z * z);
    }
    points.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(4)) });
  }
  return points;
}

export type InstrumentContext = {
  vessel: Vessel;
  allVessels: Vessel[];
  options: InstrumentOptions;
  meta: { id: string; name: string; detail: string };
  entries: [string, number][];
  totalMmol: number;
  solidEntries: [string, number][];
  dissolvedEntries: [string, number][];
  waterMl: number;
  currentPh: number | null;
  eq: ReturnType<typeof aqueous>;
  getCoupled: () => CoupledEquilibriumResult | null;
  maskName: (id: string, label: string) => string;
  report: (
    metrics: InstrumentMetric[],
    rows: InstrumentRow[],
    notes: string[],
    plot?: InstrumentPlot,
    logSummary?: string,
  ) => InstrumentReport;
};

export function createInstrumentContext(
  instrumentId: string,
  vessel: Vessel,
  allVessels: Vessel[],
  options: InstrumentOptions = {},
): InstrumentContext {
  const meta = findItemMeta(instrumentId);
  const entries = Object.entries(vessel.q);
  const totalMmol = entries.reduce((sum, [, amount]) => sum + amount, 0);
  const solidEntries = entries.filter(([id]) => isSolidPhase(id));
  const dissolvedEntries = entries.filter(([id]) => !isSolidPhase(id));
  const waterMl = effectiveWaterMl(vessel);
  const currentPh = ph(vessel);
  const eq = aqueous(vessel);
  let coupledCache: CoupledEquilibriumResult | null | undefined;

  return {
    vessel,
    allVessels,
    options,
    meta,
    entries,
    totalMmol,
    solidEntries,
    dissolvedEntries,
    waterMl,
    currentPh,
    eq,
    getCoupled: () => {
      if (coupledCache === undefined) {
        coupledCache = solveCoupledEquilibrium(vessel);
      }
      return coupledCache;
    },
    maskName: (id: string, label: string) =>
      vessel.mystery ? label : nameOf(id),
    report: (metrics, rows, notes, plot, logSummary) => ({
      id: meta.id,
      title: meta.name,
      subtitle: `${vessel.label} · ${meta.detail}`,
      metrics,
      rows,
      notes,
      plot,
      logSummary:
        logSummary ??
        `${meta.name} on ${vessel.label} · ${metrics.map((m) => `${m.label}: ${m.value}`).join(", ")}`,
    }),
  };
}

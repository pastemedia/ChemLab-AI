import {
  effectiveWaterMl,
  isSolidPhase,
  nameOf,
  ORGANIC_LOGP,
  ph,
  PURE_LIQUID_PROPS,
  type Vessel,
} from "./chemistry.ts";
import { aqueous } from "./equilibrium.ts";
import { ChemGraph as G, records } from "./graph.ts";
import { EQUIPMENT_ITEMS } from "./equipment.ts";
import { simulateNmrSpectrum } from "./nmr.ts";

export type InstrumentMetric = { label: string; value: string };
export type InstrumentRow = { name: string; detail: string; value: string };
export type InstrumentPlotPoint = { x: number; y: number; label?: string };
export type InstrumentPlot = {
  kind: "curve" | "sticks";
  xLabel: string;
  yLabel: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  reverseX?: boolean;
  points: InstrumentPlotPoint[];
};
export type InstrumentOptions = {
  msMode?: "ESI+" | "ESI-";
  nmrNucleus?: "1H" | "13C";
};

export type InstrumentReport = {
  id: string;
  title: string;
  subtitle: string;
  metrics: InstrumentMetric[];
  rows: InstrumentRow[];
  notes: string[];
  logSummary: string;
  plot?: InstrumentPlot;
};

// Limiting molar ionic conductivities at 25 °C (S·cm²·mol⁻¹)
const IONIC_CONDUCTIVITY: Record<string, number> = {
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
const MONOISOTOPIC_MASS: Record<string, number> = {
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

const M2_ISOTOPE_RATIO: Record<string, { delta: number; ratio: number; label: string }> = {
  Cl: { delta: 1.997, ratio: 0.32, label: "³⁷Cl" },
  Br: { delta: 1.998, ratio: 0.973, label: "⁸¹Br" },
  Cu: { delta: 1.998, ratio: 0.446, label: "⁶⁵Cu" },
  Ag: { delta: 1.999, ratio: 0.929, label: "¹⁰⁹Ag" },
};

const ALKALI_METALS = new Set(["Li", "Na", "K", "Rb", "Cs", "Fr"]);
const HALOGEN_SYMBOLS = new Set(["F", "Cl", "Br", "I"]);
const HEAVY_TOXIC_SYMBOLS = new Set([
  "Pb", "Hg", "Cd", "As", "Cr", "Ni", "Tl", "Os", "Be", "Ba", "Ag", "Cu", "Zn", "Mn", "Co", "Sb",
]);

const METAL_IDS = new Set([
  "Na", "K", "Li", "Mg", "Ca", "Ba", "Sr", "Fe", "Fe3", "Cu", "Cu(NH3)4",
  "Zn", "Zn(OH)4", "Ag", "Cu_s", "Fe_s", "Zn_s", "Ag_s",
]);

const VOLATILE_ORGS = new Set([
  "ref:CH3OH", "ref:C2H5OH", "ref:C3H6O", "ref:C6H6", "ref:C8H11N",
]);

const FLAMMABLE_IDS = new Set([
  "H2", "ref:CH3OH", "ref:C2H5OH", "ref:C3H6O", "ref:C6H6", "ref:CH4",
  "ref:C2H6", "ref:C3H8", "ref:C2H4", "ref:C2H2", "ref:CO",
]);

const TOXIC_IDS = new Set([
  "Ba", "Ag", "Cu", "Zn", "MnO4", "ref:CH3OH", "ref:C6H6", "ref:CO",
  "ref:NO2", "ref:SO2", "element:Hg", "element:Pb", "element:As", "element:Cd",
]);

const OXIDIZER_IDS = new Set(["MnO4", "NO3", "ref:H2O2", "ref:O2"]);

const CORROSIVE_IDS = new Set([
  "H", "OH", "HAc", "ref:NH3", "ref:H3PO4", "ref:C2H2O4",
]);

// Specific rotation [α]_D^20 in deg·mL/(g·dm)
const SPECIFIC_ROTATION: Record<string, number> = {
  "ref:C6H12O6": 52.7,
  "ref:C12H22O11": 66.5,
  "ref:C3H6O3": 2.6,
};

const SKIP_EQUILIBRATED_IONS = new Set(["H", "OH", "NH4", "Ac", "HAc", "CO3", "HCO3"]);

const fmt = (value: number, digits = 4) =>
  value && Math.abs(value) < 0.001
    ? Number(value.toPrecision(3)).toString()
    : Number(value.toFixed(digits)).toString();

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function findItemMeta(instrumentId: string) {
  return (
    EQUIPMENT_ITEMS.find((item) => item.id === instrumentId) ?? {
      id: instrumentId,
      name: instrumentId,
      detail: "Laboratory instrument",
    }
  );
}

function speciesMassGrams(id: string, mmol: number) {
  const entry = records.get(id);
  return entry ? (mmol * entry.mass) / 1000 : 0;
}

function monoisotopicMassOf(id: string) {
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

function isMetalSpecies(id: string) {
  if (METAL_IDS.has(id)) return true;
  if (id.startsWith("element:")) {
    const family = records.get(id)?.properties.Family?.toLowerCase() || "";
    return family.includes("metal") || family.includes("lanthanoid") || family.includes("actinoid");
  }
  return false;
}

function isActinoid(id: string) {
  if (!id.startsWith("element:")) return false;
  const family = records.get(id)?.properties.Family?.toLowerCase() || "";
  return family.includes("actinoid");
}

function isAlkaliMetal(id: string) {
  return id.startsWith("element:") && ALKALI_METALS.has(id.slice(8));
}

function isHalogenElement(id: string) {
  return id.startsWith("element:") && HALOGEN_SYMBOLS.has(id.slice(8));
}

function isHeavyOrToxic(id: string) {
  if (TOXIC_IDS.has(id) || isActinoid(id)) return true;
  if (id.startsWith("element:")) return HEAVY_TOXIC_SYMBOLS.has(id.slice(8));
  const counts = records.get(id)?.counts ?? {};
  return Object.keys(counts).some((symbol) => HEAVY_TOXIC_SYMBOLS.has(symbol));
}

function classifyWasteStream(vessel: Vessel) {
  const keys = Object.keys(vessel.q);
  if (keys.some(isActinoid)) return "Radioactive / specialized actinide waste";
  if (keys.some(isAlkaliMetal)) return "Water-reactive alkali metal bin (under oil)";
  if (keys.some(isHeavyOrToxic)) return "Heavy metal / toxic aqueous or solid waste carboy";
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
    keys.some((id) =>
      id === "Cl" || id === "Br" || id === "I" || id === "element:Cl" || id === "element:Br" || id === "element:I",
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

function gaussianCurve(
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

export function analyzeWithInstrument(
  instrumentId: string,
  vessel: Vessel,
  allVessels: Vessel[],
  options: InstrumentOptions = {},
): InstrumentReport {
  const meta = findItemMeta(instrumentId);
  const entries = Object.entries(vessel.q);
  const totalMmol = entries.reduce((sum, [, amount]) => sum + amount, 0);
  const solidEntries = entries.filter(([id]) => isSolidPhase(id));
  const dissolvedEntries = entries.filter(([id]) => !isSolidPhase(id));
  const waterMl = effectiveWaterMl(vessel);
  const currentPh = ph(vessel);
  const eq = aqueous(vessel);

  const report = (
    metrics: InstrumentMetric[],
    rows: InstrumentRow[],
    notes: string[],
    plot?: InstrumentPlot,
    logSummary?: string,
  ): InstrumentReport => ({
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
  });

  const maskName = (id: string, label: string) =>
    vessel.mystery ? label : nameOf(id);

  if (instrumentId === "ms") {
    const mode = options.msMode ?? "ESI+";
    const peaks: { name: string; mz: number; amount: number; label: string }[] = [];
    let ionIdx = 1;

    for (const [id, amount] of entries) {
      const entry = records.get(id);
      if (!entry) continue;
      const charge = entry.charge ?? 0;
      const mono = monoisotopicMassOf(id);
      const displayName = maskName(id, `Ion ${ionIdx++}`);

      if (mode === "ESI+") {
        if (charge < 0) continue;
        const z = charge > 0 ? charge : 1;
        const mz = charge > 0 ? mono / z : mono + 1.007276;
        const tag = charge > 0 ? `${displayName} (z=+${charge})` : `${displayName} [M+H]⁺`;
        peaks.push({ name: tag, mz, amount, label: displayName });
      } else {
        if (charge > 0) continue;
        const z = charge < 0 ? Math.abs(charge) : 1;
        const mz = charge < 0 ? mono / z : Math.max(0.5, mono - 1.007276);
        const tag = charge < 0 ? `${displayName} (z=-${z})` : `${displayName} [M-H]⁻`;
        peaks.push({ name: tag, mz, amount, label: displayName });
      }

      // Add first-order M+2 isotope peak for Cl, Br, Cu, Ag.
      for (const [sym, iso] of Object.entries(M2_ISOTOPE_RATIO)) {
        const count = entry.counts[sym] ?? 0;
        if (count > 0) {
          const z = charge ? Math.abs(charge) : 1;
          const baseMz =
            charge !== 0
              ? mono / z
              : mode === "ESI+"
                ? mono + 1.007276
                : Math.max(0.5, mono - 1.007276);
          peaks.push({
            name: vessel.mystery ? `${displayName} [M+2]` : `${displayName} [M+2] (${iso.label})`,
            mz: baseMz + iso.delta / z,
            amount: amount * Math.min(1.5, iso.ratio * count),
            label: "M+2",
          });
          break;
        }
      }
    }

    if (waterMl > 0 && !peaks.length) {
      peaks.push({
        name: mode === "ESI+" ? "H₂O [M+H]⁺" : "OH⁻ (solvent)",
        mz: mode === "ESI+" ? 19.018 : 17.003,
        amount: 1,
        label: "H₂O",
      });
    }

    const maxAmount = Math.max(0, ...peaks.map((p) => p.amount));
    const sorted = peaks
      .map((p) => ({
        ...p,
        intensity: maxAmount ? (p.amount / maxAmount) * 100 : 0,
      }))
      .sort((a, b) => a.mz - b.mz);

    const rows: InstrumentRow[] = sorted.map((p) => ({
      name: p.name,
      detail: `m/z ${fmt(p.mz, 3)} · monoisotopic`,
      value: `${fmt(p.intensity, 1)}%`,
    }));
    const basePeak = [...sorted].sort((a, b) => b.intensity - a.intensity)[0];
    const maxMz = Math.max(100, ...sorted.map((p) => p.mz + 15));

    return report(
      [
        { label: "Mode", value: `LC-MS (${mode})` },
        { label: "Detected peaks", value: String(rows.length) },
        { label: "Base peak", value: basePeak ? `m/z ${fmt(basePeak.mz, 3)}` : "—" },
      ],
      rows.length
        ? rows
        : [
            {
              name: `No ${mode} ions`,
              detail: mode === "ESI+" ? "Switch to ESI− to inspect anions" : "Switch to ESI+ to inspect cations",
              value: "—",
            },
          ],
      [
        `Showing ${mode === "ESI+" ? "cations & [M+H]⁺" : "anions & [M−H]⁻"} using monoisotopic atomic masses with M+2 isotope clusters for Cl, Br, Cu, and Ag.`,
      ],
      sorted.length
        ? {
            kind: "sticks",
            xLabel: "m/z",
            yLabel: "Rel. %",
            xMin: 0,
            xMax: Math.ceil(maxMz / 10) * 10,
            yMin: 0,
            yMax: 108,
            points: sorted.map((p) => ({
              x: p.mz,
              y: p.intensity,
              label: p.intensity >= 30 ? fmt(p.mz, 1) : undefined,
            })),
          }
        : undefined,
    );
  }

  if (instrumentId === "nmr") {
    const nucleus = options.nmrNucleus ?? "1H";
    const sim = simulateNmrSpectrum(vessel, nucleus);
    return report(
      [
        { label: "Nucleus / field", value: nucleus === "1H" ? "¹H (400 MHz)" : "¹³C (100 MHz)" },
        { label: "Signals", value: String(sim.rows[0]?.value === "—" ? 0 : sim.rows.length) },
        { label: "Solvent", value: waterMl > 0 ? "D₂O lock" : vessel.ml > 0 ? "CDCl₃ ref" : "Solid" },
      ],
      sim.rows,
      [
        nucleus === "1H"
          ? "Simulated ¹H chemical shifts (δ ppm) with Pascal multiplet splitting (s, d, t, q, sept) at 400 MHz."
          : "Simulated ¹³C{¹H} decoupled singlet chemical shifts (δ ppm) at 100 MHz.",
      ],
      sim.plot,
    );
  }

  if (instrumentId === "hplc") {
    const totalDissolved = dissolvedEntries.reduce((sum, [, n]) => sum + n, 0);
    const chromPeaks: { name: string; tr: number; pct: number; mg: number; conc: number }[] = [];
    let hplcIdx = 1;
    for (const [id, amount] of dissolvedEntries) {
      const entry = records.get(id);
      const isCharged = (entry?.charge ?? 0) !== 0;
      const logP = ORGANIC_LOGP[id] ?? (id.startsWith("ref:") ? -0.5 : -4);
      const tr = isCharged ? 1.2 : 1.5 + Math.max(0, (logP + 3.5) * 1.6);
      const conc = vessel.ml ? amount / vessel.ml : 0;
      const mg = speciesMassGrams(id, amount) * 1000;
      const pct = totalDissolved ? (amount / totalDissolved) * 100 : 0;
      chromPeaks.push({ name: maskName(id, `Peak ${hplcIdx++}`), tr, pct, mg, conc });
    }
    chromPeaks.sort((a, b) => a.tr - b.tr);

    const rows = chromPeaks.map((p) => ({
      name: p.name,
      detail: `tR ${p.tr.toFixed(2)} min${p.tr <= 1.25 ? " (void t₀)" : ""} · ${fmt(p.conc)} mol/L`,
      value: `${fmt(p.pct, 1)} mol%`,
    }));

    const maxTr = Math.max(10, ...chromPeaks.map((p) => p.tr + 2));
    const plotPoints = gaussianCurve(
      0,
      maxTr,
      maxTr / 120,
      chromPeaks.map((p) => ({ center: p.tr, height: Math.max(2, p.pct), width: 0.22 })),
    );
    const peakY = Math.max(10, ...plotPoints.map((pt) => pt.y));

    return report(
      [
        { label: "Dissolved peaks", value: String(rows.length) },
        { label: "Sample volume", value: `${fmt(vessel.ml)} mL` },
        { label: "Column", value: "C18 RP (est. tR)" },
      ],
      rows,
      [
        "Reversed-phase C18 retention times are estimated from log P (unretained ions elute at void time t₀ = 1.2 min). Filter solids before injection.",
      ],
      chromPeaks.length
        ? {
            kind: "curve",
            xLabel: "Time (min)",
            yLabel: "Signal",
            xMin: 0,
            xMax: maxTr,
            yMin: 0,
            yMax: peakY * 1.15,
            points: plotPoints,
          }
        : undefined,
    );
  }

  if (instrumentId === "gc") {
    const gcPeaks: { name: string; tr: number; amount: number; bpText: string }[] = [];
    let gcIdx = 1;
    const rows = entries.map(([id, amount]) => {
      const entry = records.get(id);
      const isGas =
        id === "CO2" ||
        id === "H2" ||
        entry?.properties["Lab form"] === "Gas" ||
        entry?.properties["Form at 25 °C"] === "Gas";
      const prop = PURE_LIQUID_PROPS[id];
      const isVolatile = isGas || VOLATILE_ORGS.has(id) || Boolean(prop?.volatile);
      const bp = isGas ? -50 : prop?.bp ?? 110;
      const tr = isGas ? 1.1 : clamp(1.8 + (bp - 30) * 0.04, 1.8, 12);
      const displayName = maskName(id, `Peak ${gcIdx++}`);
      if (isVolatile) {
        gcPeaks.push({
          name: displayName,
          tr,
          amount,
          bpText: isGas ? "gas" : `bp ${bp} °C`,
        });
      }
      return {
        name: displayName,
        detail: isVolatile
          ? `${isGas ? "Gas" : `bp ${bp} °C`} · tR ≈ ${tr.toFixed(2)} min`
          : "Non-volatile · stays in liner",
        value: isVolatile ? `${fmt(amount)} mmol` : "N/A",
      };
    });
    if (vessel.gas > 0) {
      rows.unshift({
        name: "Vented gas (CO₂ / H₂)",
        detail: "Released gas · tR ≈ 1.0 min",
        value: `${fmt(vessel.gas)} mmol`,
      });
      gcPeaks.unshift({ name: "Gas", tr: 1.0, amount: vessel.gas, bpText: "gas" });
    }
    const maxTr = Math.max(10, ...gcPeaks.map((p) => p.tr + 2));
    const maxAmt = Math.max(1, ...gcPeaks.map((p) => p.amount));
    const plotPoints = gaussianCurve(
      0,
      maxTr,
      maxTr / 120,
      gcPeaks.map((p) => ({ center: p.tr, height: (p.amount / maxAmt) * 100, width: 0.2 })),
    );

    return report(
      [
        { label: "Volatile peaks", value: String(gcPeaks.length) },
        { label: "Total species", value: String(rows.length) },
        { label: "Carrier gas", value: "He (schematic)" },
      ],
      rows,
      [
        "GC retention order is estimated from boiling point. Ionic salts and non-volatile solids remain in the inlet liner.",
      ],
      gcPeaks.length
        ? {
            kind: "curve",
            xLabel: "Time (min)",
            yLabel: "FID %",
            xMin: 0,
            xMax: maxTr,
            yMin: 0,
            yMax: 112,
            points: plotPoints,
          }
        : undefined,
    );
  }

  if (instrumentId === "ftir") {
    const bands: InstrumentRow[] = [];
    const dips: { center: number; height: number; width: number }[] = [];
    const addBand = (
      name: string,
      detail: string,
      value: string,
      center: number,
      depth: number,
      width: number,
    ) => {
      bands.push({ name, detail, value });
      dips.push({ center, height: depth, width });
    };

    const keys = Object.keys(vessel.q);
    if (
      waterMl > 0 ||
      vessel.q.OH ||
      vessel.q["Cu(OH)₂_s"] ||
      vessel.q["Fe(OH)₃_s"] ||
      vessel.q["Zn(OH)4"] ||
      vessel.q["ref:C2H5OH"] ||
      vessel.q["ref:CH3OH"] ||
      vessel.q["ref:C3H8O"] ||
      vessel.q["ref:C3H8O3"] ||
      vessel.q["ref:C6H12O6"] ||
      vessel.q["ref:C12H22O11"] ||
      vessel.q["ref:C7H6O3"] ||
      vessel.q["ref:C7H6O2"]
    ) {
      addBand("O–H stretch", "Water / hydroxide / alcohol", "3200–3600 cm⁻¹", 3400, 72, 160);
    }
    if (
      vessel.q.HAc ||
      vessel.q.Ac ||
      keys.some((id) =>
        [
          "ref:C3H6O", "ref:C9H8O4", "ref:C8H10N4O2", "ref:C6H8O7",
          "ref:C2H2O4", "ref:C3H6O3", "ref:CH4N2O",
          "ref:CH3COOC2H5", "ref:C7H6O3", "ref:C4H6O3", "ref:C7H6O2", "ref:C2H4O",
          "Benzoate", "Salicylate",
        ].includes(id),
      )
    ) {
      addBand("C=O stretch", "Carbonyl / acid / ester / amide", "1680–1750 cm⁻¹", 1715, 78, 38);
    }
    if (
      keys.some((id) =>
        ["ref:C6H6", "ref:C9H8O4", "ref:C8H11N", "ref:C8H10N4O2", "ref:C7H6O3", "ref:C7H6O2", "Benzoate", "Salicylate"].includes(id),
      )
    ) {
      addBand("Aromatic C=C stretch", "Conjugated / phenyl ring", "1450–1600 cm⁻¹", 1525, 48, 42);
    }
    if (vessel.q.CO3 || vessel.q.HCO3 || keys.some((id) => id.includes("CO₃"))) {
      addBand("CO₃²⁻ asymmetric stretch", "Carbonate / bicarbonate ion", "1400–1500 cm⁻¹", 1450, 62, 48);
    }
    if (vessel.q.SO4 || keys.some((id) => id.includes("SO₄") || id === "ref:Na2SO3" || id === "ref:SO2")) {
      addBand("S=O stretch", "Sulfate / sulfite ion", "1050–1150 cm⁻¹", 1100, 68, 45);
    }
    if (keys.some((id) => id.includes("PO4") || id === "ref:H3PO4")) {
      addBand("P=O / P–O stretch", "Phosphate / phosphoric acid", "1150–1300 cm⁻¹", 1210, 60, 50);
    }
    if (vessel.q.NO3 || vessel.q["ref:NO2"]) {
      addBand("N–O asymmetric stretch", "Nitrate / nitrogen oxide", "1340–1410 cm⁻¹", 1375, 65, 38);
    }
    if (vessel.q["ref:NH3"] || vessel.q.NH4 || vessel.q["Cu(NH3)4"] || vessel.q["ref:C8H10N4O2"] || vessel.q["ref:C8H11N"] || vessel.q["ref:CH4N2O"]) {
      addBand("N–H / C–N band", "Amine / ammonia / ammonium / amide", "3250–3450 cm⁻¹", 3320, 55, 80);
    }
    if (entries.some(([id]) => (records.get(id)?.counts.C ?? 0) > 0 && (records.get(id)?.counts.H ?? 0) > 0)) {
      addBand("C–H stretch", "Aliphatic / aromatic hydrocarbon", "2850–3100 cm⁻¹", 2960, 56, 70);
    }
    if (!bands.length) {
      bands.push({
        name: "No characteristic bands",
        detail: "Add aqueous or organic compounds",
        value: "—",
      });
    }

    const irPoints: InstrumentPlotPoint[] = [];
    for (let wn = 4000; wn >= 400; wn -= 20) {
      let drop = 0;
      for (const dip of dips) {
        const z = (wn - dip.center) / dip.width;
        drop += dip.height * Math.exp(-0.5 * z * z);
      }
      irPoints.push({ x: wn, y: Math.max(4, Math.min(98, 98 - drop)) });
    }

    return report(
      [
        { label: "Active bands", value: String(dips.length) },
        { label: "Range", value: "400–4000 cm⁻¹" },
        { label: "Mode", value: "ATR-FTIR (%T)" },
      ],
      bands,
      [
        "Band positions are characteristic functional-group ranges. Use ChemGraph → Structure for exact SMILES functional-group matching via ChemMCP.",
      ],
      {
        kind: "curve",
        xLabel: "Wavenumber (cm⁻¹)",
        yLabel: "%T",
        xMin: 400,
        xMax: 4000,
        yMin: 0,
        yMax: 105,
        reverseX: true,
        points: irPoints,
      },
    );
  }

  if (instrumentId === "uvvis") {
    const chromophores: { id: string; label: string; lambda: number; epsilon: number; width: number; active: boolean }[] = [
      { id: "MnO4", label: "MnO₄⁻ (purple)", lambda: 525, epsilon: 2400, width: 28, active: Boolean(vessel.q.MnO4) },
      { id: "Cu(NH3)4", label: "[Cu(NH₃)₄]²⁺ (royal blue)", lambda: 610, epsilon: 58, width: 45, active: Boolean(vessel.q["Cu(NH3)4"]) },
      { id: "Cu", label: "Cu²⁺ (blue)", lambda: 810, epsilon: 12, width: 55, active: Boolean(vessel.q.Cu) },
      { id: "Fe3", label: "Fe³⁺ (yellow-orange)", lambda: 370, epsilon: 180, width: 32, active: Boolean(vessel.q.Fe3) },
      { id: "Fe", label: "Fe²⁺ (pale green)", lambda: 880, epsilon: 2, width: 50, active: Boolean(vessel.q.Fe) },
      { id: "PhPh", label: "Phenolphthalein (basic)", lambda: 553, epsilon: 26000, width: 22, active: Boolean(vessel.q.PhPh && (currentPh ?? 7) > G.windows.PhPh[0]) },
      { id: "BTB", label: "Bromothymol blue", lambda: (currentPh ?? 7) > G.windows.BTB[1] ? 616 : 430, epsilon: 18000, width: 26, active: Boolean(vessel.q.BTB) },
      { id: "MO", label: "Methyl orange", lambda: (currentPh ?? 7) < G.windows.MO[0] ? 507 : 464, epsilon: 21000, width: 24, active: Boolean(vessel.q.MO) },
      { id: "ref:C6H6", label: "Benzene (π→π*)", lambda: 254, epsilon: 204, width: 14, active: Boolean(vessel.q["ref:C6H6"]) },
      { id: "ref:C8H10N4O2", label: "Caffeine (UV)", lambda: 273, epsilon: 9700, width: 16, active: Boolean(vessel.q["ref:C8H10N4O2"]) },
      { id: "ref:C9H8O4", label: "Aspirin (UV)", lambda: 275, epsilon: 1200, width: 16, active: Boolean(vessel.q["ref:C9H8O4"]) },
      { id: "ref:C7H6O3", label: "Salicylic acid (UV)", lambda: 303, epsilon: 3600, width: 18, active: Boolean(vessel.q["ref:C7H6O3"]) },
      { id: "ref:C7H6O2", label: "Benzoic acid (UV)", lambda: 228, epsilon: 11000, width: 14, active: Boolean(vessel.q["ref:C7H6O2"]) },
      { id: "ref:C3H6O", label: "Acetone (n→π*)", lambda: 280, epsilon: 15, width: 18, active: Boolean(vessel.q["ref:C3H6O"]) },
      { id: "ref:C2H4O", label: "Acetaldehyde (n→π*)", lambda: 290, epsilon: 15, width: 18, active: Boolean(vessel.q["ref:C2H4O"]) },
      { id: "ref:C8H11N", label: "Phenethylamine (UV)", lambda: 258, epsilon: 200, width: 14, active: Boolean(vessel.q["ref:C8H11N"]) },
      { id: "NO3", label: "NO₃⁻ (UV)", lambda: 302, epsilon: 7.2, width: 18, active: Boolean(vessel.q.NO3) },
      { id: "I", label: "I⁻ (charge-transfer UV)", lambda: 226, epsilon: 13000, width: 14, active: Boolean(vessel.q.I) },
    ];

    const activePeaks =
      vessel.ml > 0
        ? chromophores
            .filter((c) => c.active)
            .map((c) => {
              const molarity = (vessel.q[c.id] || 0) / vessel.ml;
              const absorbance = c.epsilon * molarity;
              const saturated = absorbance > 3;
              const capped = Math.min(3, absorbance);
              const transmittance = 100 * 10 ** -capped;
              return { ...c, absorbance, saturated, capped, transmittance };
            })
        : [];

    const hasSaturation = activePeaks.some((p) => p.saturated);
    const rows: InstrumentRow[] = activePeaks.map((c, index) => ({
      name: vessel.mystery ? `Absorbance band ${index + 1}` : c.label,
      detail: vessel.mystery
        ? `λ_max ${c.lambda} nm`
        : `λ_max ${c.lambda} nm · ε ≈ ${c.epsilon} M⁻¹cm⁻¹`,
      value: c.saturated
        ? `> 3.000 (saturated)`
        : `A = ${fmt(c.absorbance, 3)} (${fmt(c.transmittance, 1)}% T)`,
    }));

    const peak = [...activePeaks].sort((a, b) => b.absorbance - a.absorbance)[0];
    const plotPoints = gaussianCurve(
      200,
      900,
      5,
      activePeaks.map((c) => ({ center: c.lambda, height: c.capped, width: c.width })),
    );
    const maxY = Math.max(0.5, Math.min(3.3, ...plotPoints.map((pt) => pt.y)));

    return report(
      [
        { label: "Active peaks", value: String(activePeaks.length) },
        { label: "Strongest λ_max", value: peak ? `${peak.lambda} nm` : "—" },
        { label: "Detector", value: hasSaturation ? "Saturated (dilute)" : "b = 1.0 cm" },
      ],
      rows.length
        ? rows
        : [
            {
              name: "Optical baseline",
              detail: "No UV-Vis absorbing ions, complexes, or organics detected",
              value: "A ≈ 0.000",
            },
          ],
      [
        hasSaturation
          ? "Absorbance exceeds detector linearity (A > 3.0). Dilute the sample before quantitative Beer-Lambert analysis."
          : "Absorbance uses Beer-Lambert law (A = ε·b·c) with approximate 1 cm cuvette extinction coefficients.",
      ],
      {
        kind: "curve",
        xLabel: "Wavelength (nm)",
        yLabel: "Abs",
        xMin: 200,
        xMax: 900,
        yMin: 0,
        yMax: maxY * 1.12,
        points: plotPoints,
      },
    );
  }

  if (instrumentId === "xrd") {
    const rows = solidEntries.map(([id, amount], index) => {
      const entry = records.get(id);
      const grams = speciesMassGrams(id, amount);
      const ksp = entry?.properties.Ksp;
      const lattice = entry?.properties.Bonding || entry?.properties.Class || entry?.kind || "Crystalline solid";
      return {
        name: maskName(id, `Crystalline phase ${index + 1}`),
        detail: vessel.mystery ? lattice : `${lattice}${ksp ? ` · Ksp = ${ksp}` : ""}`,
        value: `${fmt(grams)} g`,
      };
    });
    const totalSolidGrams = solidEntries.reduce(
      (sum, [id, amount]) => sum + speciesMassGrams(id, amount),
      0,
    );
    return report(
      [
        { label: "Solid phases", value: String(solidEntries.length) },
        { label: "Solid mass", value: `${fmt(totalSolidGrams)} g` },
        { label: "Radiation", value: "Cu Kα (1.54 Å ref)" },
      ],
      rows.length
        ? rows
        : [
            {
              name: "No crystalline phase",
              detail: "Add a solid, precipitate, or evaporate solvent to crystallise",
              value: "0 g",
            },
          ],
      [
        "Lists solid crystalline phases present in the vessel. Powder diffraction 2θ peak angles are not simulated.",
      ],
    );
  }

  if (instrumentId === "tga-dsc") {
    const liquidMass = entries.reduce((sum, [id, n]) => {
      return PURE_LIQUID_PROPS[id] ? sum + speciesMassGrams(id, n) : sum;
    }, 0);
    const solventMass = waterMl + liquidMass;
    const solidMass = solidEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const soluteMass = dissolvedEntries.reduce((sum, [id, n]) => {
      return PURE_LIQUID_PROPS[id] ? sum : sum + speciesMassGrams(id, n);
    }, 0);
    const totalMass = solventMass + solidMass + soluteMass;
    const recordedHeat = (vessel.steps || []).reduce((sum, step) => sum + step.heat, 0);

    const boilEvents = entries
      .filter(([id]) => PURE_LIQUID_PROPS[id])
      .map(([id, n]) => ({
        name: `${nameOf(id)} evaporation`,
        detail: `Boiling point ≈ ${PURE_LIQUID_PROPS[id].bp} °C`,
        value: `${fmt(speciesMassGrams(id, n))} g`,
        bp: PURE_LIQUID_PROPS[id].bp,
      }))
      .sort((a, b) => a.bp - b.bp);

    const rows: InstrumentRow[] = [
      {
        name: "Current bath temperature",
        detail: vessel.frozen ? "Ice / solid state" : "Liquid / ambient state",
        value: `${vessel.temp.toFixed(1)} °C`,
      },
      ...boilEvents.map(({ name, detail, value }) => ({ name, detail, value })),
      ...(waterMl > 0
        ? [
            {
              name: "Water mass loss (100 °C)",
              detail: "Aqueous solvent phase transition",
              value: totalMass ? `${fmt((waterMl / totalMass) * 100, 1)} wt%` : "0 wt%",
            },
          ]
        : []),
      {
        name: "Recorded reaction enthalpy (ΔH)",
        detail: "From last evaluated step(s)",
        value: `${fmt(recordedHeat, 2)} J`,
      },
      {
        name: "Residual dry mass",
        detail: "Non-volatile solutes + solids",
        value: `${fmt(solidMass + soluteMass)} g`,
      },
    ];
    return report(
      [
        { label: "Total mass", value: `${fmt(totalMass)} g` },
        { label: "Liquid wt%", value: totalMass ? `${fmt((solventMass / totalMass) * 100, 1)}%` : "0%" },
        { label: "ΔH recorded", value: `${fmt(recordedHeat, 1)} J` },
      ],
      rows,
      [
        "Uses true pure-liquid densities and effective water mass (1.000 g/mL) without double-counting organic solvents.",
      ],
    );
  }

  if (instrumentId === "aas-icpms") {
    const rows = entries
      .filter(([id]) => isMetalSpecies(id))
      .map(([id, amount], idx) => {
        const grams = speciesMassGrams(id, amount);
        const mg = grams * 1000;
        const ppm = vessel.ml > 0 ? mg / (vessel.ml / 1000) : 0;
        const ppb = ppm * 1000;
        return {
          name: maskName(id, `Metal analyte ${idx + 1}`),
          detail:
            vessel.ml > 0 && !isSolidPhase(id)
              ? `${fmt(ppm, 2)} mg/L (ppm) · ${fmt(ppb, 1)} ppb`
              : "Solid / metallic phase (digest before ICP-MS)",
          value: `${fmt(mg, 3)} mg`,
        };
      });
    return report(
      [
        { label: "Metals detected", value: String(rows.length) },
        { label: "Sample matrix", value: waterMl > 0 ? `${fmt(waterMl)} mL aq.` : vessel.ml > 0 ? "Organic" : "Solid" },
        { label: "Mode", value: "ICP-MS / AAS" },
      ],
      rows.length
        ? rows
        : [
            {
              name: "No metal analytes",
              detail: "Add metal salts or elements to measure ppm/ppb",
              value: "ND",
            },
          ],
      [
        "Reported ppm/ppb values reflect exact analytical totals in the virtual vessel (mg/L).",
      ],
    );
  }

  if (instrumentId === "melting-polarimeter") {
    let totalRotation = 0;
    const rows = entries.map(([id, amount], idx) => {
      const entry = records.get(id);
      const mp = entry?.properties["Melting point"] || entry?.properties["Form at 25 °C"] || "See ChemGraph";
      const alphaD = SPECIFIC_ROTATION[id];
      let value = "Achiral / N/A";
      if (alphaD !== undefined && vessel.ml > 0) {
        const concGperMl = speciesMassGrams(id, amount) / vessel.ml;
        const alpha = alphaD * 1.0 * concGperMl;
        totalRotation += alpha;
        value = `${alpha >= 0 ? "+" : ""}${alpha.toFixed(3)}°`;
      } else if (alphaD !== undefined) {
        value = `[α]D ${alphaD > 0 ? "+" : ""}${alphaD}°`;
      }
      return {
        name: maskName(id, `Component ${idx + 1}`),
        detail: `State/MP: ${mp}`,
        value,
      };
    });
    if (waterMl > 0) {
      rows.unshift({
        name: "H₂O (solvent)",
        detail: "Melting point: 0 °C at 1 atm",
        value: "Achiral",
      });
    }
    const mixedSolids = solidEntries.length > 1;
    return report(
      [
        { label: "Components", value: String(rows.length) },
        { label: "Observed α (1 dm)", value: `${totalRotation >= 0 ? "+" : ""}${totalRotation.toFixed(3)}°` },
        { label: "Purity cue", value: mixedSolids ? "Broadened MP" : "Single / pure" },
      ],
      rows,
      [
        mixedSolids
          ? "Multiple solid phases detected — real mixtures exhibit melting-point depression and a broadened melt range."
          : "Optical rotation uses Biot's law (α = [α]D²⁰ · l · c) with l = 1.0 dm at 589 nm Na D-line.",
      ],
    );
  }

  if (instrumentId === "balance") {
    const solventG = waterMl;
    const pureLiquidG = entries.reduce((sum, [id, n]) => {
      return PURE_LIQUID_PROPS[id] ? sum + speciesMassGrams(id, n) : sum;
    }, 0);
    const dissolvedG = dissolvedEntries.reduce((sum, [id, n]) => {
      return PURE_LIQUID_PROPS[id] ? sum : sum + speciesMassGrams(id, n);
    }, 0);
    const solidG = solidEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const totalG = solventG + pureLiquidG + dissolvedG + solidG;
    const rows: InstrumentRow[] = [
      ...(waterMl > 0
        ? [
            {
              name: "Water solvent (H₂O)",
              detail: `${fmt(waterMl)} mL at 1.000 g/mL`,
              value: `${solventG.toFixed(4)} g`,
            },
          ]
        : []),
      ...(pureLiquidG > 0
        ? [
            {
              name: "Pure organic / other liquids",
              detail: "Exact molar mass × density",
              value: `${pureLiquidG.toFixed(4)} g`,
            },
          ]
        : []),
      {
        name: "Dissolved solutes",
        detail: `${dissolvedEntries.filter(([id]) => !PURE_LIQUID_PROPS[id]).length} species`,
        value: `${(dissolvedG * 1000).toFixed(2)} mg`,
      },
      {
        name: "Undissolved solids",
        detail: `${solidEntries.length} solid phase(s)`,
        value: `${(solidG * 1000).toFixed(2)} mg`,
      },
      ...(vessel.mystery
        ? []
        : entries.map(([id, amount]) => {
            const g = speciesMassGrams(id, amount);
            return {
              name: `  · ${nameOf(id)}`,
              detail: `${fmt(amount)} mmol`,
              value: g < 0.001 ? `${(g * 1e6).toFixed(1)} µg` : `${(g * 1000).toFixed(2)} mg`,
            };
          })),
    ];
    return report(
      [
        { label: "Total mass", value: `${totalG.toFixed(4)} g` },
        { label: "Dry mass", value: `${((dissolvedG + solidG) * 1000).toFixed(2)} mg` },
        { label: "Readability", value: "0.1 mg / 1 µg" },
      ],
      rows,
      ["Analytical mass uses exact pure-liquid densities and excludes vessel tare weight."],
    );
  }

  if (instrumentId === "ph-conductivity") {
    let ionicStrength = eq?.ionicStrength ?? 0;
    let conductivityMsCm = 0;
    if (eq && eq.waterMl > 0) {
      // Sum equilibrated acid/base species once (no double-counting of H⁺ or OH⁻).
      conductivityMsCm +=
        IONIC_CONDUCTIVITY.H * eq.hydrogen +
        IONIC_CONDUCTIVITY.OH * eq.hydroxide +
        IONIC_CONDUCTIVITY.NH4 * eq.ammonium +
        IONIC_CONDUCTIVITY.Ac * eq.acetate +
        IONIC_CONDUCTIVITY.HCO3 * eq.bicarbonate +
        IONIC_CONDUCTIVITY.CO3 * eq.carbonate;

      for (const [id, amount] of dissolvedEntries) {
        if (SKIP_EQUILIBRATED_IONS.has(id) || PURE_LIQUID_PROPS[id]) continue;
        const molarity = amount / eq.waterMl;
        conductivityMsCm += (IONIC_CONDUCTIVITY[id] ?? 0) * molarity;
      }
    }
    const rows: InstrumentRow[] = [
      {
        name: "Ideal pH (−log₁₀[H⁺])",
        detail: eq ? `Neutral pH at ${vessel.temp.toFixed(1)} °C is ${eq.neutral.toFixed(2)}` : "No aqueous phase",
        value: currentPh !== null ? currentPh.toFixed(2) : "—",
      },
      {
        name: "Activity pH (Davies)",
        detail: eq ? `−log₁₀(γ₁·[H⁺]) · γ₁=${eq.gamma1.toFixed(3)}, γ₂=${eq.gamma2.toFixed(3)}` : "No aqueous phase",
        value: eq ? eq.activityPh.toFixed(2) : "—",
      },
      {
        name: "[H⁺] / [OH⁻]",
        detail: "Equilibrated molarities",
        value: eq ? `${fmt(eq.hydrogen)} / ${fmt(eq.hydroxide)} M` : "—",
      },
      {
        name: "Ionic strength (I)",
        detail: "½ Σ cᵢ·zᵢ² (no double-counting)",
        value: `${fmt(ionicStrength)} mol/L`,
      },
      {
        name: "Estimated conductivity (κ)",
        detail: "Ideal dilute limiting molar conductivity sum",
        value: `${fmt(conductivityMsCm, 3)} mS/cm`,
      },
    ];
    return report(
      [
        { label: "pH (ideal)", value: currentPh !== null ? currentPh.toFixed(2) : "—" },
        { label: "pH (Davies)", value: eq ? eq.activityPh.toFixed(2) : "—" },
        { label: "Conductivity", value: `${fmt(conductivityMsCm, 2)} mS/cm` },
      ],
      rows,
      [
        "Uses equilibrated [H⁺], [OH⁻], [NH₄⁺], [Ac⁻], [HCO₃⁻], and [CO₃²⁻] once without double-counting, plus Davies activity coefficients (I ≤ 0.5 M).",
      ],
    );
  }

  if (instrumentId === "rotavap") {
    return report(
      [
        { label: "Liquid volume", value: `${fmt(vessel.ml)} mL` },
        { label: "Solute species", value: String(totalMmol > 0 ? entries.length : 0) },
        { label: "Vacuum state", value: vessel.frozen ? "Frozen" : "Ready" },
      ],
      entries.map(([id, amount], index) => ({
        name: maskName(id, `Component ${index + 1}`),
        detail: vessel.mystery
          ? isSolidPhase(id)
            ? "Solid phase"
            : PURE_LIQUID_PROPS[id]?.volatile
              ? "Volatile liquid component"
              : "Dissolved / non-volatile component"
          : PURE_LIQUID_PROPS[id]?.volatile
            ? `Volatile (bp ${PURE_LIQUID_PROPS[id].bp} °C) — evaporates first`
            : isSolidPhase(id)
              ? "Solid phase"
              : "Non-volatile — concentrates as solvent leaves",
        value: `${fmt(amount)} mmol`,
      })),
      [
        "Evaporating removes volatile organic solvents in ascending boiling-point order before water, strips dissolved gases, and recalculates Q vs Ksp(T).",
      ],
    );
  }

  if (instrumentId === "lyophilizer") {
    return report(
      [
        { label: "Solvent to sublimate", value: `${fmt(vessel.ml)} mL` },
        { label: "Non-volatile species", value: String(entries.filter(([id]) => !PURE_LIQUID_PROPS[id]?.volatile).length) },
        { label: "Current temp.", value: `${vessel.temp.toFixed(1)} °C` },
      ],
      entries.map(([id, amount], index) => ({
        name: maskName(id, `Component ${index + 1}`),
        detail: PURE_LIQUID_PROPS[id]?.volatile ? "Removed by vacuum sublimation" : "Retained in dry cake",
        value: `${fmt(amount)} mmol`,
      })),
      [
        "Sublimation removes water, volatile organic solvents, and dissolved gases while conserving non-volatile solutes and solids.",
      ],
    );
  }

  if (instrumentId === "sps") {
    return report(
      [
        { label: "Selected vessel", value: vessel.label },
        { label: "Free space", value: `${fmt(vessel.cap - vessel.ml)} mL` },
        { label: "Solvent quality", value: "Dry & degassed" },
      ],
      [
        { name: "Ethanol (C₂H₅OH)", detail: "ρ = 0.789 g/mL · bp 78.4 °C", value: "25 mL disp." },
        { name: "Methanol (CH₃OH)", detail: "ρ = 0.792 g/mL · bp 64.7 °C", value: "25 mL disp." },
        { name: "Acetone (C₃H₆O)", detail: "ρ = 0.784 g/mL · bp 56.1 °C", value: "25 mL disp." },
        { name: "Benzene (C₆H₆)", detail: "ρ = 0.876 g/mL · immiscible", value: "25 mL disp." },
      ],
      ["Choose a dry, degassed organic solvent below to dispense with true molar density into the selected vessel."],
    );
  }

  if (instrumentId === "tlc") {
    const tlcRows = entries.map(([id], idx) => {
      const charge = records.get(id)?.charge ?? 0;
      const logP = ORGANIC_LOGP[id] ?? (id.startsWith("ref:") ? -0.5 : -4);
      const rf = charge !== 0 || isSolidPhase(id) ? 0.0 : clamp(0.45 + logP * 0.14, 0.05, 0.92);
      return {
        name: maskName(id, `Spot ${idx + 1}`),
        detail: rf === 0 ? "Stays at baseline (polar/ionic/solid)" : `Normal-phase silica (log P ≈ ${logP.toFixed(2)})`,
        value: `Rf ≈ ${rf.toFixed(2)}`,
      };
    });
    return report(
      [
        { label: "Vessel", value: vessel.label },
        { label: "Spots", value: String(tlcRows.length) },
        { label: "Stationary", value: "Silica gel (est.)" },
      ],
      tlcRows.length ? tlcRows : [{ name: "Empty plate", detail: "Add organic compounds to estimate Rf", value: "—" }],
      ["Normal-phase TLC Rf values are estimated qualitatively from molecular polarity (log P)."],
    );
  }

  if (
    instrumentId === "schlenk-line" ||
    instrumentId === "glovebox" ||
    instrumentId === "autoclave" ||
    instrumentId === "desiccator" ||
    instrumentId === "retort-stand"
  ) {
    const notesMap: Record<string, string[]> = {
      "schlenk-line": [
        "Cycle between vacuum and dry inert gas (N₂ or Ar) to keep air- and moisture-sensitive reagents oxygen-free.",
      ],
      glovebox: [
        "Maintains O₂ and H₂O below 1 ppm for handling pyrophoric metals, organometallics, and hygroscopic salts.",
      ],
      autoclave: [
        "Pressurised hydrothermal reactor supports heating up to 150 °C (preset button sets 120 °C under autogenous pressure).",
      ],
      desiccator: [
        "Airtight chamber over silica gel / CaCl₂ protects dried solids and crucibles from absorbing atmospheric moisture.",
      ],
      "retort-stand": [
        "Use clamps and bossheads to secure round-bottom flasks, condensers, separatory funnels, and burettes during experiments.",
      ],
    };
    const rows: InstrumentRow[] = entries.length
      ? entries.map(([id, amount], index) => ({
          name: maskName(id, `Component ${index + 1}`),
          detail: isSolidPhase(id) ? "Solid" : "Liquid/dissolved",
          value: `${fmt(amount)} mmol`,
        }))
      : [
          {
            name: vessel.ml > 0 ? "Water (H₂O)" : "Empty vessel",
            detail: vessel.ml > 0 ? "Pure liquid solvent" : "Ready for sample",
            value: `${fmt(vessel.ml)} mL`,
          },
        ];
    return report(
      [
        { label: "Vessel", value: vessel.label },
        { label: "Atmosphere", value: vessel.atmosphere === "air" ? "Air" : vessel.atmosphere },
        { label: "Temp.", value: `${vessel.temp.toFixed(1)} °C` },
      ],
      rows,
      notesMap[instrumentId],
    );
  }

  // Category 7: Safety & Storage Equipment — scans ALL vessels on the bench.
  const allKeys = new Set(allVessels.flatMap((v) => Object.keys(v.q)));
  const hasFlammable = [...allKeys].some((id) => FLAMMABLE_IDS.has(id) || isAlkaliMetal(id));
  const hasCorrosive = [...allKeys].some((id) => CORROSIVE_IDS.has(id) || isHalogenElement(id));
  const hasToxic = [...allKeys].some((id) => isHeavyOrToxic(id) || isHalogenElement(id));
  const hasActinoid = [...allKeys].some(isActinoid);
  const hasAlkali = [...allKeys].some(isAlkaliMetal);
  const hasOxidizer = [...allKeys].some((id) => OXIDIZER_IDS.has(id) || isHalogenElement(id));
  const hasGas =
    allVessels.some((v) => v.gas > 0) ||
    [...allKeys].some((id) => records.get(id)?.properties["Lab form"] === "Gas" || id === "H2");

  if (instrumentId === "fume-hood") {
    return report(
      [
        { label: "Volatile / gas risk", value: hasGas || hasFlammable || hasCorrosive || hasActinoid ? "High — keep sash low" : "Low" },
        { label: "Active vessels", value: String(allVessels.length) },
        { label: "Face velocity", value: "0.5 m/s (ref)" },
      ],
      allVessels.map((v) => {
        const volatile =
          v.gas > 0 ||
          Object.keys(v.q).some(
            (id) =>
              FLAMMABLE_IDS.has(id) ||
              VOLATILE_ORGS.has(id) ||
              isHalogenElement(id) ||
              isActinoid(id) ||
              isAlkaliMetal(id) ||
              records.get(id)?.properties["Lab form"] === "Gas",
          );
        return {
          name: v.label,
          detail: volatile ? "Contains volatile, gas, halogen, or reactive reagent" : "Non-volatile aqueous/solid",
          value: volatile ? "Use hood" : "Standard",
        };
      }),
      ["Always conduct acid–carbonate, volatile organic, halogen, alkali metal, and toxic gas operations inside a certified chemical fume hood."],
    );
  }

  if (instrumentId === "safety-cabinets") {
    return report(
      [
        { label: "Flammables / alkali", value: hasFlammable ? "Required" : "None" },
        { label: "Corrosives", value: hasCorrosive ? "Acid/base cabinet" : "None" },
        { label: "Toxics / rad", value: hasActinoid ? "Radioactive!" : hasToxic ? "Toxic cabinet" : "None" },
      ],
      [
        { name: "Flammables cabinet (yellow)", detail: hasAlkali ? "Water-reactive alkali metals (under oil) + solvents" : "Alcohols, acetone, benzene, gases", value: hasFlammable ? "Required" : "Standby" },
        { name: "Corrosives cabinet (blue/white)", detail: "Mineral acids, bases, ammonia, halogens", value: hasCorrosive ? "Required" : "Standby" },
        { name: "Oxidizers cabinet", detail: "Permanganate, nitrates, peroxides, halogens", value: hasOxidizer ? "Segregate!" : "Standby" },
        { name: "Toxics / heavy metals cabinet", detail: hasActinoid ? "Actinides require licensed radiation storage" : "Pb, Hg, Cd, As, Ba, Ag, Cu, Zn compounds", value: hasToxic ? "Required" : "Standby" },
      ],
      ["Never store oxidisers with flammable organics, strong acids with bases, or alkali metals near water."],
    );
  }

  if (instrumentId === "explosion-fridge") {
    return report(
      [
        { label: "Target vessel", value: vessel.label },
        { label: "Current temp.", value: `${vessel.temp.toFixed(1)} °C` },
        { label: "Storage rating", value: "Spark-free (4 °C)" },
      ],
      allVessels.map((v) => ({
        name: v.label,
        detail: Object.keys(v.q).some((id) => FLAMMABLE_IDS.has(id))
          ? "Volatile/flammable — requires spark-free unit"
          : "Standard aqueous/solid",
        value: `${v.temp.toFixed(1)} °C`,
      })),
      ["Explosion-proof refrigerators remove internal ignition sources so volatile organic vapours cannot ignite."],
    );
  }

  if (instrumentId === "emergency") {
    return report(
      [
        { label: "Primary fire class", value: hasAlkali ? "Class D (dry sand/NaCl)" : hasFlammable ? "Class B (CO₂ / Dry)" : "Class A / B / C" },
        { label: "Metal / rad risk", value: hasActinoid ? "Radiation protocol" : hasAlkali ? "Water-reactive!" : "Standard" },
        { label: "Corrosive spill kit", value: hasCorrosive ? "Keep ready" : "Standby" },
      ],
      [
        { name: "Safety shower & eyewash", detail: "Flush splashes for 15 minutes immediately", value: "Ready" },
        { name: "Class B/C fire extinguisher", detail: "Flammable liquids & electrical fires", value: hasFlammable ? "Priority" : "Ready" },
        { name: "Class D extinguisher", detail: "Combustible / alkali metals (Li, Na, K, Mg, Zn)", value: hasAlkali ? "Priority!" : "Ready" },
        { name: "Fire blanket & chemical spill kit", detail: hasActinoid ? "Use HEPA / radiological containment" : "Neutralisers & absorbent pads", value: "Ready" },
      ],
      ["Simulation only. In a real laboratory, know emergency exits, pull stations, and SDS sheets before starting."],
    );
  }

  if (instrumentId === "ppe") {
    return report(
      [
        { label: "Minimum kit", value: "Coat + Goggles + Gloves" },
        { label: "Face shield / hood", value: hasCorrosive || hasGas || hasAlkali ? "Recommended" : "Optional" },
        { label: "Respirator / rad", value: hasActinoid ? "Rad/ALARA" : hasGas || hasToxic ? "Check exposure" : "Standard" },
      ],
      [
        { name: "Chemical splash goggles", detail: "Mandatory for all wet chemistry", value: "Required" },
        { name: "Lab coat (flame-resistant if flammables)", detail: "Full sleeve coverage", value: hasFlammable ? "FR Recommended" : "Required" },
        { name: "Nitrile / neoprene gloves", detail: "Inspect for pinholes; change on splash", value: hasCorrosive || hasToxic ? "Heavy nitrile" : "Required" },
        { name: "Face shield & respirator", detail: "Corrosives, halogens, toxic vapours & fine powders", value: hasCorrosive || hasToxic ? "Recommended" : "Standby" },
      ],
      ["PPE is the last line of defence after fume hoods, substitution, and proper engineering controls."],
    );
  }

  // waste
  const wasteRows = allVessels.map((v) => ({
    name: v.label,
    detail: classifyWasteStream(v),
    value: `${fmt(v.ml)} mL`,
  }));
  const selectedStream = classifyWasteStream(vessel);
  return report(
    [
      { label: "Selected vessel", value: vessel.label },
      { label: "Volume", value: `${fmt(vessel.ml)} mL` },
      { label: "Waste stream", value: selectedStream.split(" ")[0] + "…" },
    ],
    wasteRows,
    [
      `Recommended container for ${vessel.label}: ${selectedStream}.`,
      "Always label waste carboys with full chemical names, concentrations, and hazard class; never mix halogenated and non-halogenated organics.",
    ],
  );
}

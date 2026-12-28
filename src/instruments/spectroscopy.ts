import { isSolidPhase } from "../chemistry.ts";
import { ChemGraph as G, records } from "../graph.ts";
import { simulateNmrSpectrum } from "../nmr.ts";
import {
  fmt,
  gaussianCurve,
  isMetalSpecies,
  M2_ISOTOPE_RATIO,
  monoisotopicMassOf,
  speciesMassGrams,
  type InstrumentContext,
} from "./helpers.ts";
import type {
  InstrumentPlotPoint,
  InstrumentReport,
  InstrumentRow,
} from "./types.ts";

export function analyzeMs(ctx: InstrumentContext): InstrumentReport {
  const { vessel, options, entries, waterMl, maskName, report } = ctx;
  const mode = options.msMode ?? "ESI+";
  const peaks: { name: string; mz: number; amount: number; label: string }[] =
    [];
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
      const tag =
        charge > 0 ? `${displayName} (z=+${charge})` : `${displayName} [M+H]⁺`;
      peaks.push({ name: tag, mz, amount, label: displayName });
    } else {
      if (charge > 0) continue;
      const z = charge < 0 ? Math.abs(charge) : 1;
      const mz = charge < 0 ? mono / z : Math.max(0.5, mono - 1.007276);
      const tag =
        charge < 0 ? `${displayName} (z=-${z})` : `${displayName} [M-H]⁻`;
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
          name: vessel.mystery
            ? `${displayName} [M+2]`
            : `${displayName} [M+2] (${iso.label})`,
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
      {
        label: "Base peak",
        value: basePeak ? `m/z ${fmt(basePeak.mz, 3)}` : "—",
      },
    ],
    rows.length
      ? rows
      : [
          {
            name: `No ${mode} ions`,
            detail:
              mode === "ESI+"
                ? "Switch to ESI− to inspect anions"
                : "Switch to ESI+ to inspect cations",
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

export function analyzeNmr(ctx: InstrumentContext): InstrumentReport {
  const { vessel, options, waterMl, report } = ctx;
  const nucleus = options.nmrNucleus ?? "1H";
  const sim = simulateNmrSpectrum(vessel, nucleus);
  return report(
    [
      {
        label: "Nucleus / field",
        value: nucleus === "1H" ? "¹H (400 MHz)" : "¹³C (100 MHz)",
      },
      {
        label: "Signals",
        value: String(sim.rows[0]?.value === "—" ? 0 : sim.rows.length),
      },
      {
        label: "Solvent",
        value: waterMl > 0 ? "D₂O lock" : vessel.ml > 0 ? "CDCl₃ ref" : "Solid",
      },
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

export function analyzeFtir(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, waterMl, report } = ctx;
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
    addBand(
      "O–H stretch",
      "Water / hydroxide / alcohol",
      "3200–3600 cm⁻¹",
      3400,
      72,
      160,
    );
  }
  if (
    vessel.q.HAc ||
    vessel.q.Ac ||
    keys.some((id) =>
      [
        "ref:C3H6O",
        "ref:C9H8O4",
        "ref:C8H10N4O2",
        "ref:C6H8O7",
        "ref:C2H2O4",
        "ref:C3H6O3",
        "ref:CH4N2O",
        "ref:CH3COOC2H5",
        "ref:C7H6O3",
        "ref:C4H6O3",
        "ref:C7H6O2",
        "ref:C2H4O",
        "Benzoate",
        "Salicylate",
      ].includes(id),
    )
  ) {
    addBand(
      "C=O stretch",
      "Carbonyl / acid / ester / amide",
      "1680–1750 cm⁻¹",
      1715,
      78,
      38,
    );
  }
  if (
    keys.some((id) =>
      [
        "ref:C6H6",
        "ref:C9H8O4",
        "ref:C8H11N",
        "ref:C8H10N4O2",
        "ref:C7H6O3",
        "ref:C7H6O2",
        "Benzoate",
        "Salicylate",
      ].includes(id),
    )
  ) {
    addBand(
      "Aromatic C=C stretch",
      "Conjugated / phenyl ring",
      "1450–1600 cm⁻¹",
      1525,
      48,
      42,
    );
  }
  if (vessel.q.CO3 || vessel.q.HCO3 || keys.some((id) => id.includes("CO₃"))) {
    addBand(
      "CO₃²⁻ asymmetric stretch",
      "Carbonate / bicarbonate ion",
      "1400–1500 cm⁻¹",
      1450,
      62,
      48,
    );
  }
  if (
    vessel.q.SO4 ||
    keys.some(
      (id) => id.includes("SO₄") || id === "ref:Na2SO3" || id === "ref:SO2",
    )
  ) {
    addBand(
      "S=O stretch",
      "Sulfate / sulfite ion",
      "1050–1150 cm⁻¹",
      1100,
      68,
      45,
    );
  }
  if (keys.some((id) => id.includes("PO4") || id === "ref:H3PO4")) {
    addBand(
      "P=O / P–O stretch",
      "Phosphate / phosphoric acid",
      "1150–1300 cm⁻¹",
      1210,
      60,
      50,
    );
  }
  if (vessel.q.NO3 || vessel.q["ref:NO2"]) {
    addBand(
      "N–O asymmetric stretch",
      "Nitrate / nitrogen oxide",
      "1340–1410 cm⁻¹",
      1375,
      65,
      38,
    );
  }
  if (
    vessel.q["ref:NH3"] ||
    vessel.q.NH4 ||
    vessel.q["Cu(NH3)4"] ||
    vessel.q["ref:C8H10N4O2"] ||
    vessel.q["ref:C8H11N"] ||
    vessel.q["ref:CH4N2O"]
  ) {
    addBand(
      "N–H / C–N band",
      "Amine / ammonia / ammonium / amide",
      "3250–3450 cm⁻¹",
      3320,
      55,
      80,
    );
  }
  if (
    entries.some(
      ([id]) =>
        (records.get(id)?.counts.C ?? 0) > 0 &&
        (records.get(id)?.counts.H ?? 0) > 0,
    )
  ) {
    addBand(
      "C–H stretch",
      "Aliphatic / aromatic hydrocarbon",
      "2850–3100 cm⁻¹",
      2960,
      56,
      70,
    );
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

export function analyzeUvVis(ctx: InstrumentContext): InstrumentReport {
  const { vessel, currentPh, report } = ctx;
  const chromophores: {
    id: string;
    label: string;
    lambda: number;
    epsilon: number;
    width: number;
    active: boolean;
  }[] = [
    {
      id: "MnO4",
      label: "MnO₄⁻ (purple)",
      lambda: 525,
      epsilon: 2400,
      width: 28,
      active: Boolean(vessel.q.MnO4),
    },
    {
      id: "Cu(NH3)4",
      label: "[Cu(NH₃)₄]²⁺ (royal blue)",
      lambda: 610,
      epsilon: 58,
      width: 45,
      active: Boolean(vessel.q["Cu(NH3)4"]),
    },
    {
      id: "Cu",
      label: "Cu²⁺ (blue)",
      lambda: 810,
      epsilon: 12,
      width: 55,
      active: Boolean(vessel.q.Cu),
    },
    {
      id: "Fe3",
      label: "Fe³⁺ (yellow-orange)",
      lambda: 370,
      epsilon: 180,
      width: 32,
      active: Boolean(vessel.q.Fe3),
    },
    {
      id: "Fe",
      label: "Fe²⁺ (pale green)",
      lambda: 880,
      epsilon: 2,
      width: 50,
      active: Boolean(vessel.q.Fe),
    },
    {
      id: "PhPh",
      label: "Phenolphthalein (basic)",
      lambda: 553,
      epsilon: 26000,
      width: 22,
      active: Boolean(vessel.q.PhPh && (currentPh ?? 7) > G.windows.PhPh[0]),
    },
    {
      id: "BTB",
      label: "Bromothymol blue",
      lambda: (currentPh ?? 7) > G.windows.BTB[1] ? 616 : 430,
      epsilon: 18000,
      width: 26,
      active: Boolean(vessel.q.BTB),
    },
    {
      id: "MO",
      label: "Methyl orange",
      lambda: (currentPh ?? 7) < G.windows.MO[0] ? 507 : 464,
      epsilon: 21000,
      width: 24,
      active: Boolean(vessel.q.MO),
    },
    {
      id: "ref:C6H6",
      label: "Benzene (π→π*)",
      lambda: 254,
      epsilon: 204,
      width: 14,
      active: Boolean(vessel.q["ref:C6H6"]),
    },
    {
      id: "ref:C8H10N4O2",
      label: "Caffeine (UV)",
      lambda: 273,
      epsilon: 9700,
      width: 16,
      active: Boolean(vessel.q["ref:C8H10N4O2"]),
    },
    {
      id: "ref:C9H8O4",
      label: "Aspirin (UV)",
      lambda: 275,
      epsilon: 1200,
      width: 16,
      active: Boolean(vessel.q["ref:C9H8O4"]),
    },
    {
      id: "ref:C7H6O3",
      label: "Salicylic acid (UV)",
      lambda: 303,
      epsilon: 3600,
      width: 18,
      active: Boolean(vessel.q["ref:C7H6O3"]),
    },
    {
      id: "ref:C7H6O2",
      label: "Benzoic acid (UV)",
      lambda: 228,
      epsilon: 11000,
      width: 14,
      active: Boolean(vessel.q["ref:C7H6O2"]),
    },
    {
      id: "ref:C3H6O",
      label: "Acetone (n→π*)",
      lambda: 280,
      epsilon: 15,
      width: 18,
      active: Boolean(vessel.q["ref:C3H6O"]),
    },
    {
      id: "ref:C2H4O",
      label: "Acetaldehyde (n→π*)",
      lambda: 290,
      epsilon: 15,
      width: 18,
      active: Boolean(vessel.q["ref:C2H4O"]),
    },
    {
      id: "ref:C8H11N",
      label: "Phenethylamine (UV)",
      lambda: 258,
      epsilon: 200,
      width: 14,
      active: Boolean(vessel.q["ref:C8H11N"]),
    },
    {
      id: "NO3",
      label: "NO₃⁻ (UV)",
      lambda: 302,
      epsilon: 7.2,
      width: 18,
      active: Boolean(vessel.q.NO3),
    },
    {
      id: "I",
      label: "I⁻ (charge-transfer UV)",
      lambda: 226,
      epsilon: 13000,
      width: 14,
      active: Boolean(vessel.q.I),
    },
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
    activePeaks.map((c) => ({
      center: c.lambda,
      height: c.capped,
      width: c.width,
    })),
  );
  const maxY = Math.max(0.5, Math.min(3.3, ...plotPoints.map((pt) => pt.y)));

  return report(
    [
      { label: "Active peaks", value: String(activePeaks.length) },
      { label: "Strongest λ_max", value: peak ? `${peak.lambda} nm` : "—" },
      {
        label: "Detector",
        value: hasSaturation ? "Saturated (dilute)" : "b = 1.0 cm",
      },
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

export function analyzeXrd(ctx: InstrumentContext): InstrumentReport {
  const { vessel, solidEntries, maskName, report } = ctx;
  const rows = solidEntries.map(([id, amount], index) => {
    const entry = records.get(id);
    const grams = speciesMassGrams(id, amount);
    const ksp = entry?.properties.Ksp;
    const lattice =
      entry?.properties.Bonding ||
      entry?.properties.Class ||
      entry?.kind ||
      "Crystalline solid";
    return {
      name: maskName(id, `Crystalline phase ${index + 1}`),
      detail: vessel.mystery
        ? lattice
        : `${lattice}${ksp ? ` · Ksp = ${ksp}` : ""}`,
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
            detail:
              "Add a solid, precipitate, or evaporate solvent to crystallise",
            value: "0 g",
          },
        ],
    [
      "Lists solid crystalline phases present in the vessel. Powder diffraction 2θ peak angles are not simulated.",
    ],
  );
}

export function analyzeAasIcpMs(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, waterMl, maskName, report } = ctx;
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
      {
        label: "Sample matrix",
        value:
          waterMl > 0
            ? `${fmt(waterMl)} mL aq.`
            : vessel.ml > 0
              ? "Organic"
              : "Solid",
      },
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

import { isSolidPhase, nameOf, ph, type Vessel } from "./chemistry.ts";
import { aqueous } from "./equilibrium.ts";
import { ChemGraph as G, records } from "./graph.ts";
import { EQUIPMENT_ITEMS } from "./equipment.ts";

export type InstrumentMetric = { label: string; value: string };
export type InstrumentRow = { name: string; detail: string; value: string };

export type InstrumentReport = {
  id: string;
  title: string;
  subtitle: string;
  metrics: InstrumentMetric[];
  rows: InstrumentRow[];
  notes: string[];
  logSummary: string;
};

// Limiting molar ionic conductivities at 25 °C (S·cm²·mol⁻¹)
const IONIC_CONDUCTIVITY: Record<string, number> = {
  H: 349.6,
  OH: 198.3,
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
  Zn: 105.6,
  Fe: 108.0,
  Fe3: 204.0,
  Ag: 61.9,
  MnO4: 61.3,
};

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
  "Zn",
  "Ag",
  "Cu_s",
  "Fe_s",
  "Zn_s",
  "Ag_s",
]);

const VOLATILE_ORGS = new Set([
  "ref:CH3OH",
  "ref:C2H5OH",
  "ref:C3H6O",
  "ref:C6H6",
  "ref:C8H11N",
]);

const FLAMMABLE_IDS = new Set([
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
]);

const OXIDIZER_IDS = new Set(["MnO4", "NO3", "ref:H2O2", "ref:O2"]);

const CORROSIVE_IDS = new Set(["H", "OH", "HAc", "ref:NH3", "ref:H3PO4", "ref:C2H2O4"]);

const CHIRAL_IDS = new Set(["ref:C6H12O6", "ref:C12H22O11", "ref:C3H6O3"]);

const fmt = (value: number, digits = 4) =>
  value && Math.abs(value) < 0.001
    ? Number(value.toPrecision(3)).toString()
    : Number(value.toFixed(digits)).toString();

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

function isMetalSpecies(id: string) {
  if (METAL_IDS.has(id)) return true;
  if (id.startsWith("element:")) {
    const family = records.get(id)?.properties.Family?.toLowerCase() || "";
    return family.includes("metal") || family.includes("lanthanoid") || family.includes("actinoid");
  }
  return false;
}

function classifyWasteStream(vessel: Vessel) {
  const keys = Object.keys(vessel.q);
  const hasHeavyMetals = keys.some(
    (id) =>
      ["Ag", "Ba", "Cu", "Zn", "Fe", "Fe3", "MnO4", "Ag_s", "Cu_s", "Zn_s", "Fe_s"].includes(id) ||
      id.includes("Ag") ||
      id.includes("Ba") ||
      id.includes("Cu") ||
      id.includes("Zn") ||
      id.includes("Fe") ||
      (id.startsWith("element:") && ["Pb", "Hg", "Cd", "Cr", "Ni", "As"].includes(id.slice(8))),
  );
  const hasOrganics = keys.some((id) => {
    const entry = records.get(id);
    return (
      id.startsWith("ref:") &&
      (entry?.properties.Class?.includes("Organic") || FLAMMABLE_IDS.has(id))
    );
  });
  const hasHalogenOrg =
    hasOrganics &&
    keys.some((id) => id === "Cl" || id === "Br" || id === "I" || id === "element:Cl" || id === "element:Br");
  const currentPh = ph(vessel);

  if (hasHeavyMetals) return "Heavy metal aqueous/solid waste carboy";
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

export function analyzeWithInstrument(
  instrumentId: string,
  vessel: Vessel,
  allVessels: Vessel[],
): InstrumentReport {
  const meta = findItemMeta(instrumentId);
  const entries = Object.entries(vessel.q);
  const totalMmol = entries.reduce((sum, [, amount]) => sum + amount, 0);
  const solidEntries = entries.filter(([id]) => isSolidPhase(id));
  const dissolvedEntries = entries.filter(([id]) => !isSolidPhase(id));
  const currentPh = ph(vessel);
  const eq = aqueous(vessel);

  const report = (
    metrics: InstrumentMetric[],
    rows: InstrumentRow[],
    notes: string[],
    logSummary?: string,
  ): InstrumentReport => ({
    id: meta.id,
    title: meta.name,
    subtitle: `${vessel.label} · ${meta.detail}`,
    metrics,
    rows,
    notes,
    logSummary:
      logSummary ??
      `${meta.name} on ${vessel.label} · ${metrics.map((m) => `${m.label}: ${m.value}`).join(", ")}`,
  });

  if (instrumentId === "ms") {
    const maxMmol = Math.max(0, ...entries.map(([, amount]) => amount));
    const rows = entries
      .map(([id, amount]) => {
        const entry = records.get(id);
        const mass = entry?.mass ?? 0;
        const charge = Math.abs(entry?.charge ?? 0);
        const mz = charge ? mass / charge : mass + 1.0073;
        const label = charge ? `${nameOf(id)} (z=${charge})` : `${nameOf(id)} [M+H]⁺`;
        const intensity = maxMmol ? (amount / maxMmol) * 100 : 0;
        return {
          name: label,
          detail: `m/z ${fmt(mz, 3)} · ${fmt(amount)} mmol`,
          value: `${fmt(intensity, 1)}%`,
          sortKey: mz,
        };
      })
      .sort((a, b) => a.sortKey - b.sortKey)
      .map(({ name, detail, value }) => ({ name, detail, value }));

    if (vessel.ml > 0 && !rows.length) {
      rows.push({
        name: "H₂O [M+H]⁺",
        detail: "m/z 19.015 · Solvent background",
        value: "100%",
      });
    }
    const basePeak = [...rows].sort(
      (a, b) => parseFloat(b.value) - parseFloat(a.value),
    )[0];
    return report(
      [
        { label: "Detected ions", value: String(rows.length) },
        { label: "Base peak", value: basePeak ? basePeak.detail.split(" · ")[0] : "—" },
        { label: "Mode", value: vessel.ml > 0 ? "LC-MS (ESI+)" : "Direct probe" },
      ],
      rows,
      [
        "Relative intensities are estimated from vessel molar quantities; fragmentation patterns and isotopic envelopes are omitted.",
      ],
    );
  }

  if (instrumentId === "nmr") {
    const rows = entries.map(([id, amount]) => {
      const counts = records.get(id)?.counts ?? {};
      const nuclei = [
        counts.H ? `¹H×${counts.H}` : "",
        counts.C ? `¹³C×${counts.C}` : "",
        counts.F ? `¹⁹F×${counts.F}` : "",
        counts.P ? `³¹P×${counts.P}` : "",
        counts.N ? `¹⁵N×${counts.N}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      const active = Boolean(nuclei);
      return {
        name: nameOf(id),
        detail: active ? `Active nuclei: ${nuclei}` : "No common organic NMR nuclei",
        value: active ? `${fmt(amount)} mmol` : "Silent",
      };
    });
    const activeCount = rows.filter((r) => r.value !== "Silent").length;
    return report(
      [
        { label: "NMR-active species", value: String(activeCount) },
        { label: "Solvent", value: vessel.ml > 0 ? "H₂O (D₂O locked)" : "None (solid)" },
        { label: "Field", value: "400 MHz (ref)" },
      ],
      rows,
      [
        "Shows NMR-active nucleus counts per species. Chemical shifts (ppm) and J-couplings require molecular structure data in ChemGraph → Structure.",
      ],
    );
  }

  if (instrumentId === "hplc") {
    const totalDissolved = dissolvedEntries.reduce((sum, [, n]) => sum + n, 0);
    const rows = dissolvedEntries.map(([id, amount]) => {
      const conc = vessel.ml ? amount / vessel.ml : 0;
      const mg = speciesMassGrams(id, amount) * 1000;
      const pct = totalDissolved ? (amount / totalDissolved) * 100 : 0;
      return {
        name: nameOf(id),
        detail: `${fmt(conc)} mol/L · ${fmt(mg, 2)} mg`,
        value: `${fmt(pct, 1)} mol%`,
      };
    });
    return report(
      [
        { label: "Dissolved peaks", value: String(rows.length) },
        { label: "Sample volume", value: `${fmt(vessel.ml)} mL` },
        { label: "Retained solids", value: String(solidEntries.length) },
      ],
      rows,
      [
        "HPLC quantifies dissolved species in the liquid phase. Solid precipitates must be filtered before injection.",
      ],
    );
  }

  if (instrumentId === "gc") {
    const rows = entries.map(([id, amount]) => {
      const entry = records.get(id);
      const isGas =
        id === "CO2" ||
        entry?.properties["Lab form"] === "Gas" ||
        entry?.properties["Form at 25 °C"] === "Gas";
      const isVolatile = isGas || VOLATILE_ORGS.has(id);
      return {
        name: nameOf(id),
        detail: isGas
          ? "Gas phase · fast elution"
          : isVolatile
            ? "Volatile liquid · GC compatible"
            : "Non-volatile · stays in liner",
        value: isVolatile ? `${fmt(amount)} mmol` : "N/A",
      };
    });
    if (vessel.gas > 0) {
      rows.unshift({
        name: "CO₂ (vented)",
        detail: "Released gas detected in reaction",
        value: `${fmt(vessel.gas)} mmol`,
      });
    }
    const volatileCount = rows.filter((r) => r.value !== "N/A").length;
    return report(
      [
        { label: "Volatile species", value: String(volatileCount) },
        { label: "Total species", value: String(rows.length) },
        { label: "Carrier gas", value: "He (schematic)" },
      ],
      rows,
      [
        "Only gaseous and volatile organic compounds can be vaporised cleanly for GC. Ionic salts and solids are non-volatile.",
      ],
    );
  }

  if (instrumentId === "ftir") {
    const bands: InstrumentRow[] = [];
    const addBand = (name: string, detail: string, value: string) => {
      bands.push({ name, detail, value });
    };
    if (vessel.ml > 0 || vessel.q.OH || vessel.q["Cu(OH)₂_s"] || vessel.q["Fe(OH)₃_s"]) {
      addBand("O–H stretch", "Water / hydroxide / alcohol", "3200–3600 cm⁻¹");
    }
    if (vessel.q.CO3 || vessel.q.HCO3 || Object.keys(vessel.q).some((id) => id.includes("CO₃"))) {
      addBand("CO₃²⁻ asymmetric stretch", "Carbonate / bicarbonate ion", "1400–1500 cm⁻¹");
    }
    if (vessel.q.SO4 || Object.keys(vessel.q).some((id) => id.includes("SO₄"))) {
      addBand("S=O stretch", "Sulfate ion", "1050–1150 cm⁻¹");
    }
    if (vessel.q.NO3) {
      addBand("N–O asymmetric stretch", "Nitrate ion", "1340–1410 cm⁻¹");
    }
    if (vessel.q.HAc || vessel.q.Ac || vessel.q["ref:C3H6O"] || vessel.q["ref:C9H8O4"]) {
      addBand("C=O stretch", "Carbonyl / carboxylic acid / ester", "1680–1750 cm⁻¹");
    }
    if (vessel.q["ref:NH3"] || vessel.q["ref:C8H10N4O2"] || vessel.q["ref:C8H11N"]) {
      addBand("N–H / C–N band", "Amine / ammonia / amide", "3300–3500 cm⁻¹");
    }
    if (entries.some(([id]) => (records.get(id)?.counts.C ?? 0) > 0 && (records.get(id)?.counts.H ?? 0) > 0)) {
      addBand("C–H stretch", "Aliphatic / aromatic hydrocarbon", "2850–3100 cm⁻¹");
    }
    if (!bands.length) {
      addBand("No characteristic bands", "Add aqueous or organic compounds", "—");
    }
    return report(
      [
        { label: "Active bands", value: String(bands[0].value === "—" ? 0 : bands.length) },
        { label: "Range", value: "400–4000 cm⁻¹" },
        { label: "Mode", value: "ATR-FTIR" },
      ],
      bands,
      [
        "Band assignments are textbook functional-group ranges. Use ChemGraph → Structure for SMILES functional-group matching with ChemMCP.",
      ],
    );
  }

  if (instrumentId === "uvvis") {
    const chromophores: { id: string; label: string; lambda: number; epsilon: number; active: boolean }[] = [
      { id: "MnO4", label: "MnO₄⁻ (purple)", lambda: 525, epsilon: 2400, active: Boolean(vessel.q.MnO4) },
      { id: "Cu", label: "Cu²⁺ (blue)", lambda: 810, epsilon: 12, active: Boolean(vessel.q.Cu) },
      { id: "Fe3", label: "Fe³⁺ (yellow-orange)", lambda: 370, epsilon: 180, active: Boolean(vessel.q.Fe3) },
      { id: "Fe", label: "Fe²⁺ (pale green)", lambda: 980, epsilon: 2, active: Boolean(vessel.q.Fe) },
      {
        id: "PhPh",
        label: "Phenolphthalein (basic)",
        lambda: 553,
        epsilon: 26000,
        active: Boolean(vessel.q.PhPh && (currentPh ?? 7) > G.windows.PhPh[0]),
      },
      {
        id: "BTB",
        label: "Bromothymol blue",
        lambda: (currentPh ?? 7) > G.windows.BTB[1] ? 616 : 430,
        epsilon: 18000,
        active: Boolean(vessel.q.BTB),
      },
      {
        id: "MO",
        label: "Methyl orange",
        lambda: (currentPh ?? 7) < G.windows.MO[0] ? 507 : 464,
        epsilon: 21000,
        active: Boolean(vessel.q.MO),
      },
    ];
    const rows = chromophores
      .filter((c) => c.active && vessel.ml > 0)
      .map((c) => {
        const molarity = (vessel.q[c.id] || 0) / vessel.ml;
        const absorbance = c.epsilon * molarity;
        const capped = Math.min(3, absorbance);
        const transmittance = 100 * 10 ** -capped;
        return {
          name: c.label,
          detail: `λ_max ${c.lambda} nm · ε ≈ ${c.epsilon} M⁻¹cm⁻¹`,
          value: `A = ${fmt(absorbance, 3)} (${fmt(transmittance, 1)}% T)`,
        };
      });
    const peak = [...rows].sort(
      (a, b) => parseFloat(b.value.slice(4)) - parseFloat(a.value.slice(4)),
    )[0];
    return report(
      [
        { label: "Active peaks", value: String(rows.length) },
        { label: "Strongest λ_max", value: peak ? peak.detail.split(" · ")[0].replace("λ_max ", "") : "—" },
        { label: "Path length", value: "b = 1.0 cm" },
      ],
      rows.length
        ? rows
        : [
            {
              name: "Optical baseline",
              detail: "No UV-Vis absorbing ions or active indicators detected",
              value: "A ≈ 0.000",
            },
          ],
      [
        "Absorbance uses Beer-Lambert law (A = ε·b·c) with approximate educational extinction coefficients and 1 cm cuvette path length.",
      ],
    );
  }

  if (instrumentId === "xrd") {
    const rows = solidEntries.map(([id, amount]) => {
      const entry = records.get(id);
      const grams = speciesMassGrams(id, amount);
      const ksp = entry?.properties.Ksp;
      const lattice = entry?.properties.Bonding || entry?.properties.Class || entry?.kind || "Crystalline solid";
      return {
        name: nameOf(id),
        detail: `${lattice}${ksp ? ` · Ksp = ${ksp}` : ""}`,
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
    const solventMass = vessel.ml;
    const solidMass = solidEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const soluteMass = dissolvedEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const totalMass = solventMass + solidMass + soluteMass;
    const recordedHeat = (vessel.steps || []).reduce((sum, step) => sum + step.heat, 0);
    const rows: InstrumentRow[] = [
      {
        name: "Current bath temperature",
        detail: vessel.frozen ? "Ice / solid state (< 0 °C)" : "Liquid / ambient state",
        value: `${vessel.temp.toFixed(1)} °C`,
      },
      {
        name: "Water solvent mass loss (0–100 °C)",
        detail: "Phase transitions at 0 °C (melt) and 100 °C (boil)",
        value: totalMass ? `${fmt((solventMass / totalMass) * 100, 1)} wt%` : "0 wt%",
      },
      {
        name: "Recorded reaction enthalpy (ΔH)",
        detail: "From last evaluated step(s)",
        value: `${fmt(recordedHeat, 2)} J`,
      },
      {
        name: "Residual dry mass (> 100 °C)",
        detail: "Non-volatile solutes + solids",
        value: `${fmt(solidMass + soluteMass)} g`,
      },
    ];
    return report(
      [
        { label: "Total mass", value: `${fmt(totalMass)} g` },
        { label: "Solvent", value: totalMass ? `${fmt((solventMass / totalMass) * 100, 1)}%` : "0%" },
        { label: "ΔH recorded", value: `${fmt(recordedHeat, 1)} J` },
      ],
      rows,
      [
        "Approximate thermal profile assuming water-like solvent (1 g/mL). High-temperature decomposition kinetics are omitted.",
      ],
    );
  }

  if (instrumentId === "aas-icpms") {
    const rows = entries
      .filter(([id]) => isMetalSpecies(id))
      .map(([id, amount]) => {
        const grams = speciesMassGrams(id, amount);
        const mg = grams * 1000;
        const ppm = vessel.ml > 0 ? mg / (vessel.ml / 1000) : 0;
        const ppb = ppm * 1000;
        return {
          name: nameOf(id),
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
        { label: "Sample matrix", value: vessel.ml > 0 ? `${fmt(vessel.ml)} mL aq.` : "Solid" },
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
        "Reported ppm/ppb values reflect exact analytical totals in the virtual vessel assuming 1 mL ≈ 1 g water density.",
      ],
    );
  }

  if (instrumentId === "melting-polarimeter") {
    const rows = entries.map(([id]) => {
      const entry = records.get(id);
      const mp = entry?.properties["Melting point"] || entry?.properties["Form at 25 °C"] || "See ChemGraph";
      const chiral = CHIRAL_IDS.has(id);
      return {
        name: nameOf(id),
        detail: `State/MP: ${mp}`,
        value: chiral ? "Optically active" : "Achiral / N/A",
      };
    });
    if (vessel.ml > 0) {
      rows.unshift({
        name: "H₂O (solvent)",
        detail: "Melting point: 0 °C at 1 atm",
        value: "Achiral",
      });
    }
    const chiralCount = rows.filter((r) => r.value === "Optically active").length;
    return report(
      [
        { label: "Components", value: String(rows.length) },
        { label: "Chiral species", value: String(chiralCount) },
        { label: "Temp.", value: `${vessel.temp.toFixed(1)} °C` },
      ],
      rows,
      [
        "Specific optical rotation [α] depends on enantiomer purity, concentration, wavelength (589 nm Na D-line), and path length.",
      ],
    );
  }

  if (instrumentId === "balance") {
    const solventG = vessel.ml;
    const dissolvedG = dissolvedEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const solidG = solidEntries.reduce((sum, [id, n]) => sum + speciesMassGrams(id, n), 0);
    const totalG = solventG + dissolvedG + solidG;
    const rows: InstrumentRow[] = [
      {
        name: "Solvent (water / liquid)",
        detail: `${fmt(vessel.ml)} mL at 1.000 g/mL`,
        value: `${totalG >= 0 ? solventG.toFixed(4) : "0.0000"} g`,
      },
      {
        name: "Dissolved solutes",
        detail: `${dissolvedEntries.length} aqueous/dissolved species`,
        value: `${(dissolvedG * 1000).toFixed(2)} mg`,
      },
      {
        name: "Undissolved solids",
        detail: `${solidEntries.length} solid phase(s)`,
        value: `${(solidG * 1000).toFixed(2)} mg`,
      },
      ...entries.map(([id, amount]) => {
        const g = speciesMassGrams(id, amount);
        return {
          name: `  · ${nameOf(id)}`,
          detail: `${fmt(amount)} mmol`,
          value: g < 0.001 ? `${(g * 1e6).toFixed(1)} µg` : `${(g * 1000).toFixed(2)} mg`,
        };
      }),
    ];
    return report(
      [
        { label: "Total mass", value: `${totalG.toFixed(4)} g` },
        { label: "Dry mass", value: `${((dissolvedG + solidG) * 1000).toFixed(2)} mg` },
        { label: "Readability", value: "0.1 mg / 1 µg" },
      ],
      rows,
      ["Analytical mass ignores container tare weight and assumes liquid density of 1.000 g/mL."],
    );
  }

  if (instrumentId === "ph-conductivity") {
    let ionicStrength = 0;
    let conductivityMsCm = 0;
    if (vessel.ml > 0) {
      for (const [id, amount] of dissolvedEntries) {
        const molarity = amount / vessel.ml;
        const charge = records.get(id)?.charge ?? 0;
        ionicStrength += 0.5 * molarity * charge * charge;
        conductivityMsCm += (IONIC_CONDUCTIVITY[id] ?? 0) * molarity;
      }
      if (eq) {
        ionicStrength += 0.5 * (eq.hydrogen + eq.hydroxide);
        conductivityMsCm +=
          (IONIC_CONDUCTIVITY.H * eq.hydrogen + IONIC_CONDUCTIVITY.OH * eq.hydroxide);
      }
    }
    const rows: InstrumentRow[] = [
      {
        name: "pH",
        detail: eq ? `Neutral pH at ${vessel.temp.toFixed(1)} °C is ${eq.neutral.toFixed(2)}` : "No liquid",
        value: currentPh !== null ? currentPh.toFixed(2) : "—",
      },
      {
        name: "[H⁺] concentration",
        detail: "Hydrogen ion molarity",
        value: eq ? `${fmt(eq.hydrogen)} M` : "—",
      },
      {
        name: "[OH⁻] concentration",
        detail: "Hydroxide ion molarity",
        value: eq ? `${fmt(eq.hydroxide)} M` : "—",
      },
      {
        name: "Ionic strength (I)",
        detail: "½ Σ cᵢ·zᵢ²",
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
        { label: "pH", value: currentPh !== null ? currentPh.toFixed(2) : "—" },
        { label: "Conductivity", value: `${fmt(conductivityMsCm, 2)} mS/cm` },
        { label: "Ionic strength", value: `${fmt(ionicStrength, 3)} M` },
      ],
      rows,
      [
        "Conductivity assumes ideal infinite-dilution limiting conductivities at 25 °C; ion pairing lowers real readings at high concentration.",
      ],
    );
  }

  if (instrumentId === "rotavap") {
    return report(
      [
        { label: "Solvent volume", value: `${fmt(vessel.ml)} mL` },
        { label: "Solute species", value: String(totalMmol > 0 ? entries.length : 0) },
        { label: "Vacuum state", value: vessel.frozen ? "Frozen" : "Ready" },
      ],
      entries.map(([id, amount]) => ({
        name: nameOf(id),
        detail: isSolidPhase(id) ? "Solid phase" : "Concentrates as solvent leaves",
        value: `${fmt(amount)} mmol`,
      })),
      [
        "Evaporating solvent lowers volume and recalculates Q vs Ksp, automatically precipitating salts once saturation is reached.",
      ],
    );
  }

  if (instrumentId === "lyophilizer") {
    return report(
      [
        { label: "Solvent to sublimate", value: `${fmt(vessel.ml)} mL` },
        { label: "Non-volatile species", value: String(entries.length) },
        { label: "Current temp.", value: `${vessel.temp.toFixed(1)} °C` },
      ],
      entries.map(([id, amount]) => ({
        name: nameOf(id),
        detail: "Retained in dry cake",
        value: `${fmt(amount)} mmol`,
      })),
      [
        "Sublimation removes liquid solvent completely while conserving all dissolved and solid moles as a dry residue.",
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
        { name: "Ethanol (C₂H₅OH)", detail: "Anhydrous polar protic", value: "25 mL disp." },
        { name: "Methanol (CH₃OH)", detail: "Anhydrous polar protic", value: "25 mL disp." },
        { name: "Acetone (C₃H₆O)", detail: "Dry polar aprotic", value: "25 mL disp." },
        { name: "Benzene (C₆H₆)", detail: "Dry nonpolar aromatic", value: "25 mL disp." },
      ],
      ["Choose a dry, degassed organic solvent below to dispense directly into the selected vessel."],
    );
  }

  if (
    instrumentId === "schlenk-line" ||
    instrumentId === "glovebox" ||
    instrumentId === "autoclave" ||
    instrumentId === "desiccator" ||
    instrumentId === "retort-stand" ||
    instrumentId === "tlc"
  ) {
    const notesMap: Record<string, string[]> = {
      "schlenk-line": [
        "Cycle between vacuum and dry inert gas (N₂ or Ar) three times to keep air- and moisture-sensitive reagents oxygen-free.",
      ],
      glovebox: [
        "Maintains O₂ and H₂O below 1 ppm for handling pyrophoric metals, organometallics, and hygroscopic salts.",
      ],
      autoclave: [
        "Pressurised hydrothermal synthesis accelerates slow solid-state and crystallisation reactions. This virtual model caps bath temperature at 95 °C.",
      ],
      desiccator: [
        "Airtight chamber over silica gel / CaCl₂ protects dried solids and crucibles from absorbing atmospheric moisture.",
      ],
      "retort-stand": [
        "Use clamps and bossheads to secure round-bottom flasks, condensers, separatory funnels, and burettes during experiments.",
      ],
      tlc: [
        "Spot reaction mixtures on a silica gel TLC plate and develop in an appropriate eluent to track Rf separation.",
      ],
    };
    const rows: InstrumentRow[] = entries.length
      ? entries.map(([id, amount]) => ({
          name: nameOf(id),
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
        { label: "Volume", value: `${fmt(vessel.ml)} mL` },
        { label: "Temp.", value: `${vessel.temp.toFixed(1)} °C` },
      ],
      rows,
      notesMap[instrumentId],
    );
  }

  // Category 7: Safety & Storage Equipment — scans ALL vessels on the bench.
  const allKeys = new Set(allVessels.flatMap((v) => Object.keys(v.q)));
  const hasFlammable = [...allKeys].some((id) => FLAMMABLE_IDS.has(id));
  const hasCorrosive = [...allKeys].some((id) => CORROSIVE_IDS.has(id));
  const hasToxic = [...allKeys].some((id) => TOXIC_IDS.has(id));
  const hasOxidizer = [...allKeys].some((id) => OXIDIZER_IDS.has(id));
  const hasGas = allVessels.some((v) => v.gas > 0) || [...allKeys].some((id) => records.get(id)?.properties["Lab form"] === "Gas");

  if (instrumentId === "fume-hood") {
    return report(
      [
        { label: "Volatile / gas risk", value: hasGas || hasFlammable ? "High — keep sash low" : "Low" },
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
              records.get(id)?.properties["Lab form"] === "Gas",
          );
        return {
          name: v.label,
          detail: volatile ? "Contains volatile/gas-producing reagents" : "Non-volatile aqueous/solid",
          value: volatile ? "Use hood" : "Standard",
        };
      }),
      ["Always conduct acid–carbonate, volatile organic, and toxic gas operations inside a certified chemical fume hood."],
    );
  }

  if (instrumentId === "safety-cabinets") {
    return report(
      [
        { label: "Flammables", value: hasFlammable ? "Flammable cabinet" : "None" },
        { label: "Corrosives", value: hasCorrosive ? "Acid/base cabinet" : "None" },
        { label: "Toxics", value: hasToxic ? "Toxic cabinet" : "None" },
      ],
      [
        { name: "Flammables cabinet (yellow)", detail: "Alcohols, acetone, benzene, gases", value: hasFlammable ? "Required" : "Standby" },
        { name: "Corrosives cabinet (blue/white)", detail: "Mineral acids, strong bases, ammonia", value: hasCorrosive ? "Required" : "Standby" },
        { name: "Oxidizers cabinet", detail: "Permanganate, nitrates, peroxides", value: hasOxidizer ? "Segregate!" : "Standby" },
        { name: "Toxics cabinet", detail: "Heavy metal salts (Ba, Ag, Cu, Zn)", value: hasToxic ? "Required" : "Standby" },
      ],
      ["Never store oxidisers in the same compartment as flammable organics or strong acids with bases."],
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
        { label: "Primary fire class", value: hasFlammable ? "Class B (CO₂ / Dry)" : "Class A / B / C" },
        { label: "Metal fire risk", value: [...allKeys].some((id) => id.endsWith("_s") || id.startsWith("element:")) ? "Check Class D" : "None" },
        { label: "Corrosive spill kit", value: hasCorrosive ? "Keep ready" : "Standby" },
      ],
      [
        { name: "Safety shower & eyewash", detail: "Flush splashes for 15 minutes immediately", value: "Ready" },
        { name: "Class B/C fire extinguisher", detail: "Flammable liquids & electrical fires", value: hasFlammable ? "Priority" : "Ready" },
        { name: "Class D extinguisher", detail: "Combustible metals (Na, Li, Mg, Zn)", value: "Ready" },
        { name: "Fire blanket & chemical spill kit", detail: "Neutralisers & absorbent pads", value: "Ready" },
      ],
      ["Simulation only. In a real laboratory, know emergency exits, pull stations, and SDS sheets before starting."],
    );
  }

  if (instrumentId === "ppe") {
    return report(
      [
        { label: "Minimum kit", value: "Coat + Goggles + Gloves" },
        { label: "Face shield / hood", value: hasCorrosive || hasGas ? "Recommended" : "Optional" },
        { label: "Respirator", value: hasGas || hasToxic ? "Check exposure" : "Standard" },
      ],
      [
        { name: "Chemical splash goggles", detail: "Mandatory for all wet chemistry", value: "Required" },
        { name: "Lab coat (flame-resistant if flammables)", detail: "Full sleeve coverage", value: hasFlammable ? "FR Recommended" : "Required" },
        { name: "Nitrile / neoprene gloves", detail: "Inspect for pinholes; change on splash", value: hasCorrosive ? "Heavy nitrile" : "Required" },
        { name: "Face shield & respirator", detail: "Corrosives, toxic vapours & fine powders", value: hasCorrosive || hasToxic ? "Recommended" : "Standby" },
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

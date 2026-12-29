import { isSolidPhase, nameOf, PURE_LIQUID_PROPS } from "../chemistry.ts";
import { records, liquidDensity } from "../graph.ts";
import {
  fmt,
  IONIC_CONDUCTIVITY,
  SKIP_EQUILIBRATED_IONS,
  speciesMassGrams,
  SPECIFIC_ROTATION,
  type InstrumentContext,
} from "./helpers.ts";
import type { InstrumentReport, InstrumentRow } from "./types.ts";

export function analyzeTgaDsc(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, solidEntries, dissolvedEntries, waterMl, report } =
    ctx;
  const liquidMass = entries.reduce((sum, [id, n]) => {
    return liquidDensity(id) ? sum + speciesMassGrams(id, n) : sum;
  }, 0);
  const solventMass = waterMl + liquidMass;
  const solidMass = solidEntries.reduce(
    (sum, [id, n]) => sum + speciesMassGrams(id, n),
    0,
  );
  const soluteMass = dissolvedEntries.reduce((sum, [id, n]) => {
    return liquidDensity(id) ? sum : sum + speciesMassGrams(id, n);
  }, 0);
  const totalMass = solventMass + solidMass + soluteMass;
  const recordedHeat = (vessel.steps || []).reduce(
    (sum, step) => sum + step.heat,
    0,
  );

  const boilEvents = entries
    .filter(([id]) => PURE_LIQUID_PROPS[id])
    .map(([id, n], index) => ({
      name: vessel.mystery
        ? `Volatile component ${index + 1}`
        : `${nameOf(id)} evaporation`,
      detail: vessel.mystery
        ? "Phase transition"
        : `Boiling point ≈ ${PURE_LIQUID_PROPS[id].bp} °C`,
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
            value: totalMass
              ? `${fmt((waterMl / totalMass) * 100, 1)} wt%`
              : "0 wt%",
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
      {
        label: "Liquid wt%",
        value: totalMass ? `${fmt((solventMass / totalMass) * 100, 1)}%` : "0%",
      },
      { label: "ΔH recorded", value: `${fmt(recordedHeat, 1)} J` },
    ],
    rows,
    [
      "Uses true pure-liquid densities and effective water mass (1.000 g/mL) without double-counting organic solvents.",
    ],
  );
}

export function analyzeMeltingPolarimeter(
  ctx: InstrumentContext,
): InstrumentReport {
  const { vessel, entries, solidEntries, waterMl, maskName, report } = ctx;
  let totalRotation = 0;
  const rows = entries.map(([id, amount], idx) => {
    const entry = records.get(id);
    const mp =
      entry?.properties["Melting point"] ||
      entry?.properties["Form at 25 °C"] ||
      "See ChemGraph";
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
      {
        label: "Observed α (1 dm)",
        value: `${totalRotation >= 0 ? "+" : ""}${totalRotation.toFixed(3)}°`,
      },
      {
        label: "Purity cue",
        value: mixedSolids ? "Broadened MP" : "Single / pure",
      },
    ],
    rows,
    [
      mixedSolids
        ? "Multiple solid phases detected — real mixtures exhibit melting-point depression and a broadened melt range."
        : "Optical rotation uses Biot's law (α = [α]D²⁰ · l · c) with l = 1.0 dm at 589 nm Na D-line.",
    ],
  );
}

export function analyzeBalance(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, solidEntries, dissolvedEntries, waterMl, report } =
    ctx;
  const solventG = waterMl;
  const pureLiquidG = entries.reduce((sum, [id, n]) => {
    return liquidDensity(id) ? sum + speciesMassGrams(id, n) : sum;
  }, 0);
  const dissolvedG = dissolvedEntries.reduce((sum, [id, n]) => {
    return liquidDensity(id) ? sum : sum + speciesMassGrams(id, n);
  }, 0);
  const solidG = solidEntries.reduce(
    (sum, [id, n]) => sum + speciesMassGrams(id, n),
    0,
  );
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
            detail: "Amount × molar mass",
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
            value:
              g < 0.001
                ? `${(g * 1e6).toFixed(1)} µg`
                : `${(g * 1000).toFixed(2)} mg`,
          };
        })),
  ];
  return report(
    [
      { label: "Total mass", value: `${totalG.toFixed(4)} g` },
      {
        label: "Dry mass",
        value: `${((dissolvedG + solidG) * 1000).toFixed(2)} mg`,
      },
      { label: "Readability", value: "0.1 mg / 1 µg" },
    ],
    rows,
    [
      "Analytical mass uses model or user-provided densities and excludes vessel tare weight.",
    ],
  );
}

export function estimateConductivity(
  eq: InstrumentContext["eq"],
  dissolvedEntries: InstrumentContext["dissolvedEntries"],
) {
  let conductivityMsCm = 0;
  if (eq && eq.waterMl > 0) {
    // Sum equilibrated acid/base species once (no double-counting of H⁺ or OH⁻).
    conductivityMsCm +=
      IONIC_CONDUCTIVITY.H * eq.hydrogen +
      IONIC_CONDUCTIVITY.OH * eq.hydroxide +
      IONIC_CONDUCTIVITY.NH4 * eq.ammonium +
      IONIC_CONDUCTIVITY.Ac * eq.acetate +
      IONIC_CONDUCTIVITY.SO4 * eq.sulfate +
      IONIC_CONDUCTIVITY.HSO4 * eq.bisulfate +
      IONIC_CONDUCTIVITY.HCO3 * eq.bicarbonate +
      IONIC_CONDUCTIVITY.CO3 * eq.carbonate;

    for (const [id, amount] of dissolvedEntries) {
      if (SKIP_EQUILIBRATED_IONS.has(id) || PURE_LIQUID_PROPS[id]) continue;
      const molarity = amount / eq.waterMl;
      conductivityMsCm += (IONIC_CONDUCTIVITY[id] ?? 0) * molarity;
    }
  }

  return conductivityMsCm;
}
export function analyzePhConductivity(
  ctx: InstrumentContext,
): InstrumentReport {
  const {
    vessel,
    dissolvedEntries,
    currentPh,
    eq,
    getCoupled,
    maskName,
    report,
  } = ctx;
  const coupled = eq && eq.waterMl > 0 ? getCoupled() : null;
  const ionicStrength = coupled?.converged
    ? coupled.ionicStrength
    : (eq?.ionicStrength ?? 0);
  const conductivityMsCm = estimateConductivity(eq, dissolvedEntries);
  const rows: InstrumentRow[] = [
    {
      name: "Ideal pH (−log₁₀[H⁺])",
      detail: eq
        ? `Neutral pH at ${vessel.temp.toFixed(1)} °C is ${eq.neutral.toFixed(2)}`
        : "No aqueous phase",
      value: currentPh !== null ? currentPh.toFixed(2) : "—",
    },
    {
      name: "Activity pH (Davies)",
      detail: coupled?.converged
        ? `−log₁₀(γ₁·[H⁺]) · γ₁=${coupled.gamma1.toFixed(3)}, γ₂=${coupled.gamma2.toFixed(3)}`
        : "No converged aqueous result",
      value: coupled?.converged ? coupled.activityPh.toFixed(2) : "—",
    },
    {
      name: "[H⁺] / [OH⁻]",
      detail: "Ideal equilibrium concentrations",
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

  if (coupled && !coupled.converged)
    rows.push({
      name: "Equilibrium",
      detail:
        "The solver did not converge. Saturation indices and complexes are withheld.",
      value: "Uncertain",
    });
  if (coupled?.converged && !vessel.mystery) {
    for (const [id, amount] of Object.entries(coupled.speciation)) {
      if (
        id === "HSO4" ||
        id === "SO4" ||
        id === "HO2" ||
        id.startsWith("conjugate:") ||
        records.get(id)?.importedModel?.kind === "acid"
      ) {
        rows.push({
          name: nameOf(id),
          detail: "Coupled equilibrium · dissolved",
          value: fmt(amount) + " mmol",
        });
      }
    }
    const siEntries = Object.entries(coupled.saturationIndices).filter(
      ([, si]) => Number.isFinite(si),
    );
    for (const [solidId, si] of siEntries.slice(0, 4)) {
      rows.push({
        name: `SI (${nameOf(solidId)})`,
        detail:
          si > 0.05
            ? "Supersaturated (log₁₀ IAP/Ksp)"
            : si < -0.05
              ? "Undersaturated (log₁₀ IAP/Ksp)"
              : "At equilibrium (log₁₀ IAP/Ksp)",
        value: si.toFixed(2),
      });
    }
    const complexIds = ["Cu(NH3)4", "Zn(OH)4", "Ag(NH3)2"] as const;
    for (const cId of complexIds) {
      const amount = coupled.speciation[cId] || 0;
      if (amount > 1e-6) {
        rows.push({
          name: `Complex ${maskName(cId, "Complex ion")}`,
          detail: "Coupled equilibrium speciation",
          value: `${fmt(amount)} mmol`,
        });
      }
    }
  }

  return report(
    [
      {
        label: "pH (ideal)",
        value: currentPh !== null ? currentPh.toFixed(2) : "—",
      },
      {
        label: "pH (Davies)",
        value: coupled?.converged ? coupled.activityPh.toFixed(2) : "—",
      },
      { label: "Conductivity", value: `${fmt(conductivityMsCm, 2)} mS/cm` },
    ],
    rows,
    [
      "Ideal pH and conductivity use dissolved analytical totals with acid–base equilibrium. Davies pH and saturation indices include coupled solid and complex equilibria. Activity corrections are capped at I = 0.5 M.",
    ],
  );
}

export function analyzeRotavap(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, totalMmol, maskName, report } = ctx;
  return report(
    [
      { label: "Liquid volume", value: `${fmt(vessel.ml)} mL` },
      {
        label: "Solute species",
        value: String(totalMmol > 0 ? entries.length : 0),
      },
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

export function analyzeLyophilizer(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, maskName, report } = ctx;
  return report(
    [
      { label: "Solvent to sublimate", value: `${fmt(vessel.ml)} mL` },
      {
        label: "Non-volatile species",
        value: String(
          entries.filter(([id]) => !PURE_LIQUID_PROPS[id]?.volatile).length,
        ),
      },
      { label: "Current temp.", value: `${vessel.temp.toFixed(1)} °C` },
    ],
    entries.map(([id, amount], index) => ({
      name: maskName(id, `Component ${index + 1}`),
      detail: PURE_LIQUID_PROPS[id]?.volatile
        ? "Removed by vacuum sublimation"
        : "Retained in dry cake",
      value: `${fmt(amount)} mmol`,
    })),
    [
      "Sublimation removes water, volatile organic solvents, and dissolved gases while conserving non-volatile solutes and solids.",
    ],
  );
}

export function analyzeSps(ctx: InstrumentContext): InstrumentReport {
  const { vessel, report } = ctx;
  return report(
    [
      { label: "Selected vessel", value: vessel.label },
      { label: "Free space", value: `${fmt(vessel.cap - vessel.ml)} mL` },
      { label: "Solvent quality", value: "Dry & degassed" },
    ],
    [
      {
        name: "Ethanol (C₂H₅OH)",
        detail: "ρ = 0.789 g/mL · bp 78.4 °C",
        value: "25 mL disp.",
      },
      {
        name: "Methanol (CH₃OH)",
        detail: "ρ = 0.792 g/mL · bp 64.7 °C",
        value: "25 mL disp.",
      },
      {
        name: "Acetone (C₃H₆O)",
        detail: "ρ = 0.784 g/mL · bp 56.1 °C",
        value: "25 mL disp.",
      },
      {
        name: "Benzene (C₆H₆)",
        detail: "ρ = 0.876 g/mL · immiscible",
        value: "25 mL disp.",
      },
    ],
    [
      "Choose a dry, degassed organic solvent below to dispense with true molar density into the selected vessel.",
    ],
  );
}

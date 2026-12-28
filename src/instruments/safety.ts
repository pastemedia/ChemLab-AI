import { isSolidPhase } from "../chemistry.ts";
import { records } from "../graph.ts";
import {
  classifyWasteStream,
  CORROSIVE_IDS,
  FLAMMABLE_IDS,
  fmt,
  isActinoid,
  isAlkaliMetal,
  isHalogenElement,
  isHeavyOrToxic,
  OXIDIZER_IDS,
  VOLATILE_ORGS,
  type InstrumentContext,
} from "./helpers.ts";
import type { InstrumentReport, InstrumentRow } from "./types.ts";

export function analyzeGeneralEquipment(
  instrumentId: string,
  ctx: InstrumentContext,
): InstrumentReport {
  const { vessel, entries, maskName, report } = ctx;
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
      {
        label: "Atmosphere",
        value: vessel.atmosphere === "air" ? "Air" : vessel.atmosphere,
      },
      { label: "Temp.", value: `${vessel.temp.toFixed(1)} °C` },
    ],
    rows,
    notesMap[instrumentId] ?? ["Standard laboratory apparatus."],
  );
}

export function analyzeSafetyEquipment(
  instrumentId: string,
  ctx: InstrumentContext,
): InstrumentReport {
  const { vessel, allVessels, report } = ctx;
  const allKeys = new Set(allVessels.flatMap((v) => Object.keys(v.q)));
  const hasFlammable = [...allKeys].some(
    (id) => FLAMMABLE_IDS.has(id) || isAlkaliMetal(id),
  );
  const hasCorrosive = [...allKeys].some(
    (id) => CORROSIVE_IDS.has(id) || isHalogenElement(id),
  );
  const hasToxic = [...allKeys].some(
    (id) => isHeavyOrToxic(id) || isHalogenElement(id),
  );
  const hasActinoid = [...allKeys].some(isActinoid);
  const hasAlkali = [...allKeys].some(isAlkaliMetal);
  const hasOxidizer = [...allKeys].some(
    (id) => OXIDIZER_IDS.has(id) || isHalogenElement(id),
  );
  const hasGas =
    allVessels.some((v) => v.gas > 0) ||
    [...allKeys].some(
      (id) => records.get(id)?.properties["Lab form"] === "Gas" || id === "H2",
    );

  if (instrumentId === "fume-hood") {
    return report(
      [
        {
          label: "Volatile / gas risk",
          value:
            hasGas || hasFlammable || hasCorrosive || hasActinoid
              ? "High — keep sash low"
              : "Low",
        },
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
          detail: volatile
            ? "Contains volatile, gas, halogen, or reactive reagent"
            : "Non-volatile aqueous/solid",
          value: volatile ? "Use hood" : "Standard",
        };
      }),
      [
        "Always conduct acid–carbonate, volatile organic, halogen, alkali metal, and toxic gas operations inside a certified chemical fume hood.",
      ],
    );
  }

  if (instrumentId === "safety-cabinets") {
    return report(
      [
        {
          label: "Flammables / alkali",
          value: hasFlammable ? "Required" : "None",
        },
        {
          label: "Corrosives",
          value: hasCorrosive ? "Acid/base cabinet" : "None",
        },
        {
          label: "Toxics / rad",
          value: hasActinoid
            ? "Radioactive!"
            : hasToxic
              ? "Toxic cabinet"
              : "None",
        },
      ],
      [
        {
          name: "Flammables cabinet (yellow)",
          detail: hasAlkali
            ? "Water-reactive alkali metals (under oil) + solvents"
            : "Alcohols, acetone, benzene, gases",
          value: hasFlammable ? "Required" : "Standby",
        },
        {
          name: "Corrosives cabinet (blue/white)",
          detail: "Mineral acids, bases, ammonia, halogens",
          value: hasCorrosive ? "Required" : "Standby",
        },
        {
          name: "Oxidizers cabinet",
          detail: "Permanganate, nitrates, peroxides, halogens",
          value: hasOxidizer ? "Segregate!" : "Standby",
        },
        {
          name: "Toxics / heavy metals cabinet",
          detail: hasActinoid
            ? "Actinides require licensed radiation storage"
            : "Pb, Hg, Cd, As, Ba, Ag, Cu, Zn compounds",
          value: hasToxic ? "Required" : "Standby",
        },
      ],
      [
        "Never store oxidisers with flammable organics, strong acids with bases, or alkali metals near water.",
      ],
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
      [
        "Explosion-proof refrigerators remove internal ignition sources so volatile organic vapours cannot ignite.",
      ],
    );
  }

  if (instrumentId === "emergency") {
    return report(
      [
        {
          label: "Primary fire class",
          value: hasAlkali
            ? "Class D (dry sand/NaCl)"
            : hasFlammable
              ? "Class B (CO₂ / Dry)"
              : "Class A / B / C",
        },
        {
          label: "Metal / rad risk",
          value: hasActinoid
            ? "Radiation protocol"
            : hasAlkali
              ? "Water-reactive!"
              : "Standard",
        },
        {
          label: "Corrosive spill kit",
          value: hasCorrosive ? "Keep ready" : "Standby",
        },
      ],
      [
        {
          name: "Safety shower & eyewash",
          detail: "Flush splashes for 15 minutes immediately",
          value: "Ready",
        },
        {
          name: "Class B/C fire extinguisher",
          detail: "Flammable liquids & electrical fires",
          value: hasFlammable ? "Priority" : "Ready",
        },
        {
          name: "Class D extinguisher",
          detail: "Combustible / alkali metals (Li, Na, K, Mg, Zn)",
          value: hasAlkali ? "Priority!" : "Ready",
        },
        {
          name: "Fire blanket & chemical spill kit",
          detail: hasActinoid
            ? "Use HEPA / radiological containment"
            : "Neutralisers & absorbent pads",
          value: "Ready",
        },
      ],
      [
        "Simulation only. In a real laboratory, know emergency exits, pull stations, and SDS sheets before starting.",
      ],
    );
  }

  if (instrumentId === "ppe") {
    return report(
      [
        { label: "Minimum kit", value: "Coat + Goggles + Gloves" },
        {
          label: "Face shield / hood",
          value:
            hasCorrosive || hasGas || hasAlkali ? "Recommended" : "Optional",
        },
        {
          label: "Respirator / rad",
          value: hasActinoid
            ? "Rad/ALARA"
            : hasGas || hasToxic
              ? "Check exposure"
              : "Standard",
        },
      ],
      [
        {
          name: "Chemical splash goggles",
          detail: "Mandatory for all wet chemistry",
          value: "Required",
        },
        {
          name: "Lab coat (flame-resistant if flammables)",
          detail: "Full sleeve coverage",
          value: hasFlammable ? "FR Recommended" : "Required",
        },
        {
          name: "Nitrile / neoprene gloves",
          detail: "Inspect for pinholes; change on splash",
          value: hasCorrosive || hasToxic ? "Heavy nitrile" : "Required",
        },
        {
          name: "Face shield & respirator",
          detail: "Corrosives, halogens, toxic vapours & fine powders",
          value: hasCorrosive || hasToxic ? "Recommended" : "Standby",
        },
      ],
      [
        "PPE is the last line of defence after fume hoods, substitution, and proper engineering controls.",
      ],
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

import { liquidDensity } from "./graph.ts";
import { aqueous } from "./equilibrium.ts";
import {
  library,
  nameOf,
  PURE_LIQUID_PROPS,
  records,
  species,
  ChemGraph as G,
  stockForm,
  stockIds,
} from "./graph.ts";
import { AlchemistEngine, type EvaluateOptions, type Step } from "./engine.ts";
import { VESSEL_CAPACITIES } from "./equipment.ts";

export { library, nameOf, PURE_LIQUID_PROPS, species, stockForm };

export const ORGANIC_LOGP: Record<string, number> = {
  "ref:C6H6": 2.13,
  "ref:C8H11N": 1.41,
  "ref:C9H8O4": 1.19,
  "ref:C8H10N4O2": -0.07,
  "ref:C3H6O": -0.24,
  "ref:C2H5OH": -0.31,
  "ref:CH3OH": -0.77,
  "ref:C3H6O3": -0.72,
  "ref:C2H2O4": -1.7,
  "ref:C6H8O7": -1.64,
  "ref:C3H8O3": -1.76,
  "ref:CH4N2O": -2.11,
  "ref:C6H12O6": -3.24,
  "ref:C12H22O11": -3.7,
  "ref:CH3COOC2H5": 0.73,
  "ref:C7H6O3": 2.26,
  "ref:C4H6O3": -0.58,
  "ref:C7H6O2": 1.87,
  "ref:C3H8O": 0.05,
  "ref:C2H4O": -0.34,
  HAc: -0.17,
};

export function pureLiquidVolumeMl(
  quantities: Record<string, number>,
  filter?: (prop: (typeof PURE_LIQUID_PROPS)[string]) => boolean,
) {
  let vol = 0;
  for (const [id, mmol] of Object.entries(quantities)) {
    const density = liquidDensity(id);
    if (!density) continue;
    if (filter && (!PURE_LIQUID_PROPS[id] || !filter(PURE_LIQUID_PROPS[id])))
      continue;
    const mass = G.get(id)?.mass ?? 0;
    if (mass > 0 && density > 0) {
      vol += (mmol * mass) / (density * 1000);
    }
  }
  return vol;
}

export function effectiveWaterMl(currentVessel: {
  ml: number;
  q: Record<string, number>;
}) {
  const water = currentVessel.ml - pureLiquidVolumeMl(currentVessel.q);
  return water > 1e-9 ? water : 0;
}

export function immiscibleOrganicMl(currentVessel: {
  ml: number;
  q: Record<string, number>;
}) {
  return pureLiquidVolumeMl(currentVessel.q, (prop) => !prop.miscible);
}

export function isBiphasic(currentVessel: {
  ml: number;
  q: Record<string, number>;
}) {
  return (
    effectiveWaterMl(currentVessel) > 0.01 &&
    immiscibleOrganicMl(currentVessel) > 0.01
  );
}

export const solid = (reagentIndex: number) =>
  stockForm(reagentIndex) === "Solid";

export const usesMmol = (reagentIndex: number) => {
  const form = stockForm(reagentIndex);
  return form === "Solid" || form === "Gas";
};

export const fmt = (value: number) =>
  value && Math.abs(value) < 0.0001
    ? Number(value.toPrecision(3))
    : Number(value.toFixed(4));

export function vessel(type: string, id: number, x: number, z: number) {
  return {
    type,
    id,
    x,
    z,
    label:
      type +
      " " +
      String.fromCharCode(65 + (id % 26)) +
      (id >= 26 ? Math.floor(id / 26) : ""),
    cap: VESSEL_CAPACITIES[type] || 250,
    ml: 0,
    temp: 22,
    q: {} as Record<string, number>,
    events: [] as string[],
    steps: [] as Step[],
    notes: [] as string[],
    status: "empty",
    frozen: false,
    atmosphere: "air" as "air" | "N2" | "Ar",
    mystery: false,
    last: "Ready for a reagent",
    gas: 0,
    rotation: 0,
    elapsedSec: 0,
    warning: "",
  };
}

export type Vessel = ReturnType<typeof vessel>;

export function ph(currentVessel: Vessel) {
  return currentVessel.frozen ? null : (aqueous(currentVessel)?.ph ?? null);
}

export function tint(currentVessel: Vessel) {
  const quantities = currentVessel.q;
  const currentPh = ph(currentVessel) ?? 7;
  if (currentVessel.frozen) return "#eafaff";

  const shade = (id: string) => {
    const fraction = Math.min(
      1,
      Math.sqrt(quantities[id] / currentVessel.ml / 0.1),
    );
    const baseHex = G.colours[id][1];
    return (
      "#" +
      [1, 3, 5]
        .map((offset) =>
          Math.round(
            parseInt(baseHex.slice(offset, offset + 2), 16) * fraction +
              232 * (1 - fraction),
          )
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };

  return quantities.MnO4
    ? shade("MnO4")
    : quantities.PhPh && currentPh > G.windows.PhPh[0]
      ? "#ff339e"
      : quantities.BTB
        ? currentPh < G.windows.BTB[0]
          ? "#ffcd1e"
          : currentPh > G.windows.BTB[1]
            ? "#106eed"
            : "#1cc481"
        : quantities.MO
          ? currentPh < G.windows.MO[0]
            ? "#f53f2c"
            : currentPh > G.windows.MO[1]
              ? "#ffd324"
              : "#ff862a"
          : quantities["Cu(NH3)4"]
            ? shade("Cu(NH3)4")
            : quantities.Cu
              ? shade("Cu")
              : quantities.Fe3
                ? shade("Fe3")
                : quantities.Fe
                  ? shade("Fe")
                  : "#b6def9";
}

const SOLID_COLORS: Record<string, string> = {
  Cu_s: "#bd643d",
  "Cu(OH)₂_s": "#39bcef",
  "Fe(OH)₃_s": "#a64a20",
  AgI_s: "#ffdf4e",
  salt_s: "#fffefa",
  "ref:Fe2O3": "#a64a20",
  "ref:CuO": "#3c414d",
  "ref:CuSO4·5H2O": "#229af8",
  "element:Au": "#d9b44a",
  "element:S": "#e6d24c",
  "element:C": "#3b3e47",
};

export function isSolidPhase(id: string) {
  if (id.endsWith("_s")) return true;
  if (id.startsWith("custom:"))
    return records.get(id)?.properties["Lab form"] === "Solid";
  if (id.startsWith("ref:") || id.startsWith("element:")) {
    return records.get(id)?.properties["Lab form"] === "Solid";
  }
  return false;
}

// Choose the dominant solid phase by mmol so trace precipitates do not mask bulk solids.
export function sediment(currentVessel: Vessel) {
  let dominantSolid = "";
  let maxAmount = 0;
  for (const [id, amount] of Object.entries(currentVessel.q)) {
    if (isSolidPhase(id) && amount > maxAmount) {
      dominantSolid = id;
      maxAmount = amount;
    }
  }
  if (!dominantSolid) return "";
  if (SOLID_COLORS[dominantSolid]) return SOLID_COLORS[dominantSolid];
  if (dominantSolid in species) return "#7b8293";
  if (dominantSolid.startsWith("element:")) return "#7b8293";
  return "#fffefa";
}

// Amounts in mmol. Solvent volume is additive. Gases leave open vessels.
export function react(currentVessel: Vessel, options?: EvaluateOptions) {
  Object.assign(
    currentVessel,
    AlchemistEngine.evaluate(currentVessel, options),
  );
}

function freezingPointC(currentVessel: {
  ml: number;
  q: Record<string, number>;
}) {
  const waterMl = effectiveWaterMl(currentVessel);
  if (waterMl <= 1e-9) return -Infinity;
  let dissolvedMmol = 0;
  for (const [id, mmol] of Object.entries(currentVessel.q)) {
    if (isSolidPhase(id) || PURE_LIQUID_PROPS[id]) continue;
    dissolvedMmol += mmol;
  }
  const deltaTf = Math.min(20, 1.86 * (dissolvedMmol / waterMl));
  return -deltaTf;
}

function isGasSpecies(id: string) {
  return (
    id === "CO2" ||
    id === "H2" ||
    records.get(id)?.properties["Lab form"] === "Gas"
  );
}

export function bath(
  currentVessel: Vessel,
  targetTemp: number,
  pressurized = false,
  options?: EvaluateOptions,
) {
  const maxTemp = pressurized ? 150 : 100;
  if (
    !Number.isFinite(targetTemp) ||
    targetTemp < -20 ||
    targetTemp > maxTemp
  ) {
    throw Error("Outside bath range");
  }
  const waterMl = effectiveWaterMl(currentVessel);
  const fp = freezingPointC(currentVessel);
  const wasFrozen = currentVessel.frozen;
  currentVessel.temp = targetTemp;
  currentVessel.frozen = waterMl > 0 && targetTemp < fp;
  react(currentVessel, options);
  if (wasFrozen !== currentVessel.frozen) {
    currentVessel.last = currentVessel.frozen ? "Freezing" : "Melting";
    currentVessel.events = [
      currentVessel.last +
        "|" +
        (currentVessel.frozen ? "H₂O (l) → H₂O (s)" : "H₂O (s) → H₂O (l)") +
        (fp < -0.01
          ? `|Freezing-point depression lowers Tf to ${fp.toFixed(2)} °C.`
          : "|Pure water at 1 atm. The bath supplies or removes latent heat."),
    ];
  }
}

function mix(
  target: Vessel,
  volumeMl: number,
  incomingTemp: number,
  incomingQuantities: Record<string, number>,
  options?: EvaluateOptions,
) {
  if (target.frozen) throw Error("Melt the ice before adding a reagent.");
  if (
    !Number.isFinite(volumeMl) ||
    volumeMl < 0 ||
    volumeMl + target.ml > target.cap + 1e-7
  ) {
    throw Error("Not enough space in " + target.label);
  }
  if (volumeMl) {
    target.temp =
      (target.temp * target.ml + volumeMl * incomingTemp) /
      (target.ml + volumeMl);
  }
  target.ml += volumeMl;
  for (const id in incomingQuantities) {
    target.q[id] = (target.q[id] || 0) + incomingQuantities[id];
  }
  react(target, options);
}

// Stock dissociation ratios are constant for the lifetime of the graph.
const stockUnits = stockIds.map((id) => {
  const stock = G.get(id);
  const parts = stock.links
    .filter((linkItem) => linkItem.label === "Dissociates into")
    .map((linkItem) => linkItem.id);
  return parts.length
    ? parts.flatMap((partId) => {
        const partSpecies = G.get(partId);
        const uniqueElement = Object.keys(partSpecies.counts).find(
          (element) =>
            parts.filter((otherId) => G.get(otherId).counts[element]).length ===
            1,
        )!;
        return Array(
          stock.counts[uniqueElement] / partSpecies.counts[uniqueElement],
        ).fill(partId);
      })
    : stock.id === "H2O"
      ? []
      : [stock.id];
});

export function add(
  target: Vessel,
  reagentIndex: number,
  quantity: number,
  options?: EvaluateOptions,
) {
  if (!Number.isFinite(quantity) || !(quantity > 0)) {
    throw Error("Choose a positive quantity");
  }
  const units = stockUnits[reagentIndex];
  if (!units) throw Error("Unknown reagent");

  const form = stockForm(reagentIndex);
  const isAmountUnit = usesMmol(reagentIndex);
  let multiplier = isAmountUnit
    ? 1
    : form === "Indicator solution"
      ? 0.001
      : form === "Pure liquid"
        ? 1
        : 0.1;

  if (form === "Pure liquid" && units.length === 1) {
    const density = liquidDensity(units[0]);
    const mass = G.get(units[0])?.mass ?? 0;
    if (density && mass > 0) {
      multiplier = (density * 1000) / mass;
    }
  }

  const incoming: Record<string, number> = {};
  for (const id of units) {
    incoming[id] = (incoming[id] || 0) + quantity * multiplier;
  }
  mix(target, isAmountUnit ? 0 : quantity, 22, incoming, options);
}

export function transfer(
  source: Vessel,
  target: Vessel,
  volumeMl: number,
  options?: EvaluateOptions,
) {
  if (source.frozen) throw Error("Melt the ice before pouring.");
  if (
    !Number.isFinite(volumeMl) ||
    volumeMl <= 0 ||
    volumeMl > source.ml ||
    source === target
  ) {
    throw Error("Choose a valid volume and a different vessel");
  }

  const incoming: Record<string, number> = {};
  const fraction = volumeMl / source.ml;
  for (const id in source.q) {
    if (!isSolidPhase(id)) incoming[id] = source.q[id] * fraction;
  }

  mix(target, volumeMl, source.temp, incoming, options);

  for (const id in incoming) {
    source.q[id] -= incoming[id];
    if (source.q[id] <= 0) delete source.q[id];
  }
  source.ml -= volumeMl;

  // A saturated source may still have undissolved crystals after decanting.
  if (source.ml && source.q.salt_s) {
    react(source, options);
    if (source.steps.length) return;
  }
  if (!source.ml && !Object.keys(source.q).length) source.warning = "";
  source.events = [];
  source.steps = [];
  source.notes = [];
  source.status = "transferred";
  source.last = "Liquid transferred";
  source.gas = 0;
}

export function evaporate(
  target: Vessel,
  removeMl: number,
  options?: EvaluateOptions,
) {
  if (target.frozen) throw Error("Melt the ice before evaporating.");
  if (
    !Number.isFinite(removeMl) ||
    removeMl <= 0 ||
    removeMl > target.ml + 1e-9
  ) {
    throw Error("Choose a valid volume to evaporate.");
  }

  const oldMl = target.ml;
  let remainingToRemove = Math.min(removeMl, oldMl);
  const removedVolatiles: string[] = [];

  // Volatile pure liquids evaporate before water in ascending boiling-point order.
  const volatileEntries = Object.keys(target.q)
    .filter((id) => PURE_LIQUID_PROPS[id]?.volatile)
    .sort((a, b) => PURE_LIQUID_PROPS[a].bp - PURE_LIQUID_PROPS[b].bp);

  for (const id of volatileEntries) {
    if (remainingToRemove <= 1e-12) break;
    const prop = PURE_LIQUID_PROPS[id];
    const mass = G.get(id)?.mass ?? 0;
    if (mass <= 0) continue;
    const currentMmol = target.q[id] || 0;
    const currentVolMl = (currentMmol * mass) / (prop.density * 1000);
    if (currentVolMl <= 1e-12) continue;
    const takeMl = Math.min(currentVolMl, remainingToRemove);
    const takeMmol = (takeMl * prop.density * 1000) / mass;
    const leftMmol = currentMmol - takeMmol;
    if (leftMmol <= 1e-9) {
      delete target.q[id];
      removedVolatiles.push(nameOf(id));
    } else {
      target.q[id] = leftMmol;
    }
    remainingToRemove -= takeMl;
  }

  const nextMl = oldMl - removeMl;
  target.ml = nextMl < 1e-9 ? 0 : nextMl;

  // Strip dissolved gases proportionally (completely when evaporated dry).
  const gasKeepRatio = target.ml === 0 ? 0 : Math.max(0, target.ml / oldMl);
  for (const id of Object.keys(target.q)) {
    if (!isGasSpecies(id)) continue;
    const left = target.q[id] * gasKeepRatio;
    if (left <= 1e-9) delete target.q[id];
    else target.q[id] = left;
  }

  if (target.ml > 0 && effectiveWaterMl(target) > 0) {
    react(target, options);
    if (!target.steps.length) {
      target.last = removedVolatiles.length
        ? `Evaporated ${removedVolatiles.join(", ")} & solvent`
        : "Concentrated by evaporation";
    }
  } else if (target.ml > 0) {
    target.events = [];
    target.steps = [];
    target.notes = [];
    target.gas = 0;
    target.status = "unchanged";
    target.last = removedVolatiles.length
      ? `Evaporated ${removedVolatiles.join(", ")}`
      : "Concentrated by evaporation";
  } else {
    target.events = [];
    target.steps = [];
    target.notes = [];
    target.gas = 0;
    target.status = Object.keys(target.q).length ? "dry" : "empty";
    target.last = Object.keys(target.q).length
      ? "Evaporated to dry residue"
      : "Empty vessel";
  }
}

export function lyophilize(target: Vessel) {
  if (target.ml <= 0) throw Error("No liquid solvent to freeze-dry.");
  for (const id of Object.keys(target.q)) {
    if (PURE_LIQUID_PROPS[id]?.volatile || isGasSpecies(id)) {
      delete target.q[id];
    }
  }
  target.ml = 0;
  target.frozen = false;
  target.temp = 22;
  target.events = [];
  target.steps = [];
  target.notes = [];
  target.gas = 0;
  target.status = Object.keys(target.q).length ? "dry" : "empty";
  target.last = Object.keys(target.q).length
    ? "Freeze-dried to dry residue"
    : "Empty vessel";
}

export function extractPhase(
  source: Vessel,
  target: Vessel,
  phase: "aqueous" | "organic",
) {
  if (source.frozen) throw Error("Melt the ice before separating phases.");
  if (source === target) throw Error("Choose a different destination vessel.");
  if (!isBiphasic(source)) {
    throw Error(
      "Mixture is not biphasic (requires water and an immiscible solvent).",
    );
  }

  const waterMl = effectiveWaterMl(source);
  const orgMl = immiscibleOrganicMl(source);
  const moveMl = phase === "aqueous" ? waterMl : orgMl;
  if (moveMl > target.cap - target.ml + 1e-7) {
    throw Error("Not enough space in " + target.label);
  }

  const incoming: Record<string, number> = {};
  for (const [id, mmol] of Object.entries(source.q)) {
    if (isSolidPhase(id) && !(id in ORGANIC_LOGP)) continue;
    const prop = PURE_LIQUID_PROPS[id];
    if (prop) {
      const goesToOrg = !prop.miscible;
      if ((phase === "organic") === goesToOrg) incoming[id] = mmol;
      continue;
    }
    const charge = G.get(id)?.charge ?? 0;
    if (charge !== 0) {
      if (phase === "aqueous") incoming[id] = mmol;
      continue;
    }
    const logP = ORGANIC_LOGP[id] ?? -2;
    const kd = 10 ** logP;
    const fOrg = (kd * orgMl) / (waterMl + kd * orgMl);
    incoming[id] = mmol * (phase === "organic" ? fOrg : 1 - fOrg);
  }

  mix(target, moveMl, source.temp, incoming);

  for (const [id, moved] of Object.entries(incoming)) {
    const left = (source.q[id] || 0) - moved;
    if (left <= 1e-9) delete source.q[id];
    else source.q[id] = left;
  }
  source.ml = Math.max(0, source.ml - moveMl);
  react(source);
  source.last = `Separated ${phase} layer`;
}

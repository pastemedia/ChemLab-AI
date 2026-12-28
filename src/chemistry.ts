import { aqueous } from "./equilibrium.ts";
import {
  library,
  nameOf,
  records,
  species,
  ChemGraph as G,
  stockForm,
  stockIds,
} from "./graph.ts";
import { AlchemistEngine, type Step } from "./engine.ts";
import { VESSEL_CAPACITIES } from "./equipment.ts";

export { library, nameOf, species, stockForm };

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
    last: "Ready for a reagent",
    gas: 0,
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
export function react(currentVessel: Vessel) {
  Object.assign(currentVessel, AlchemistEngine.evaluate(currentVessel));
}

export function bath(currentVessel: Vessel, targetTemp: number) {
  if (!Number.isFinite(targetTemp) || targetTemp < -10 || targetTemp > 95) {
    throw Error("Outside bath range");
  }
  if (targetTemp <= 0 && Object.keys(currentVessel.q).length) {
    throw Error("Freezing is supported for pure water only.");
  }
  const wasFrozen = currentVessel.frozen;
  currentVessel.temp = targetTemp;
  currentVessel.frozen = targetTemp < G.water.freeze;
  react(currentVessel);
  if (wasFrozen !== currentVessel.frozen) {
    currentVessel.last = currentVessel.frozen ? "Freezing" : "Melting";
    currentVessel.events = [
      currentVessel.last +
        "|" +
        (currentVessel.frozen ? "H₂O (l) → H₂O (s)" : "H₂O (s) → H₂O (l)") +
        "|Pure water at 1 atm. The bath supplies or removes latent heat.",
    ];
  }
}

function mix(
  target: Vessel,
  volumeMl: number,
  incomingTemp: number,
  incomingQuantities: Record<string, number>,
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
  react(target);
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
            parts.filter((otherId) => G.get(otherId).counts[element]).length === 1,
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
) {
  if (!Number.isFinite(quantity) || !(quantity > 0)) {
    throw Error("Choose a positive quantity");
  }
  const units = stockUnits[reagentIndex];
  if (!units) throw Error("Unknown reagent");

  const form = stockForm(reagentIndex);
  const isAmountUnit = usesMmol(reagentIndex);
  const multiplier = isAmountUnit
    ? 1
    : form === "Indicator solution"
      ? 0.001
      : form === "Pure liquid"
        ? 1
        : 0.1;

  const incoming: Record<string, number> = {};
  for (const id of units) {
    incoming[id] = (incoming[id] || 0) + quantity * multiplier;
  }
  mix(target, isAmountUnit ? 0 : quantity, 22, incoming);
}

export function transfer(source: Vessel, target: Vessel, volumeMl: number) {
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

  mix(target, volumeMl, source.temp, incoming);

  for (const id in incoming) {
    source.q[id] -= incoming[id];
    if (source.q[id] <= 0) delete source.q[id];
  }
  source.ml -= volumeMl;

  // A saturated source may still have undissolved crystals after decanting.
  if (source.ml && source.q.salt_s) {
    react(source);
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

export function evaporate(target: Vessel, removeMl: number) {
  if (target.frozen) throw Error("Melt the ice before evaporating.");
  if (
    !Number.isFinite(removeMl) ||
    removeMl <= 0 ||
    removeMl > target.ml + 1e-9
  ) {
    throw Error("Choose a valid volume to evaporate.");
  }
  const nextMl = target.ml - removeMl;
  target.ml = nextMl < 1e-9 ? 0 : nextMl;
  if (target.ml > 0) {
    react(target);
    if (!target.steps.length) {
      target.last = "Concentrated by evaporation";
    }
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

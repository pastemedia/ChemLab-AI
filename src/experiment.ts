import { estimateConductivity } from "./instruments/physical.ts";
import {
  effectiveWaterMl,
  add,
  bath,
  isSolidPhase,
  transfer,
  usesMmol,
  type Vessel,
} from "./chemistry.ts";
import {
  dispenseCustomReagent,
  registerCustomReagent,
} from "./customReagents.ts";
import type { Lab } from "./data.ts";
import { aqueous } from "./equilibrium.ts";
import { records, library, stockIds } from "./graph.ts";
import { stepBenchKinetics } from "./kinetics.ts";

export const version = "bench-1.0";
export type Protocol = {
  feed: string;
  dose: number;
  count: number;
  seconds: number;
  temperature: number | null;
  pressure: number;
  rpm: number;
  ambient: number | null;
  compareTemp: number | null;
  seed: number;
  noise: number;
  offset: number;
  resolution: number;
};
export const initial: Protocol = {
  feed: "",
  dose: 1,
  count: 20,
  seconds: 5,
  temperature: null,
  pressure: 101.325,
  ambient: null,
  rpm: 0,
  compareTemp: null,
  seed: 42,
  noise: 0,
  offset: 0,
  resolution: 0,
};
export function feeds(lab: Lab, id: number) {
  return [
    {
      value: "",
      label: "Observe without adding",
      unit: "",
      source: undefined as Vessel | undefined,
    },
    ...lab.items
      .filter((v) => v.id !== id && v.ml && !v.mystery)
      .map((source) => ({
        value: "v" + source.id,
        label: source.label + " · " + source.ml.toFixed(2) + " mL",
        unit: "mL",
        source,
      })),
    ...lab.customReagents.map((r) => ({
      value: r.id,
      label: r.name + " · custom",
      unit: r.unit === "solid" ? "mmol" : "mL",
      source: undefined,
    })),
    ...library.map(([formula, name], i) => ({
      value: stockIds[i],
      label: formula + " · " + name,
      unit: usesMmol(i) ? "mmol" : "mL",
      source: undefined,
    })),
  ];
}
export const axes = {
  pH: "pH",
  temp: "Temperature (°C)",
  volume: "Liquid (mL)",
  gas: "Gas released (mL)",
  CO2: "CO₂ evolved (mmol)",
  H2: "H₂ evolved (mmol)",
  O2: "O₂ evolved (mmol)",
  conductivity: "Conductivity (mS/cm)",
  density: "Liquid density (g/mL)",
  solid: "Solids (g)",
  ionic: "Ionic strength (M)",
  head: "Headspace (mL)",
  heat: "Reaction heat (J)",
};
export type Job = { lab: Lab; id: number; protocol: Protocol };
export function simulate({ lab, id, protocol: p }: Job) {
  const v = structuredClone(lab.items.find((item) => item.id === id));
  const feed = feeds(lab, id).find((f) => f.value === p.feed);
  if (!v || v.mystery || !feed || lab.assignment)
    throw Error("Select a known vessel and valid feed.");
  if (
    !Number.isInteger(p.count) ||
    p.count < 1 ||
    p.count > 200 ||
    !Number.isFinite(p.seconds) ||
    p.seconds < 0 ||
    p.seconds > 3600 ||
    !Number.isFinite(p.pressure) ||
    p.pressure < 10 ||
    p.pressure > 500 ||
    !Number.isFinite(p.dose) ||
    p.dose <= 0 ||
    p.dose > 10000 ||
    !Number.isInteger(p.seed) ||
    ![p.noise, p.offset, p.resolution].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 10000,
    ) ||
    p.noise < 0 ||
    p.resolution < 0 ||
    (p.resolution > 0 && p.resolution < 1e-9)
  )
    throw Error(
      "Check the run settings. Use 1–200 intervals, 0–3600 seconds and 10–500 kPa.",
    );
  if (!p.feed && !v.ml && !Object.keys(v.q).length)
    throw Error("Choose a feed or add a sample before observing.");
  const source = structuredClone(feed.source);
  const custom = lab.customReagents.find((r) => r.id === p.feed);
  for (const r of lab.customReagents) registerCustomReagent(r);
  const index = stockIds.indexOf(p.feed);
  const opts = { deferSlowKinetics: true };
  if (
    !Number.isFinite(p.rpm) ||
    p.rpm < 0 ||
    p.rpm > 1500 ||
    [p.ambient, p.compareTemp].some(
      (t) => t !== null && (!Number.isFinite(t) || t < 0 || t > 95),
    )
  )
    throw Error("Check bath and stirrer settings.");
  let gas = 0,
    heat = 0,
    CO2 = 0,
    H2 = 0,
    O2 = 0;
  const wasEmpty = !v.ml;
  const unsupported = v.status === "unknown" ? v.last : null;
  const frames = [];
  for (let i = 0; i <= p.count; i++) {
    if (i) {
      v.gas = 0;
      v.steps = [];
      v.events = [];
      v.last = unsupported ?? "No modelled change";
      v.status = unsupported ? "unknown" : "unchanged";
      if (i === 1 && p.temperature !== null && v.ml > 0)
        bath(v, p.temperature, false, opts);
      const prep = structuredClone(v);
      if (source) {
        if (source.ml + 1e-9 < p.dose)
          throw Error("Not enough liquid in " + source.label);
        transfer(source, v, Math.min(source.ml, p.dose), opts);
      } else if (custom) dispenseCustomReagent(v, custom, p.dose, opts);
      else if (index >= 0) add(v, index, p.dose, opts);
      if (p.feed) {
        v.steps.unshift(...prep.steps);
        v.events.unshift(...prep.events);
        v.gas += prep.gas;
      }
      heat += v.steps.reduce((s, x) => s + x.heat, 0);
      if (i === 1 && p.temperature !== null && wasEmpty && v.ml) {
        const added = structuredClone(v);
        bath(v, p.temperature, false, opts);
        v.steps.unshift(...added.steps);
        v.events.unshift(...added.events);
        v.gas += added.gas;
        heat += v.steps
          .slice(added.steps.length)
          .reduce((s, x) => s + x.heat, 0);
      }
      for (const step of v.steps)
        for (const out of step.outputs) {
          if (out.id === "CO2") CO2 += out.mmol;
          if (out.id === "H2") H2 += out.mmol;
        }
      const before = v.temp,
        peroxide = v.q["ref:H2O2"] ?? 0,
        zinc = v.q.Zn_s ?? 0;
      const result = stepBenchKinetics(v, p.seconds);
      heat += (v.temp - before) * 4.184 * Math.max(1, v.ml);
      O2 += (peroxide - (v.q["ref:H2O2"] ?? 0)) / 2;
      H2 += zinc - (v.q.Zn_s ?? 0);
      if (p.ambient !== null && v.ml && !v.frozen) {
        // Newton cooling with a teaching estimate of thermal conductance in W/K.
        const conductance = 0.35 + 0.025 * Math.sqrt(p.rpm);
        v.temp =
          p.ambient +
          (v.temp - p.ambient) *
            Math.exp((-p.seconds * conductance) / (4.184 * v.ml));
      }
      if (!result.advancedSec) v.elapsedSec += p.seconds;
      gas += (v.gas * 8.314462618 * (v.temp + 273.15)) / p.pressure;
    }
    const solid = Object.entries(v.q).reduce(
      (s, [key, n]) =>
        s +
        (isSolidPhase(key) ? (n * (records.get(key)?.mass ?? 0)) / 1000 : 0),
      0,
    );
    const eq = v.frozen ? null : aqueous(v);
    const dissolved = Object.entries(v.q).filter(([key]) => !isSolidPhase(key));
    const mass =
      effectiveWaterMl(v) +
      dissolved.reduce(
        (s, [key, n]) => s + (n * (records.get(key)?.mass ?? 0)) / 1000,
        0,
      );
    const values: Record<string, number | null> = {
      CO2,
      H2,
      O2,
      density: v.ml && !v.frozen ? mass / v.ml : null,
      conductivity: eq ? estimateConductivity(eq, dissolved) : null,
      pH: eq?.ph ?? null,
      temp: v.temp,
      volume: v.ml,
      gas,
      solid,
      ionic: eq?.ionicStrength ?? null,
      head: v.cap - v.ml,
      heat,
    };
    if (v.ml > 0)
      for (const [key, n] of Object.entries(v.q))
        if (!isSolidPhase(key)) values["M:" + key] = n / v.ml;
    if (eq) {
      // Formal inventory and equilibrium concentrations differ for buffers.
      const factor = eq.waterMl / v.ml;
      values["M:H"] = eq.hydrogen * factor;
      values["M:OH"] = eq.hydroxide * factor;
      if (v.q.Ac || v.q.HAc) {
        values["M:Ac"] = eq.acetate * factor;
        values["M:HAc"] = Math.max(
          0,
          ((v.q.Ac || 0) + (v.q.HAc || 0)) / v.ml - values["M:Ac"],
        );
      }
      if (v.q.NH4 || v.q["ref:NH3"]) {
        values["M:NH4"] = eq.ammonium * factor;
        values["M:ref:NH3"] = Math.max(
          0,
          ((v.q.NH4 || 0) + (v.q["ref:NH3"] || 0)) / v.ml - values["M:NH4"],
        );
      }
      if (v.q.HCO3 || v.q.CO3) {
        values["M:HCO3"] = eq.bicarbonate * factor;
        values["M:CO3"] = eq.carbonate * factor;
      }
    }
    if (Object.values(values).some((n) => n !== null && !Number.isFinite(n)))
      throw Error("Numerical limit reached. Reduce the step size.");
    frames.push({
      v: structuredClone(v),
      source: structuredClone(source),
      values,
      time: i * p.seconds,
      dose: p.feed ? i * p.dose : 0,
    });
  }
  return frames;
}
export type Frame = ReturnType<typeof simulate>[number];
export function reading(f: Frame, key: string, p: Protocol, i: number) {
  const ideal =
    f.values[key] ?? (key.startsWith("M:") && f.v.ml > 0 ? 0 : null);
  if (ideal === null) return null;
  let n = (p.seed + Math.imul(i + 1, 0x9e3779b9)) | 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  const value =
    ideal + p.offset + (((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1) * p.noise;
  return p.resolution ? Math.round(value / p.resolution) * p.resolution : value;
}

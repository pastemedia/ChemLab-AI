import { library, nameOf, species, ChemGraph as G, stockIds } from "./graph.ts";
import { AlchemistEngine, type Step } from "./engine.ts";
export { library, nameOf, species };
export const solid = (i: number) =>
  ["Metals", "Solids"].includes(library[i][2]);
export const fmt = (n: number) => Number(n.toFixed(4));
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
    cap:
      { Beaker: 250, Flask: 250, "Test tube": 30, Cylinder: 100 }[type] || 250,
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
export function ph(v: Vessel) {
  const q = v.q,
    h = ((q.H || 0) - (q.OH || 0)) / v.ml;
  if (!v.ml || v.frozen) return null;
  if (h > 1e-10) return -Math.log10(h);
  if (h < -1e-10) return 14 + Math.log10(-h);
  if (q.HAc && q.Ac) return -Math.log10((G.acids.acetate * q.HAc) / q.Ac);
  if (q.HAc) {
    const k = G.acids.acetate;
    return -Math.log10((Math.sqrt(k * k + (4 * k * q.HAc) / v.ml) - k) / 2);
  }
  if (q.Ac)
    return (
      14 + Math.log10(Math.sqrt(((1e-14 / G.acids.acetate) * q.Ac) / v.ml))
    );
  if (q.CO3 && q.HCO3) return -Math.log10((G.acids.carbonate * q.HCO3) / q.CO3);
  if (q.CO3)
    return (
      14 + Math.log10(Math.sqrt(((1e-14 / G.acids.carbonate) * q.CO3) / v.ml))
    );
  if (q.HCO3) return 8.3;
  if (q.Fe3) return 2;
  if (q.Cu) return 4.5;
  if (q.Zn || q.Fe) return 5;
  return 7;
}
export function tint(v: Vessel) {
  const q = v.q,
    p = ph(v) ?? 7;
  if (v.frozen) return "#eafaff";
  const shade = (id: string) => {
    const t = Math.min(1, Math.sqrt(q[id] / v.ml / 0.1));
    const base = G.colours[id][1];
    return (
      "#" +
      [1, 3, 5]
        .map((i) =>
          Math.round(parseInt(base.slice(i, i + 2), 16) * t + 232 * (1 - t))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  return q.MnO4
    ? shade("MnO4")
    : q.PhPh && p > G.windows.PhPh[0]
      ? "#ff339e"
      : q.BTB
        ? p < G.windows.BTB[0]
          ? "#ffcd1e"
          : p > G.windows.BTB[1]
            ? "#106eed"
            : "#1cc481"
        : q.MO
          ? p < G.windows.MO[0]
            ? "#f53f2c"
            : p > G.windows.MO[1]
              ? "#ffd324"
              : "#ff862a"
          : q.Cu
            ? shade("Cu")
            : q.Fe3
              ? shade("Fe3")
              : q.Fe
                ? shade("Fe")
                : "#b6def9";
}
export function sediment(v: Vessel) {
  let s = Object.keys(v.q).find((s) => s.endsWith("_s"));
  return !s
    ? ""
    : s.startsWith("Cu_")
      ? "#bd643d"
      : s.startsWith("Cu")
        ? "#39bcef"
        : s.startsWith("Fe(") && s.includes("₃")
          ? "#a64a20"
          : s === "AgI_s"
            ? "#ffdf4e"
            : species[s] && s !== "salt_s"
              ? "#7b8293"
              : "#fffefa";
}
// Amounts in mmol. Solvent volume is additive. Gases leave open vessels.
export function react(v: Vessel) {
  Object.assign(v, AlchemistEngine.evaluate(v));
}
export function bath(v: Vessel, t: number) {
  if (!Number.isFinite(t) || t < -10 || t > 95)
    throw Error("Outside bath range");
  if (t <= 0 && Object.keys(v.q).length)
    throw Error("Freezing is supported for pure water only.");
  const frozen = v.frozen;
  v.temp = t;
  v.frozen = t < G.water.freeze;
  react(v);
  if (frozen !== v.frozen) {
    v.last = v.frozen ? "Freezing" : "Melting";
    v.events = [
      v.last +
        "|" +
        (v.frozen ? "H₂O (l) → H₂O (s)" : "H₂O (s) → H₂O (l)") +
        "|Pure water at 1 atm. The bath supplies or removes latent heat.",
    ];
  }
}
function mix(v: Vessel, ml: number, temp: number, q: Record<string, number>) {
  if (v.frozen) throw Error("Melt the ice before adding a reagent.");
  if (!Number.isFinite(ml) || ml < 0 || ml + v.ml > v.cap + 1e-7)
    throw Error("Not enough space in " + v.label);
  if (ml) v.temp = (v.temp * v.ml + ml * temp) / (v.ml + ml);
  v.ml += ml;
  for (let k in q) v.q[k] = (v.q[k] || 0) + q[k];
  react(v);
}
export function add(v: Vessel, i: number, n: number) {
  if (!Number.isFinite(n) || !(n > 0))
    throw Error("Choose a positive quantity");
  const q: Record<string, number> = {};
  const stock = G.get(stockIds[i]);
  const parts = stock.links
    .filter((l) => l.label === "Dissociates into")
    .map((l) => l.id);
  const units = parts.length
    ? parts.flatMap((k) => {
        const species = G.get(k);
        const el = Object.keys(species.counts).find(
          (el) => parts.filter((id) => G.get(id).counts[el]).length === 1,
        )!;
        return Array(stock.counts[el] / species.counts[el]).fill(k);
      })
    : stock.id === "H2O"
      ? []
      : [stock.id];
  for (const k of units)
    q[k] =
      (q[k] || 0) +
      n * (solid(i) ? 1 : library[i][2] === "Indicators" ? 0.001 : 0.1);
  mix(v, solid(i) ? 0 : n, 22, q);
}
export function transfer(a: Vessel, b: Vessel, n: number) {
  if (a.frozen) throw Error("Melt the ice before pouring.");
  if (!Number.isFinite(n) || n <= 0 || n > a.ml || a === b)
    throw Error("Choose a valid volume and a different vessel");
  const q: Record<string, number> = {};
  for (let k in a.q) if (!k.endsWith("_s")) q[k] = (a.q[k] * n) / a.ml;
  mix(b, n, a.temp, q);
  for (let k in q) {
    a.q[k] -= q[k];
    if (a.q[k] < 1e-9) delete a.q[k];
  }
  a.ml -= n;
  a.events = [];
  a.steps = [];
  a.notes = [];
  a.status = "transferred";
  a.last = "Liquid transferred";
  a.gas = 0;
}

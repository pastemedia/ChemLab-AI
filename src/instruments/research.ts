import { records } from "../graph.ts";
import type { research } from "../researchEquipment.ts";
import { estimateConductivity } from "./physical.ts";
import {
  clamp,
  fmt,
  IONIC_CONDUCTIVITY,
  type InstrumentContext,
} from "./helpers.ts";
import type { InstrumentPlot, InstrumentRow } from "./types.ts";

// Approximate reference positions for selected samples. No structural assignment from formula alone.
const bands: Record<string, number[]> = {
  SO4: [451, 613, 981],
  NO3: [716, 1049],
  CO3: [1065],
  HCO3: [1017],
  "ref:C2H5OH": [883, 1053, 1096, 1454],
  "ref:C3H6O": [787, 1430, 1710],
  "CaCO₃_s": [712, 1085],
  "BaSO₄_s": [988],
};
// Characteristic emission (keV), approximate excitation threshold (keV), core level (eV).
const lines: Record<string, [number, number, number]> = {
  C: [0.277, 0.284, 284.8],
  N: [0.392, 0.41, 400],
  O: [0.525, 0.543, 531],
  Na: [1.041, 1.072, 1071],
  Mg: [1.254, 1.305, 1303],
  Al: [1.487, 1.56, 74],
  Si: [1.74, 1.84, 103],
  P: [2.014, 2.146, 133],
  S: [2.308, 2.472, 169],
  Cl: [2.622, 2.822, 199],
  K: [3.314, 3.608, 293],
  Ca: [3.692, 4.038, 347],
  Fe: [6.404, 7.112, 711],
  Cu: [8.048, 8.979, 933],
  Zn: [8.639, 9.659, 1022],
  Ag: [2.984, 3.351, 368],
  Ba: [4.466, 5.247, 780],
  Au: [2.123, 2.206, 84],
};
type Peak = { x: number; amplitude: number; sigma: number };
export function analyzeResearch(
  ctx: InstrumentContext,
  spec: (typeof research)[string],
) {
  const {
    vessel: v,
    meta,
    eq,
    dissolvedEntries,
    solidEntries,
    report,
    maskName,
  } = ctx;
  const [a, b] = spec.dials.map(([, min, max, , initial], i) => {
    const n = ctx.options.settings?.[i];
    return n !== undefined && Number.isFinite(n) ? clamp(n, min, max) : initial;
  });
  const settings = spec.dials.map(([label], i) => ({
    label,
    value: String(i ? b : a),
  }));
  const rows: InstrumentRow[] = [];
  const notes = ["Virtual measurement · " + spec.sample];
  function empty(message: string) {
    return report(
      [{ label: "Signal", value: "Unavailable" }, ...settings],
      [],
      [...notes, message],
    );
  }
  function trace(
    xLabel: string,
    yLabel: string,
    xMin: number,
    xMax: number,
    fn: (x: number) => number,
    steps = 500,
    reverseX = false,
  ) {
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const x = xMin + (i * (xMax - xMin)) / steps;
      return { x, y: fn(x) };
    });
    const max = Math.max(...points.map((p) => p.y)),
      min = Math.min(0, ...points.map((p) => p.y));
    if (!Number.isFinite(max) || !Number.isFinite(min) || max <= min)
      return empty("No resolvable signal at these settings.");
    const plot: InstrumentPlot = {
      kind: "curve",
      xLabel,
      yLabel,
      xMin,
      xMax,
      yMin: min * 1.05,
      yMax: max * 1.05,
      points,
      reverseX,
    };
    return report(
      [{ label: "Peak · " + yLabel, value: fmt(max, 4) }, ...settings],
      rows,
      notes,
      plot,
    );
  }
  const peaks: Peak[] = [];
  function spectrum(
    label: string,
    start: number,
    end: number,
    steps = 1000,
    reverse = false,
  ) {
    if (!peaks.length)
      return empty("No modeled bands in this sample and acquisition window.");
    return trace(
      label,
      "Signal (a.u.)",
      start,
      end,
      (x) =>
        peaks.reduce(
          (s, p) =>
            s + p.amplitude * Math.exp(-0.5 * ((x - p.x) / p.sigma) ** 2),
          0,
        ),
      steps,
      reverse,
    );
  }
  if (meta.id === "raman") {
    for (const [id, n] of ctx.entries) {
      const positions = bands[id];
      if (!positions || !n) continue;
      for (const x of positions)
        peaks.push({ x, amplitude: (n * (532 / a) ** 4) / b, sigma: b });
      rows.push({
        name: maskName(id, "Band group"),
        detail: "Raman shifts (cm⁻¹)",
        value: positions.join(", "),
      });
    }
    notes.push(
      "Selected reference shifts with equal cross sections. Intensity scales with amount and inverse fourth power of wavelength. Fluorescence is omitted.",
    );
    return spectrum("Raman shift (cm⁻¹)", 200, 1900);
  }
  if (meta.id === "eds" || meta.id === "xps") {
    const surface = meta.id === "xps";
    const atoms = new Map<string, number>();
    for (const [id, n] of solidEntries)
      for (const [el, count] of Object.entries(records.get(id)?.counts ?? {}))
        atoms.set(el, (atoms.get(el) ?? 0) + count * n);
    const total = [...atoms.values()].reduce((s, n) => s + n, 0);
    for (const [el, n] of atoms) {
      const line = lines[el];
      if (!line || !n || (!surface && a <= line[1])) continue;
      const x = surface ? line[2] + a : line[0];
      peaks.push({
        x,
        sigma: b / 2.355 / (surface ? 1 : 1000),
        amplitude: ((100 * n) / total) * (surface ? 1 : 1 - line[1] / a),
      });
      rows.push({
        name: v.mystery ? "Element line" : el,
        detail: fmt((100 * n) / total, 2) + " atomic % in model",
        value: fmt(x) + (surface ? " eV" : " keV"),
      });
    }
    notes.push(
      surface
        ? "One representative core level per supported element. Chemical shifts and surface enrichment are unresolved."
        : "Selected characteristic lines above excitation threshold. This spectrum does not predict morphology or matrix effects.",
    );
    return surface
      ? spectrum("Binding energy (eV)", 0, 1350, 5400, true)
      : spectrum("X-ray energy (keV)", 0, Math.min(a, 10));
  }
  if (v.frozen || !eq || !ctx.waterMl)
    return empty("A liquid aqueous phase is required.");
  if (meta.id === "epr") {
    for (const [id, g] of [
      ["Cu", 2.13],
      ["Fe3", 4.3],
    ] as const) {
      const n = v.q[id];
      if (!n) continue;
      const x = (1000 * a) / (13.996245 * g);
      peaks.push({ x, amplitude: n / ctx.waterMl, sigma: b });
      rows.push({
        name: maskName(id, "Resonance"),
        detail: "Effective g ≈ " + g,
        value: fmt(x, 2) + " mT",
      });
    }
    notes.push(
      "Illustrative first derivative of a Gaussian absorption line. Effective g values depend on coordination. Hyperfine splitting is omitted.",
    );
    if (!peaks.length) return empty("No modeled paramagnetic ions.");
    return trace(
      "Field (mT)",
      "Derivative (a.u.)",
      80,
      440,
      (x) =>
        peaks.reduce((sum, p) => {
          const z = (x - p.x) / b;
          return sum - (p.amplitude * z * Math.exp((-z * z) / 2)) / b;
        }, 0),
      1440,
    );
  }
  if (meta.id === "chrono") {
    let coefficient = 0;
    for (const [id, e, diff] of [
      ["Ag", 1, 1.65e-5],
      ["Cu", 2, 7.14e-6],
      ["Fe3", 1, 6.04e-6],
    ] as const) {
      const n = v.q[id];
      if (!n) continue;
      const current =
        e * 96485 * a * (n / ctx.waterMl) * Math.sqrt(diff / Math.PI);
      coefficient += current;
      rows.push({
        name: maskName(id, "Electroactive ion"),
        detail: "Reduction current magnitude at 1 s",
        value: fmt(current) + " mA",
      });
    }
    if (!coefficient) return empty("No supported electroactive ion.");
    notes.push(
      "Cottrell model after a diffusion-limited potential step. Assumes a planar electrode, excess supporting electrolyte and constant diffusion coefficients.",
    );
    return trace(
      "Time (s)",
      "|Current| (mA)",
      0.1,
      b,
      (x) => coefficient / Math.sqrt(x),
    );
  }
  if (meta.id === "eis") {
    const k = estimateConductivity(eq, dissolvedEntries);
    if (!(k > 0)) return empty("Conductivity unavailable.");
    const r = (1000 * a) / k;
    rows.push({
      name: "Solution resistance",
      detail: "Cell constant divided by conductivity",
      value: fmt(r, 2) + " Ω",
    });
    notes.push(
      "Blocking electrode approximation. A solution resistor in series with an ideal capacitor. Each x-axis unit is a tenfold frequency increase.",
    );
    return trace("log₁₀ frequency (Hz)", "|Z| (Ω)", 1, 6, (x) =>
      Math.hypot(r, 1e6 / (2 * Math.PI * 10 ** x * b)),
    );
  }
  if (meta.id === "dls") {
    if (!solidEntries.some(([, n]) => n > 0))
      return empty("No particulate phase detected.");
    const t = v.temp + 273.15;
    const viscosity = 2.414e-5 * 10 ** (247.8 / (t - 140));
    const d = (1.380649e-23 * t) / (3 * Math.PI * viscosity * a * 1e-9);
    const q = (4 * Math.PI * 1.333 * Math.sin((b * Math.PI) / 360)) / 633e-9;
    const tau = 1000 / (2 * d * q * q);
    rows.push(
      {
        name: "Diffusion coefficient",
        detail: "Stokes–Einstein estimate",
        value: fmt(d * 1e12) + " µm²/s",
      },
      {
        name: "Decay time",
        detail: "Intensity correlation to 1/e",
        value: fmt(tau) + " ms",
      },
    );
    notes.push(
      "Forward model for monodisperse spheres in water at sample temperature with a 633 nm laser. Particle diameter is assumed, not inferred from the precipitate.",
    );
    return trace("Delay (ms)", "g² − 1", 0, 5 * tau, (x) => Math.exp(-x / tau));
  }
  for (const [id, n] of dissolvedEntries) {
    const z = records.get(id)?.charge ?? 0,
      lambda = IONIC_CONDUCTIVITY[id];
    if (!lambda || !z || !n) continue;
    const mobility = 5e-8 + (lambda * 1e-4) / (96485 * z);
    if (mobility <= 0) continue;
    const x = (b / 100) ** 2 / (a * 1000 * mobility);
    peaks.push({ x, amplitude: n / ctx.waterMl, sigma: x * 0.015 });
    rows.push({
      name: maskName(id, "Migrating ion"),
      detail: "Estimated migration time",
      value: fmt(x, 2) + " s",
    });
  }
  notes.push(
    "Approximate ion mobility from limiting conductivity at 25 °C plus electroosmotic flow of 5 × 10⁻⁸ m²/(V s). Only ions moving toward the detector appear. Uses formal concentrations.",
  );
  return spectrum(
    "Migration time (s)",
    0,
    1.1 * Math.max(1, ...peaks.map((p) => p.x)),
    2000,
  );
}

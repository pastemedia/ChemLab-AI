import type { InstrumentReport } from "./instruments/types.ts";

export type Scale = {
  key: string;
  unit: string;
  low: number;
  high: number;
  check: number;
  tolerance: number;
};
function scale(
  key: string,
  unit: string,
  low: number,
  high: number,
  check: number,
  tolerance: number,
): Scale {
  return { key, unit, low, high, check, tolerance };
}
// Virtual standards, expressed in the same units as the displayed channel.
export const scales: Record<string, Scale> = {
  rotavap: scale("rotavap", "mL", 0, 500, 100, 0.1),
  sps: scale("sps", "mL", 0, 500, 100, 0.1),
  lyophilizer: scale("lyophilizer", "°C", -80, 40, -20, 0.1),
  balance: scale("balance", "g", 0, 200, 100, 0.0001),
  ph: scale("ph", "pH", 4, 10, 7, 0.02),
  conductivity: scale("conductivity", "mS/cm", 0, 12.88, 1.413, 0.02),
  temperature: scale("temperature", "°C", 0, 100, 37, 0.1),
  volume: scale("volume", "mL", 0, 500, 100, 0.1),
  pipette: scale("pipette", "mL", 0, 1, 0.5, 0.001),
  burette: scale("burette", "mL", 0, 50, 25, 0.02),
  nmr: scale("nmr", "ppm", 0, 12, 4.79, 0.005),
  carbon: scale("carbon", "ppm", 0, 220, 77, 0.02),
  ms: scale("ms", "m/z", 10, 1000, 250, 0.01),
  hplc: scale("hplc", "min", 0, 30, 10, 0.01),
  gc: scale("gc", "min", 0, 30, 10, 0.01),
  ftir: scale("ftir", "cm⁻¹", 400, 4000, 1601, 1),
  uvvis: scale("uvvis", "nm", 190, 900, 546.1, 0.5),
  raman: scale("raman", "cm⁻¹", 200, 1900, 520.7, 1),
  epr: scale("epr", "mT", 80, 440, 330, 0.1),
  eds: scale("eds", "keV", 0, 10, 5.895, 0.01),
  xps: scale("xps", "eV", 0, 1350, 284.8, 0.2),
  chrono: scale("chrono", "mA", 0, 100, 10, 0.01),
  eis: scale("eis", "Ω", 0, 20000, 1000, 1),
  ce: scale("ce", "s", 0, 1000, 60, 0.1),
  dls: scale("dls", "ms", 0, 10, 1, 0.001),
  "tga-dsc": scale("tga-dsc", "g", 0, 200, 50, 0.001),
  xrd: scale("xrd", "g", 0, 10, 1, 0.001),
  "aas-icpms": scale("aas-icpms", "mg", 0, 1000, 100, 0.01),
  "melting-polarimeter": scale("melting-polarimeter", "°", -90, 90, 10, 0.01),
  tlc: scale("tlc", "Rf", 0, 1, 0.45, 0.001),
};
export type Calibration = { low: number; high: number; date: string };
export function sensor(s: Scale, value: number) {
  // A deterministic offset and gain error let students inspect the raw response.
  return 1.002 * value + 2 * s.tolerance;
}
export function factory(s: Scale): Calibration {
  return { low: sensor(s, s.low), high: sensor(s, s.high), date: "Factory" };
}
export function calibrate(s: Scale, c: Calibration) {
  if (!Number.isFinite(c.low) || !Number.isFinite(c.high) || c.high <= c.low)
    throw Error("The second response must exceed the first.");
  const gain = (s.high - s.low) / (c.high - c.low);
  const offset = s.low - gain * c.low;
  const measure = (value: number) => {
    const corrected = gain * sensor(s, value) + offset;
    return Math.abs(corrected - value) < 1e-12 * Math.max(1, Math.abs(value))
      ? value
      : Number(corrected.toPrecision(12));
  };
  const error = measure(s.check) - s.check;
  const passed = [s.low, s.check, s.high].every(
    (n) => Math.abs(measure(n) - n) <= s.tolerance,
  );
  return { gain, offset, measure, error, passed };
}
const key = (s: Scale) => "chemlab.calibration.v1." + s.key;
export function readCalibration(s: Scale) {
  try {
    const stored = JSON.parse(localStorage.getItem(key(s)) ?? "null");
    if (
      stored &&
      typeof stored.date === "string" &&
      calibrate(s, stored).passed
    )
      return stored as Calibration;
  } catch {
    /* Browser storage may be disabled. */
  }
  return factory(s);
}
export function saveCalibration(s: Scale, c: Calibration) {
  if (!calibrate(s, c).passed)
    throw Error("Reference check failed. The active correction was kept.");
  localStorage.setItem(key(s), JSON.stringify(c));
}
export function calibrateReport(
  input: InstrumentReport,
  scale: Scale,
  c: Calibration,
): InstrumentReport {
  const fit = calibrate(scale, c);
  if (!fit.passed) throw Error("Invalid calibration");
  const { measure } = fit;
  const report = structuredClone(input);
  const axis = ["chrono", "eis"].includes(input.id) ? "y" : "x";
  let first: number | undefined;
  const apply = (v: number) => {
    first ??= v;
    return measure(v);
  };
  if (
    report.plot &&
    [
      "chrono",
      "eis",
      "dls",
      "raman",
      "eds",
      "xps",
      "ce",
      "epr",
      "ms",
      "nmr",
      "carbon",
      "hplc",
      "gc",
      "ftir",
      "uvvis",
    ].includes(scale.key)
  ) {
    const plot = report.plot;
    for (const pt of plot.points) pt[axis] = apply(pt[axis]);
    if (axis === "x") {
      plot.xMin = measure(plot.xMin);
      plot.xMax = measure(plot.xMax);
    } else {
      plot.yMin = measure(plot.yMin);
      plot.yMax = measure(plot.yMax);
    }
  }
  const correct = (text: string) =>
    text.replace(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i, (m) => {
      const n = apply(Number(m));
      return n === Number(m) ? m : String(n);
    });
  const metric = (
    {
      rotavap: 0,
      sps: 1,
      lyophilizer: 2,
      balance: 0,
      ph: 1,
      conductivity: 2,
      "tga-dsc": 0,
      xrd: 1,
      "melting-polarimeter": 1,
      uvvis: 1,
      chrono: 0,
      eis: 0,
      ms: 2,
    } as Record<string, number>
  )[scale.key];
  if (metric !== undefined && report.metrics[metric])
    report.metrics[metric].value = correct(report.metrics[metric].value);
  if (["aas-icpms", "tlc"].includes(scale.key))
    for (const r of report.rows) r.value = correct(r.value);
  const evidence = {
    key: scale.key,
    unit: scale.unit,
    check: scale.check,
    tolerance: scale.tolerance,
    date: c.date,
    referenceLow: scale.low,
    referenceHigh: scale.high,
    rawLow: c.low,
    rawHigh: c.high,
    gain: fit.gain,
    offset: fit.offset,
    checkError: fit.error,
    rawExample: first === undefined ? undefined : sensor(scale, first),
  };
  report.calibrations = [...(input.calibrations ?? []), evidence];
  const summary =
    scale.unit +
    " · " +
    c.date +
    " · check error " +
    Number(fit.error.toPrecision(3)) +
    " (±" +
    scale.tolerance +
    ")";
  report.notes.push(
    "Virtual calibration · " +
      summary +
      ". Corrections apply to the measurement channel only. Assignments and model references are unchanged.",
  );
  report.logSummary =
    report.title +
    " · " +
    report.subtitle +
    " · " +
    report.metrics.map((m) => m.label + " " + m.value).join(", ") +
    " · " +
    report.calibrations
      .map((c) => c.unit + " check error " + c.checkError + " · " + c.date)
      .join(" · ");
  return report;
}

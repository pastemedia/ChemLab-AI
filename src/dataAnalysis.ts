export type DataPoint = { x: number; y: number };

export type ReplicateGroup = {
  x: number;
  n: number;
  mean: number;
  sd: number;
  rsdPct: number;
};

export type CalibrationFit = {
  mode: "external" | "standard_addition";
  n: number;
  slope: number;
  intercept: number;
  r: number;
  rSquared: number;
  syx: number;
  seSlope: number;
  seIntercept: number;
  xMean: number;
  yMean: number;
  sxx: number;
  lod: number;
  loq: number;
  blankLod?: number;
  blankLoq?: number;
  standardAdditionConc?: number;
  standardAdditionSe?: number;
  residuals: { x: number; y: number; predicted: number; residual: number }[];
  replicates: ReplicateGroup[];
};

export type UnknownPrediction = {
  yMean: number;
  ySd: number;
  yRsdPct: number;
  concentration: number;
  ci95: number;
  lower95: number;
  upper95: number;
  belowLod: boolean;
  belowLoq: boolean;
};

export type PeakResult = {
  index: number;
  x: number;
  height: number;
  leftX: number;
  rightX: number;
  fwhm: number;
  area: number;
  relAreaPct: number;
};

export type ParsedSpectrum = {
  title: string;
  xUnits: string;
  yUnits: string;
  points: DataPoint[];
};

// Two-tailed 95% Student-t critical values (t_0.975, df).
const T_CRIT_95: readonly number[] = [
  0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08,
  2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];

function studentT95(df: number): number {
  if (df <= 0) return 1.96;
  if (df <= 30) return T_CRIT_95[df];
  if (df <= 60) return 2.0;
  return 1.96;
}

function sampleSd(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  const ss = values.reduce((sum, v) => sum + (v - mean) ** 2, 0);
  return Math.sqrt(ss / (values.length - 1));
}

export function fitCalibrationCurve(
  points: DataPoint[],
  options?: { mode?: "external" | "standard_addition" },
): CalibrationFit {
  const clean = points.filter(
    (p) => Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  if (clean.length < 3) {
    throw Error("At least 3 calibration points are required.");
  }
  const n = clean.length;
  const xMean = clean.reduce((sum, p) => sum + p.x, 0) / n;
  const yMean = clean.reduce((sum, p) => sum + p.y, 0) / n;
  const sxx = clean.reduce((sum, p) => sum + (p.x - xMean) ** 2, 0);
  const syy = clean.reduce((sum, p) => sum + (p.y - yMean) ** 2, 0);
  const sxy = clean.reduce((sum, p) => sum + (p.x - xMean) * (p.y - yMean), 0);

  if (sxx <= 1e-18) {
    throw Error("Calibration x values must span at least two distinct levels.");
  }

  const slope = sxy / sxx;
  if (Math.abs(slope) <= 1e-18) {
    throw Error("Calibration slope is zero; cannot quantify.");
  }
  const intercept = yMean - slope * xMean;
  const r = syy > 0 ? sxy / Math.sqrt(sxx * syy) : 1;
  const rSquared = Math.min(1, Math.max(0, r * r));

  const residuals = clean.map((p) => {
    const predicted = slope * p.x + intercept;
    return { x: p.x, y: p.y, predicted, residual: p.y - predicted };
  });
  const sse = residuals.reduce((sum, row) => sum + row.residual ** 2, 0);
  const syx = Math.sqrt(sse / (n - 2));
  const seSlope = syx / Math.sqrt(sxx);
  const seIntercept = syx * Math.sqrt(1 / n + (xMean * xMean) / sxx);

  const lod = (3.3 * syx) / Math.abs(slope);
  const loq = (10 * syx) / Math.abs(slope);

  // Group replicate levels by rounded x.
  const bucketMap = new Map<string, { x: number; ys: number[] }>();
  for (const p of clean) {
    const key = Number(p.x.toPrecision(9)).toString();
    const existing = bucketMap.get(key);
    if (existing) existing.ys.push(p.y);
    else bucketMap.set(key, { x: p.x, ys: [p.y] });
  }

  const replicates: ReplicateGroup[] = [...bucketMap.values()]
    .map(({ x, ys }) => {
      const mean = ys.reduce((s, v) => s + v, 0) / ys.length;
      const sd = sampleSd(ys, mean);
      const rsdPct = Math.abs(mean) > 1e-12 ? (sd / Math.abs(mean)) * 100 : 0;
      return { x, n: ys.length, mean, sd, rsdPct };
    })
    .sort((a, b) => a.x - b.x);

  const blank = replicates.find((g) => Math.abs(g.x) < 1e-12 && g.n >= 2);
  const blankLod =
    blank && blank.sd > 0 ? (3.3 * blank.sd) / Math.abs(slope) : undefined;
  const blankLoq =
    blank && blank.sd > 0 ? (10 * blank.sd) / Math.abs(slope) : undefined;

  const mode = options?.mode ?? "external";
  const standardAdditionConc =
    mode === "standard_addition" ? intercept / slope : undefined;
  const standardAdditionSe =
    mode === "standard_addition"
      ? (syx / Math.abs(slope)) *
        Math.sqrt(1 / n + (yMean * yMean) / (slope * slope * sxx))
      : undefined;

  return {
    mode,
    n,
    slope,
    intercept,
    r,
    rSquared,
    syx,
    seSlope,
    seIntercept,
    xMean,
    yMean,
    sxx,
    lod,
    loq,
    blankLod,
    blankLoq,
    standardAdditionConc,
    standardAdditionSe,
    residuals,
    replicates,
  };
}

export function predictUnknownConcentration(
  fit: CalibrationFit,
  yReadings: number[],
): UnknownPrediction {
  const ys = yReadings.filter((v) => Number.isFinite(v));
  if (!ys.length) throw Error("Enter at least one sample response reading.");
  const m = ys.length;
  const yMean = ys.reduce((s, v) => s + v, 0) / m;
  const ySd = sampleSd(ys, yMean);
  const yRsdPct = Math.abs(yMean) > 1e-12 ? (ySd / Math.abs(yMean)) * 100 : 0;
  const concentration = (yMean - fit.intercept) / fit.slope;

  const seConc =
    (fit.syx / Math.abs(fit.slope)) *
    Math.sqrt(
      1 / m +
        1 / fit.n +
        (yMean - fit.yMean) ** 2 / (fit.slope * fit.slope * fit.sxx),
    );
  const ci95 = studentT95(fit.n - 2) * seConc;
  return {
    yMean,
    ySd,
    yRsdPct,
    concentration,
    ci95,
    lower95: concentration - ci95,
    upper95: concentration + ci95,
    belowLod: concentration < fit.lod,
    belowLoq: concentration < fit.loq,
  };
}

export function parseCsvTable(text: string): DataPoint[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  const points: DataPoint[] = [];

  for (const line of lines) {
    const parts = line
      .split(/[,;\t\s]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length < 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points;
}

export function parseJcampDx(text: string): ParsedSpectrum {
  const lines = text.split(/\r?\n/);
  let title = "Imported Spectrum";
  let xUnits = "x";
  let yUnits = "y";
  let xFactor = 1;
  let yFactor = 1;
  let firstX: number | undefined;
  let lastX: number | undefined;
  let deltaX: number | undefined;
  let mode: "" | "xydata" | "xypoints" = "";
  const points: DataPoint[] = [];
  const yBlockValues: { xStart: number; ys: number[] }[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("##")) {
      mode = "";
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(2, eq).trim().toUpperCase();
      const val = line.slice(eq + 1).trim();
      if (key === "TITLE") title = val || title;
      else if (key === "XUNITS") xUnits = val || xUnits;
      else if (key === "YUNITS") yUnits = val || yUnits;
      else if (key === "XFACTOR") xFactor = Number(val) || 1;
      else if (key === "YFACTOR") yFactor = Number(val) || 1;
      else if (key === "FIRSTX") firstX = Number(val);
      else if (key === "LASTX") lastX = Number(val);
      else if (key === "DELTAX") deltaX = Number(val);
      else if (key === "XYDATA") mode = "xydata";
      else if (key === "XYPOINTS") mode = "xypoints";
      else if (key === "END") break;
      continue;
    }

    if (mode === "xypoints") {
      for (const pair of line.split(/[;\s]+/).filter(Boolean)) {
        const [rawX, rawY] = pair.split(",").map(Number);
        if (Number.isFinite(rawX) && Number.isFinite(rawY)) {
          points.push({ x: rawX * xFactor, y: rawY * yFactor });
        }
      }
    } else if (mode === "xydata") {
      const nums = line
        .replace(/,/g, " ")
        .split(/\s+/)
        .map(Number)
        .filter((v) => Number.isFinite(v));
      if (nums.length >= 2) {
        yBlockValues.push({ xStart: nums[0], ys: nums.slice(1) });
      }
    }
  }

  if (yBlockValues.length) {
    const totalCount = yBlockValues.reduce((s, b) => s + b.ys.length, 0);
    const step =
      deltaX !== undefined && Number.isFinite(deltaX) && deltaX !== 0
        ? deltaX
        : firstX !== undefined &&
            lastX !== undefined &&
            totalCount > 1 &&
            Number.isFinite(lastX - firstX)
          ? (lastX - firstX) / (totalCount - 1)
          : 1;
    for (const block of yBlockValues) {
      block.ys.forEach((rawY, idx) => {
        points.push({
          x: (block.xStart + idx * step) * xFactor,
          y: rawY * yFactor,
        });
      });
    }
  }

  return { title, xUnits, yUnits, points };
}

export function detectAndIntegratePeaks(
  points: DataPoint[],
  options?: { thresholdPct?: number; invert?: boolean },
): PeakResult[] {
  if (points.length < 3) return [];
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const rawYs = sorted.map((p) => (options?.invert ? -p.y : p.y));
  const minY = Math.min(...rawYs);
  const maxY = Math.max(...rawYs);
  const span = maxY - minY;
  if (span <= 1e-12) return [];

  const ys = rawYs.map((v) => v - minY);
  const threshold = ((options?.thresholdPct ?? 8) / 100) * span;
  const rawPeaks: Omit<PeakResult, "index" | "relAreaPct">[] = [];

  for (let i = 1; i < sorted.length - 1; i++) {
    const h = ys[i];
    if (h < threshold || h < ys[i - 1] || h <= ys[i + 1]) continue;

    let left = i - 1;
    while (
      left > 0 &&
      ys[left] >= ys[left - 1] &&
      ys[left] > threshold * 0.08
    ) {
      left--;
    }
    let right = i + 1;
    while (
      right < sorted.length - 1 &&
      ys[right] >= ys[right + 1] &&
      ys[right] > threshold * 0.08
    ) {
      right++;
    }

    let area = 0;
    for (let k = left; k < right; k++) {
      const dx = Math.abs(sorted[k + 1].x - sorted[k].x);
      area += 0.5 * (ys[k] + ys[k + 1]) * dx;
    }

    const half = h / 2;
    let fwhmLeft = sorted[left].x;
    for (let k = i; k > left; k--) {
      if (ys[k] >= half && ys[k - 1] <= half) {
        const frac = (half - ys[k - 1]) / Math.max(1e-12, ys[k] - ys[k - 1]);
        fwhmLeft = sorted[k - 1].x + frac * (sorted[k].x - sorted[k - 1].x);
        break;
      }
    }
    let fwhmRight = sorted[right].x;
    for (let k = i; k < right; k++) {
      if (ys[k] >= half && ys[k + 1] <= half) {
        const frac = (ys[k] - half) / Math.max(1e-12, ys[k] - ys[k + 1]);
        fwhmRight = sorted[k].x + frac * (sorted[k + 1].x - sorted[k].x);
        break;
      }
    }

    rawPeaks.push({
      x: sorted[i].x,
      height: h,
      leftX: sorted[left].x,
      rightX: sorted[right].x,
      fwhm: Math.max(0, fwhmRight - fwhmLeft),
      area,
    });
  }

  const totalArea = rawPeaks.reduce((s, p) => s + p.area, 0);
  return rawPeaks.map((peak, index) => ({
    index: index + 1,
    ...peak,
    relAreaPct: totalArea > 0 ? (peak.area / totalArea) * 100 : 0,
  }));
}

export const SAMPLE_DATASETS = {
  kmno4_uvvis: `# KMnO4 UV-Vis Calibration (525 nm, mM vs Abs)
conc_mM,absorbance
0.00,0.002
0.00,0.004
0.05,0.121
0.05,0.118
0.10,0.242
0.10,0.238
0.20,0.481
0.20,0.476
0.40,0.958
0.40,0.964`,
  caffeine_hplc: `# Caffeine HPLC Calibration (mg/L vs Peak Area)
conc_mg_L,peak_area
0,120
5,14850
10,29300
25,73800
50,147900
100,295400`,
  sample_jcamp: `##TITLE=Sample ATR-FTIR Ester Trace
##JCAMP-DX=5.00
##DATA TYPE=INFRARED SPECTRUM
##XUNITS=1/CM
##YUNITS=TRANSMITTANCE
##FIRSTX=1600
##LASTX=1840
##DELTAX=10
##XYDATA=(X++(Y..Y))
1600 98 97 96 95 94 92 86 74 52 30 22 34 58 80 91 95 97 98 97 95 92 96 97 98 98
##END=`,
} as const;

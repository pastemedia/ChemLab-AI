import { effectiveWaterMl, nameOf, type Vessel } from "./chemistry.ts";
import type { InstrumentPlot, InstrumentRow } from "./instruments.ts";

export type NMRMult = "s" | "d" | "t" | "q" | "sept" | "m";

export type NMRSignal = {
  shift: number;
  mult: NMRMult;
  jHz?: number;
  protons: number;
  assignment: string;
};

export type NMRCompoundSpectrum = {
  h1: NMRSignal[];
  c13: { shift: number; assignment: string }[];
};

// Approximate textbook ¹H (400 MHz) and ¹³C (100 MHz) chemical shifts (ppm).
export const NMR_SPECTRA: Record<string, NMRCompoundSpectrum> = {
  "ref:C2H5OH": {
    h1: [
      { shift: 3.66, mult: "q", jHz: 7.0, protons: 2, assignment: "-CH₂-O" },
      { shift: 2.6, mult: "s", protons: 1, assignment: "-OH (exchangeable)" },
      { shift: 1.22, mult: "t", jHz: 7.0, protons: 3, assignment: "-CH₃" },
    ],
    c13: [
      { shift: 58.2, assignment: "-CH₂-O" },
      { shift: 18.4, assignment: "-CH₃" },
    ],
  },
  "ref:CH3OH": {
    h1: [
      { shift: 3.45, mult: "s", protons: 3, assignment: "-CH₃" },
      { shift: 2.8, mult: "s", protons: 1, assignment: "-OH" },
    ],
    c13: [{ shift: 50.4, assignment: "-CH₃" }],
  },
  "ref:C3H6O": {
    h1: [{ shift: 2.17, mult: "s", protons: 6, assignment: "2 × -CH₃" }],
    c13: [
      { shift: 207.1, assignment: "C=O" },
      { shift: 30.9, assignment: "2 × -CH₃" },
    ],
  },
  "ref:C6H6": {
    h1: [
      { shift: 7.36, mult: "s", protons: 6, assignment: "Ar-H (symmetric)" },
    ],
    c13: [{ shift: 128.4, assignment: "Ar-C (symmetric)" }],
  },
  HAc: {
    h1: [
      { shift: 11.4, mult: "s", protons: 1, assignment: "-COOH" },
      { shift: 2.1, mult: "s", protons: 3, assignment: "-CH₃" },
    ],
    c13: [
      { shift: 177.2, assignment: "-COOH" },
      { shift: 21.0, assignment: "-CH₃" },
    ],
  },
  Ac: {
    h1: [{ shift: 1.91, mult: "s", protons: 3, assignment: "-CH₃ (acetate)" }],
    c13: [
      { shift: 181.6, assignment: "-COO⁻" },
      { shift: 23.9, assignment: "-CH₃" },
    ],
  },
  "ref:CH3COOC2H5": {
    h1: [
      { shift: 4.12, mult: "q", jHz: 7.1, protons: 2, assignment: "-O-CH₂-" },
      { shift: 2.05, mult: "s", protons: 3, assignment: "CH₃-C=O" },
      { shift: 1.26, mult: "t", jHz: 7.1, protons: 3, assignment: "-CH₂-CH₃" },
    ],
    c13: [
      { shift: 171.2, assignment: "C=O (ester)" },
      { shift: 60.4, assignment: "-O-CH₂-" },
      { shift: 21.0, assignment: "CH₃-C=O" },
      { shift: 14.2, assignment: "-CH₂-CH₃" },
    ],
  },
  "ref:C7H6O3": {
    h1: [
      { shift: 10.4, mult: "s", protons: 1, assignment: "Ar-OH (H-bonded)" },
      { shift: 7.9, mult: "d", jHz: 7.8, protons: 1, assignment: "Ar-H (6)" },
      { shift: 7.51, mult: "t", jHz: 7.8, protons: 1, assignment: "Ar-H (4)" },
      { shift: 7.0, mult: "d", jHz: 8.2, protons: 1, assignment: "Ar-H (3)" },
      { shift: 6.94, mult: "t", jHz: 7.6, protons: 1, assignment: "Ar-H (5)" },
    ],
    c13: [
      { shift: 174.4, assignment: "-COOH" },
      { shift: 162.1, assignment: "C-OH" },
      { shift: 136.4, assignment: "Ar-C4" },
      { shift: 130.8, assignment: "Ar-C6" },
      { shift: 119.6, assignment: "Ar-C5" },
      { shift: 117.7, assignment: "Ar-C3" },
      { shift: 111.7, assignment: "Ar-C1" },
    ],
  },
  Salicylate: {
    h1: [
      { shift: 7.8, mult: "d", jHz: 7.8, protons: 1, assignment: "Ar-H (6)" },
      { shift: 7.42, mult: "t", jHz: 7.8, protons: 1, assignment: "Ar-H (4)" },
      { shift: 6.91, mult: "m", protons: 2, assignment: "Ar-H (3,5)" },
    ],
    c13: [
      { shift: 175.8, assignment: "-COO⁻" },
      { shift: 161.2, assignment: "C-OH" },
      { shift: 134.8, assignment: "Ar-C4" },
      { shift: 130.6, assignment: "Ar-C6" },
      { shift: 119.2, assignment: "Ar-C5" },
      { shift: 116.8, assignment: "Ar-C3" },
    ],
  },
  "ref:C9H8O4": {
    h1: [
      { shift: 10.9, mult: "s", protons: 1, assignment: "-COOH" },
      { shift: 8.12, mult: "d", jHz: 7.8, protons: 1, assignment: "Ar-H (6)" },
      { shift: 7.62, mult: "t", jHz: 7.6, protons: 1, assignment: "Ar-H (4)" },
      { shift: 7.34, mult: "t", jHz: 7.6, protons: 1, assignment: "Ar-H (5)" },
      { shift: 7.12, mult: "d", jHz: 8.0, protons: 1, assignment: "Ar-H (3)" },
      { shift: 2.35, mult: "s", protons: 3, assignment: "-OCOCH₃" },
    ],
    c13: [
      { shift: 170.2, assignment: "-COOH" },
      { shift: 169.8, assignment: "C=O (acetyl)" },
      { shift: 151.2, assignment: "Ar-C2 (OAc)" },
      { shift: 134.9, assignment: "Ar-C4" },
      { shift: 132.4, assignment: "Ar-C6" },
      { shift: 126.2, assignment: "Ar-C5" },
      { shift: 124.0, assignment: "Ar-C3" },
      { shift: 122.2, assignment: "Ar-C1" },
      { shift: 21.1, assignment: "-OCOCH₃" },
    ],
  },
  "ref:C4H6O3": {
    h1: [
      {
        shift: 2.22,
        mult: "s",
        protons: 6,
        assignment: "2 × -CH₃ (anhydride)",
      },
    ],
    c13: [
      { shift: 166.4, assignment: "2 × C=O" },
      { shift: 22.1, assignment: "2 × -CH₃" },
    ],
  },
  "ref:C7H6O2": {
    h1: [
      { shift: 11.8, mult: "s", protons: 1, assignment: "-COOH" },
      {
        shift: 8.12,
        mult: "d",
        jHz: 7.4,
        protons: 2,
        assignment: "Ar-H (ortho)",
      },
      {
        shift: 7.61,
        mult: "t",
        jHz: 7.4,
        protons: 1,
        assignment: "Ar-H (para)",
      },
      {
        shift: 7.47,
        mult: "t",
        jHz: 7.6,
        protons: 2,
        assignment: "Ar-H (meta)",
      },
    ],
    c13: [
      { shift: 172.4, assignment: "-COOH" },
      { shift: 133.8, assignment: "Ar-C (para)" },
      { shift: 130.2, assignment: "Ar-C (ortho)" },
      { shift: 129.3, assignment: "Ar-C (ipso)" },
      { shift: 128.5, assignment: "Ar-C (meta)" },
    ],
  },
  Benzoate: {
    h1: [
      {
        shift: 7.87,
        mult: "d",
        jHz: 7.4,
        protons: 2,
        assignment: "Ar-H (ortho)",
      },
      { shift: 7.45, mult: "m", protons: 3, assignment: "Ar-H (meta/para)" },
    ],
    c13: [
      { shift: 175.6, assignment: "-COO⁻" },
      { shift: 136.4, assignment: "Ar-C (ipso)" },
      { shift: 131.5, assignment: "Ar-C (para)" },
      { shift: 129.4, assignment: "Ar-C (ortho)" },
      { shift: 128.6, assignment: "Ar-C (meta)" },
    ],
  },
  "ref:C3H8O": {
    h1: [
      { shift: 4.02, mult: "sept", jHz: 6.1, protons: 1, assignment: "-CH-O" },
      { shift: 2.2, mult: "s", protons: 1, assignment: "-OH" },
      { shift: 1.2, mult: "d", jHz: 6.1, protons: 6, assignment: "2 × -CH₃" },
    ],
    c13: [
      { shift: 64.5, assignment: "-CH-O" },
      { shift: 25.1, assignment: "2 × -CH₃" },
    ],
  },
  "ref:C2H4O": {
    h1: [
      { shift: 9.79, mult: "q", jHz: 2.9, protons: 1, assignment: "-CHO" },
      { shift: 2.2, mult: "d", jHz: 2.9, protons: 3, assignment: "-CH₃" },
    ],
    c13: [
      { shift: 200.5, assignment: "-CHO" },
      { shift: 31.2, assignment: "-CH₃" },
    ],
  },
  "ref:C8H10N4O2": {
    h1: [
      { shift: 7.52, mult: "s", protons: 1, assignment: "Imidazole C8-H" },
      { shift: 3.99, mult: "s", protons: 3, assignment: "N7-CH₃" },
      { shift: 3.59, mult: "s", protons: 3, assignment: "N3-CH₃" },
      { shift: 3.4, mult: "s", protons: 3, assignment: "N1-CH₃" },
    ],
    c13: [
      { shift: 155.4, assignment: "C6=O" },
      { shift: 151.8, assignment: "C2=O" },
      { shift: 148.8, assignment: "C4" },
      { shift: 141.4, assignment: "C8" },
      { shift: 107.6, assignment: "C5" },
      { shift: 33.6, assignment: "N7-CH₃" },
      { shift: 29.8, assignment: "N3-CH₃" },
      { shift: 28.0, assignment: "N1-CH₃" },
    ],
  },
  "ref:C8H11N": {
    h1: [
      { shift: 7.28, mult: "m", protons: 5, assignment: "Ar-H (phenyl)" },
      { shift: 2.97, mult: "t", jHz: 6.9, protons: 2, assignment: "-CH₂-N" },
      { shift: 2.75, mult: "t", jHz: 6.9, protons: 2, assignment: "Ar-CH₂-" },
      { shift: 1.5, mult: "s", protons: 2, assignment: "-NH₂" },
    ],
    c13: [
      { shift: 140.1, assignment: "Ar-C (ipso)" },
      { shift: 128.9, assignment: "Ar-C (ortho/meta)" },
      { shift: 126.2, assignment: "Ar-C (para)" },
      { shift: 43.5, assignment: "-CH₂-N" },
      { shift: 40.0, assignment: "Ar-CH₂-" },
    ],
  },
  "ref:C6H12O6": {
    h1: [
      {
        shift: 5.22,
        mult: "d",
        jHz: 3.7,
        protons: 1,
        assignment: "Anomeric H1 (α)",
      },
      {
        shift: 4.64,
        mult: "d",
        jHz: 7.9,
        protons: 1,
        assignment: "Anomeric H1 (β)",
      },
      { shift: 3.72, mult: "m", protons: 6, assignment: "Sugar CH/CH₂-O" },
    ],
    c13: [
      { shift: 96.8, assignment: "C1 (β)" },
      { shift: 93.0, assignment: "C1 (α)" },
      { shift: 76.6, assignment: "C3/C5" },
      { shift: 72.3, assignment: "C2/C4" },
      { shift: 61.6, assignment: "C6 (-CH₂OH)" },
    ],
  },
  "ref:C12H22O11": {
    h1: [
      { shift: 5.4, mult: "d", jHz: 3.8, protons: 1, assignment: "Glc H1" },
      { shift: 4.2, mult: "d", jHz: 8.6, protons: 1, assignment: "Fru H3" },
      { shift: 3.75, mult: "m", protons: 12, assignment: "Ring CH/CH₂-O" },
    ],
    c13: [
      { shift: 104.3, assignment: "Fru C2" },
      { shift: 92.8, assignment: "Glc C1" },
      { shift: 82.1, assignment: "Fru C5" },
      { shift: 73.2, assignment: "Ring C-O" },
      { shift: 62.1, assignment: "-CH₂OH" },
    ],
  },
  "ref:C6H8O7": {
    h1: [
      {
        shift: 2.86,
        mult: "q",
        jHz: 15.6,
        protons: 4,
        assignment: "2 × -CH₂- (AB)",
      },
    ],
    c13: [
      { shift: 177.2, assignment: "COOH (terminal)" },
      { shift: 173.9, assignment: "COOH (central)" },
      { shift: 74.1, assignment: "C-OH" },
      { shift: 44.3, assignment: "2 × -CH₂-" },
    ],
  },
  "ref:C3H6O3": {
    h1: [
      { shift: 4.14, mult: "q", jHz: 6.9, protons: 1, assignment: "-CH-OH" },
      { shift: 1.33, mult: "d", jHz: 6.9, protons: 3, assignment: "-CH₃" },
    ],
    c13: [
      { shift: 182.9, assignment: "-COOH" },
      { shift: 69.2, assignment: "-CH-OH" },
      { shift: 20.6, assignment: "-CH₃" },
    ],
  },
  "ref:C2H2O4": {
    h1: [{ shift: 9.8, mult: "s", protons: 2, assignment: "2 × -COOH" }],
    c13: [{ shift: 161.4, assignment: "2 × -COOH" }],
  },
  "ref:C3H8O3": {
    h1: [
      { shift: 3.78, mult: "m", protons: 1, assignment: "-CH-OH" },
      { shift: 3.6, mult: "m", protons: 4, assignment: "2 × -CH₂-OH" },
    ],
    c13: [
      { shift: 72.8, assignment: "-CH-OH" },
      { shift: 63.3, assignment: "2 × -CH₂-OH" },
    ],
  },
  "ref:CH4N2O": {
    h1: [{ shift: 5.75, mult: "s", protons: 4, assignment: "2 × -NH₂" }],
    c13: [{ shift: 161.1, assignment: "C=O" }],
  },
  "ref:CH4": {
    h1: [{ shift: 0.23, mult: "s", protons: 4, assignment: "CH₄" }],
    c13: [{ shift: -2.3, assignment: "CH₄" }],
  },
  "ref:C2H6": {
    h1: [{ shift: 0.86, mult: "s", protons: 6, assignment: "2 × -CH₃" }],
    c13: [{ shift: 6.5, assignment: "2 × -CH₃" }],
  },
  "ref:C3H8": {
    h1: [
      { shift: 1.33, mult: "m", protons: 2, assignment: "-CH₂-" },
      { shift: 0.9, mult: "t", jHz: 7.3, protons: 6, assignment: "2 × -CH₃" },
    ],
    c13: [
      { shift: 16.3, assignment: "-CH₂-" },
      { shift: 15.8, assignment: "2 × -CH₃" },
    ],
  },
  "ref:C2H4": {
    h1: [{ shift: 5.4, mult: "s", protons: 4, assignment: "=CH₂" }],
    c13: [{ shift: 123.3, assignment: "C=C" }],
  },
  "ref:C2H2": {
    h1: [{ shift: 2.01, mult: "s", protons: 2, assignment: "≡CH" }],
    c13: [{ shift: 71.9, assignment: "C≡C" }],
  },
};

const MULTIPLET_RATIOS: Record<NMRMult, number[]> = {
  s: [1],
  d: [1, 1],
  t: [1, 2, 1],
  q: [1, 3, 3, 1],
  sept: [1, 6, 15, 20, 15, 6, 1],
  m: [0.6, 1, 0.7],
};

function lorentzian(x: number, center: number, width: number, height: number) {
  const d = (x - center) / width;
  return height / (1 + d * d);
}

export function simulateNmrSpectrum(
  vessel: Vessel,
  nucleus: "1H" | "13C" = "1H",
): {
  rows: InstrumentRow[];
  plot: InstrumentPlot;
  signalCount: number;
} {
  const isProton = nucleus === "1H";
  const xMin = 0;
  const xMax = isProton ? 12 : 220;
  const step = isProton ? 0.04 : 1.0;
  const lineWidth = isProton ? 0.045 : 0.9;
  const fieldMHz = isProton ? 400 : 100;

  const peaks: { center: number; height: number }[] = [];
  const rows: InstrumentRow[] = [];
  const maskNames = vessel.mystery;
  let signalIdx = 1;

  for (const [id, mmol] of Object.entries(vessel.q)) {
    const spec = NMR_SPECTRA[id];
    if (!spec) continue;
    const weight = Math.max(0.25, Math.min(3, mmol));

    if (isProton) {
      for (const sig of spec.h1) {
        const ratios = MULTIPLET_RATIOS[sig.mult];
        const ratioSum = ratios.reduce((a, b) => a + b, 0);
        const jPpm = (sig.jHz ?? 6.5) / fieldMHz;
        const centerIdx = (ratios.length - 1) / 2;
        ratios.forEach((r, i) => {
          peaks.push({
            center: sig.shift + (i - centerIdx) * jPpm,
            height: weight * sig.protons * (r / ratioSum),
          });
        });
        rows.push({
          name: maskNames
            ? `Signal ${signalIdx++}`
            : `${nameOf(id)} · ${sig.assignment}`,
          detail: `${sig.mult}${sig.jHz ? `, J = ${sig.jHz.toFixed(1)} Hz` : ""} · ${sig.protons}H`,
          value: `δ ${sig.shift.toFixed(2)} ppm`,
        });
      }
    } else {
      for (const sig of spec.c13) {
        peaks.push({ center: sig.shift, height: weight });
        rows.push({
          name: maskNames
            ? `Signal ${signalIdx++}`
            : `${nameOf(id)} · ${sig.assignment}`,
          detail: "¹³C{¹H} singlet",
          value: `δ ${sig.shift.toFixed(1)} ppm`,
        });
      }
    }
  }

  if (isProton && effectiveWaterMl(vessel) > 0) {
    peaks.push({ center: 4.79, height: 1.6 });
    rows.push({
      name: "H₂O / HOD (solvent)",
      detail: "s · residual solvent",
      value: "δ 4.79 ppm",
    });
  }

  rows.sort(
    (a, b) => parseFloat(b.value.slice(2)) - parseFloat(a.value.slice(2)),
  );

  const points: { x: number; y: number }[] = [];
  let maxY = 1;
  for (let x = xMax; x >= xMin - 1e-9; x -= step) {
    let y = 0;
    for (const p of peaks) {
      y += lorentzian(x, p.center, lineWidth, p.height);
    }
    if (y > maxY) maxY = y;
    points.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(4)) });
  }

  const normalized = points.map((pt) => ({
    x: pt.x,
    y: Number(((pt.y / maxY) * 100).toFixed(2)),
  }));

  return {
    rows: rows.length
      ? rows
      : [
          {
            name: "No organic NMR signals",
            detail: "Add an organic compound or solvent to simulate shifts",
            value: "—",
          },
        ],
    signalCount: peaks.length,
    plot: {
      kind: "curve",
      xLabel: `δ (${isProton ? "¹H" : "¹³C"} ppm)`,
      yLabel: "Intensity",
      xMin,
      xMax,
      yMin: 0,
      yMax: 112,
      reverseX: true,
      points: normalized,
    },
  };
}

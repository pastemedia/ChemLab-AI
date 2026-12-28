import { isSolidPhase, ORGANIC_LOGP, PURE_LIQUID_PROPS } from "../chemistry.ts";
import { records } from "../graph.ts";
import {
  clamp,
  fmt,
  gaussianCurve,
  speciesMassGrams,
  VOLATILE_ORGS,
  type InstrumentContext,
} from "./helpers.ts";
import type { InstrumentReport } from "./types.ts";

export function analyzeHplc(ctx: InstrumentContext): InstrumentReport {
  const { vessel, dissolvedEntries, maskName, report } = ctx;
  const totalDissolved = dissolvedEntries.reduce((sum, [, n]) => sum + n, 0);
  const chromPeaks: {
    name: string;
    tr: number;
    pct: number;
    mg: number;
    conc: number;
  }[] = [];
  let hplcIdx = 1;
  for (const [id, amount] of dissolvedEntries) {
    const entry = records.get(id);
    const isCharged = (entry?.charge ?? 0) !== 0;
    const logP = ORGANIC_LOGP[id] ?? (id.startsWith("ref:") ? -0.5 : -4);
    const tr = isCharged ? 1.2 : 1.5 + Math.max(0, (logP + 3.5) * 1.6);
    const conc = vessel.ml ? amount / vessel.ml : 0;
    const mg = speciesMassGrams(id, amount) * 1000;
    const pct = totalDissolved ? (amount / totalDissolved) * 100 : 0;
    chromPeaks.push({
      name: maskName(id, `Peak ${hplcIdx++}`),
      tr,
      pct,
      mg,
      conc,
    });
  }
  chromPeaks.sort((a, b) => a.tr - b.tr);

  const rows = chromPeaks.map((p) => ({
    name: p.name,
    detail: `tR ${p.tr.toFixed(2)} min${p.tr <= 1.25 ? " (void t₀)" : ""} · ${fmt(p.conc)} mol/L`,
    value: `${fmt(p.pct, 1)} mol%`,
  }));

  const maxTr = Math.max(10, ...chromPeaks.map((p) => p.tr + 2));
  const plotPoints = gaussianCurve(
    0,
    maxTr,
    maxTr / 120,
    chromPeaks.map((p) => ({
      center: p.tr,
      height: Math.max(2, p.pct),
      width: 0.22,
    })),
  );
  const peakY = Math.max(10, ...plotPoints.map((pt) => pt.y));

  return report(
    [
      { label: "Dissolved peaks", value: String(rows.length) },
      { label: "Sample volume", value: `${fmt(vessel.ml)} mL` },
      { label: "Column", value: "C18 RP (est. tR)" },
    ],
    rows,
    [
      "Reversed-phase C18 retention times are estimated from log P (unretained ions elute at void time t₀ = 1.2 min). Filter solids before injection.",
    ],
    chromPeaks.length
      ? {
          kind: "curve",
          xLabel: "Time (min)",
          yLabel: "Signal",
          xMin: 0,
          xMax: maxTr,
          yMin: 0,
          yMax: peakY * 1.15,
          points: plotPoints,
        }
      : undefined,
  );
}

export function analyzeGc(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, maskName, report } = ctx;
  const gcPeaks: {
    name: string;
    tr: number;
    amount: number;
    bpText: string;
  }[] = [];
  let gcIdx = 1;
  const rows = entries.map(([id, amount]) => {
    const entry = records.get(id);
    const isGas =
      id === "CO2" ||
      id === "H2" ||
      entry?.properties["Lab form"] === "Gas" ||
      entry?.properties["Form at 25 °C"] === "Gas";
    const prop = PURE_LIQUID_PROPS[id];
    const isVolatile =
      isGas || VOLATILE_ORGS.has(id) || Boolean(prop?.volatile);
    const bp = isGas ? -50 : (prop?.bp ?? 110);
    const tr = isGas ? 1.1 : clamp(1.8 + (bp - 30) * 0.04, 1.8, 12);
    const displayName = maskName(id, `Peak ${gcIdx++}`);
    if (isVolatile) {
      gcPeaks.push({
        name: displayName,
        tr,
        amount,
        bpText: isGas ? "gas" : `bp ${bp} °C`,
      });
    }
    return {
      name: displayName,
      detail: isVolatile
        ? `${isGas ? "Gas" : `bp ${bp} °C`} · tR ≈ ${tr.toFixed(2)} min`
        : "Non-volatile · stays in liner",
      value: isVolatile ? `${fmt(amount)} mmol` : "N/A",
    };
  });
  if (vessel.gas > 0) {
    rows.unshift({
      name: "Vented gas (CO₂ / H₂)",
      detail: "Released gas · tR ≈ 1.0 min",
      value: `${fmt(vessel.gas)} mmol`,
    });
    gcPeaks.unshift({
      name: "Gas",
      tr: 1.0,
      amount: vessel.gas,
      bpText: "gas",
    });
  }
  const maxTr = Math.max(10, ...gcPeaks.map((p) => p.tr + 2));
  const maxAmt = Math.max(1, ...gcPeaks.map((p) => p.amount));
  const plotPoints = gaussianCurve(
    0,
    maxTr,
    maxTr / 120,
    gcPeaks.map((p) => ({
      center: p.tr,
      height: (p.amount / maxAmt) * 100,
      width: 0.2,
    })),
  );

  return report(
    [
      { label: "Volatile peaks", value: String(gcPeaks.length) },
      { label: "Total species", value: String(rows.length) },
      { label: "Carrier gas", value: "He (schematic)" },
    ],
    rows,
    [
      "GC retention order is estimated from boiling point. Ionic salts and non-volatile solids remain in the inlet liner.",
    ],
    gcPeaks.length
      ? {
          kind: "curve",
          xLabel: "Time (min)",
          yLabel: "FID %",
          xMin: 0,
          xMax: maxTr,
          yMin: 0,
          yMax: 112,
          points: plotPoints,
        }
      : undefined,
  );
}

export function analyzeTlc(ctx: InstrumentContext): InstrumentReport {
  const { vessel, entries, maskName, report } = ctx;
  const tlcRows = entries.map(([id], idx) => {
    const charge = records.get(id)?.charge ?? 0;
    const logP = ORGANIC_LOGP[id] ?? (id.startsWith("ref:") ? -0.5 : -4);
    const rf =
      charge !== 0 || isSolidPhase(id)
        ? 0.0
        : clamp(0.45 + logP * 0.14, 0.05, 0.92);
    return {
      name: maskName(id, `Spot ${idx + 1}`),
      detail:
        rf === 0
          ? "Stays at baseline (polar/ionic/solid)"
          : `Normal-phase silica (log P ≈ ${logP.toFixed(2)})`,
      value: `Rf ≈ ${rf.toFixed(2)}`,
    };
  });
  return report(
    [
      { label: "Vessel", value: vessel.label },
      { label: "Spots", value: String(tlcRows.length) },
      { label: "Stationary", value: "Silica gel (est.)" },
    ],
    tlcRows.length
      ? tlcRows
      : [
          {
            name: "Empty plate",
            detail: "Add organic compounds to estimate Rf",
            value: "—",
          },
        ],
    [
      "Normal-phase TLC Rf values are estimated qualitatively from molecular polarity (log P).",
    ],
  );
}

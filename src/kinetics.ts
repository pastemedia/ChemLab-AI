import { effectiveWaterMl, type Vessel } from "./chemistry.ts";

export type KineticsOrder = 1 | 2;

export type KineticsReaction = {
  id: string;
  name: string;
  equation: string;
  order: KineticsOrder;
  aLabel: string;
  bLabel?: string;
  pLabel: string;
  /** Pre-exponential factor A in s⁻¹ (1st order) or L·mol⁻¹·s⁻¹ (2nd order) */
  preExp: number;
  /** Activation energy Ea in kJ/mol */
  eaKj: number;
  /** Catalyst Ea reduction in kJ/mol */
  catalystDeltaEa: number;
  defaultA0: number;
  defaultB0?: number;
  defaultDuration: number;
};

const R_KJ = 8.314462618e-3;

export const KINETICS_REACTIONS: readonly KineticsReaction[] = [
  {
    id: "saponification",
    name: "Ester Saponification",
    equation: "EtOAc + OH⁻ → AcO⁻ + EtOH",
    order: 2,
    aLabel: "EtOAc",
    bLabel: "OH⁻",
    pLabel: "EtOH",
    preExp: 1.8e7,
    eaKj: 47.0,
    catalystDeltaEa: 8.0,
    defaultA0: 0.1,
    defaultB0: 0.12,
    defaultDuration: 120,
  },
  {
    id: "esterification",
    name: "Fischer Esterification",
    equation: "AcOH + EtOH → EtOAc + H₂O",
    order: 2,
    aLabel: "AcOH",
    bLabel: "EtOH",
    pLabel: "EtOAc",
    preExp: 2.5e6,
    eaKj: 54.0,
    catalystDeltaEa: 16.0,
    defaultA0: 0.25,
    defaultB0: 0.5,
    defaultDuration: 300,
  },
  {
    id: "aspirin",
    name: "Aspirin Acetylation",
    equation: "Salicylic acid + Ac₂O → Aspirin + AcOH",
    order: 2,
    aLabel: "Salicylic acid",
    bLabel: "Ac₂O",
    pLabel: "Aspirin",
    preExp: 4.0e6,
    eaKj: 50.0,
    catalystDeltaEa: 14.0,
    defaultA0: 0.2,
    defaultB0: 0.3,
    defaultDuration: 240,
  },
  {
    id: "h2o2_decomp",
    name: "H₂O₂ Decomposition",
    equation: "2 H₂O₂ → 2 H₂O + O₂ ↑",
    order: 1,
    aLabel: "H₂O₂",
    pLabel: "O₂ eq.",
    preExp: 1.5e8,
    eaKj: 62.0,
    catalystDeltaEa: 22.0,
    defaultA0: 0.2,
    defaultDuration: 180,
  },
  {
    id: "zn_acid",
    name: "Zinc + Acid Dissolution",
    equation: "Zn + 2 H⁺ → Zn²⁺ + H₂ ↑",
    order: 2,
    aLabel: "Zn eq.",
    bLabel: "H⁺",
    pLabel: "H₂",
    preExp: 6.5e5,
    eaKj: 38.0,
    catalystDeltaEa: 9.0,
    defaultA0: 0.1,
    defaultB0: 0.2,
    defaultDuration: 90,
  },
  {
    id: "first_order",
    name: "Generic 1st-Order Decay",
    equation: "A → P",
    order: 1,
    aLabel: "A",
    pLabel: "P",
    preExp: 2.0e6,
    eaKj: 46.0,
    catalystDeltaEa: 12.0,
    defaultA0: 0.15,
    defaultDuration: 120,
  },
];

export function detectKineticsReaction(vessel: Vessel): string {
  const q = vessel.q;
  if (q["ref:CH3COOC2H5"] && q.OH) return "saponification";
  if (q.HAc && q["ref:C2H5OH"]) return "esterification";
  if (q["ref:C7H6O3"] && q["ref:C4H6O3"]) return "aspirin";
  if (q["ref:H2O2"]) return "h2o2_decomp";
  if (q.Zn_s && q.H) return "zn_acid";
  return "saponification";
}

export function rateConstant(
  rxn: KineticsReaction,
  tempC: number,
  catalyzed = false,
  microwave = false,
) {
  const tEff = tempC + 273.15 + (microwave ? 18 : 0);
  const ea = Math.max(8, rxn.eaKj - (catalyzed ? rxn.catalystDeltaEa : 0));
  return rxn.preExp * Math.exp(-ea / (R_KJ * tEff));
}

export type KineticsSeries = {
  name: string;
  color: string;
  points: { t: number; c: number }[];
};

export type KineticsSimulation = {
  rxn: KineticsReaction;
  k: number;
  eaEffKj: number;
  tHalf: number;
  initialRate: number;
  durationSec: number;
  conversionPct: number;
  series: KineticsSeries[];
};

export function simulateKinetics({
  reactionId,
  tempC,
  catalyzed = false,
  microwave = false,
  a0,
  b0,
  durationSec,
  steps = 120,
}: {
  reactionId: string;
  tempC: number;
  catalyzed?: boolean;
  microwave?: boolean;
  a0?: number;
  b0?: number;
  durationSec?: number;
  steps?: number;
}): KineticsSimulation {
  const rxn =
    KINETICS_REACTIONS.find((item) => item.id === reactionId) ??
    KINETICS_REACTIONS[0];
  const cA0 = Math.max(0.001, a0 ?? rxn.defaultA0);
  const cB0 = Math.max(0.001, b0 ?? rxn.defaultB0 ?? cA0);
  const eaEffKj = Math.max(8, rxn.eaKj - (catalyzed ? rxn.catalystDeltaEa : 0));
  const k = rateConstant(rxn, tempC, catalyzed, microwave);

  const initialRate = rxn.order === 1 ? k * cA0 : k * cA0 * cB0;
  const tHalf =
    rxn.order === 1
      ? Math.LN2 / Math.max(1e-18, k)
      : 1 / Math.max(1e-18, k * Math.max(cA0, cB0));
  const duration = Math.max(1, durationSec ?? rxn.defaultDuration);
  const dt = duration / steps;

  const aPts: { t: number; c: number }[] = [];
  const pPts: { t: number; c: number }[] = [];
  const bPts: { t: number; c: number }[] = [];

  let a = cA0;
  let b = cB0;
  let p = 0;

  const rateAt = (ca: number, cb: number) =>
    rxn.order === 1
      ? k * Math.max(0, ca)
      : k * Math.max(0, ca) * Math.max(0, cb);

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    aPts.push({ t: Number(t.toFixed(2)), c: Number(a.toFixed(6)) });
    pPts.push({ t: Number(t.toFixed(2)), c: Number(p.toFixed(6)) });
    if (rxn.order === 2 && rxn.bLabel) {
      bPts.push({ t: Number(t.toFixed(2)), c: Number(b.toFixed(6)) });
    }

    if (i < steps) {
      // RK4 integration on extent x (conserves [A] + [P] = cA0 exactly).
      const r1 = rateAt(a, b);
      const r2 = rateAt(a - 0.5 * dt * r1, b - 0.5 * dt * r1);
      const r3 = rateAt(a - 0.5 * dt * r2, b - 0.5 * dt * r2);
      const r4 = rateAt(a - dt * r3, b - dt * r3);
      const rawDx = (dt / 6) * (r1 + 2 * r2 + 2 * r3 + r4);
      const maxDx = rxn.order === 1 ? a : Math.min(a, b);
      const dx = Math.max(0, Math.min(maxDx, rawDx));
      a -= dx;
      if (rxn.order === 2) b -= dx;
      p += dx;
    }
  }

  const series: KineticsSeries[] = [
    { name: rxn.aLabel, color: "#7048ec", points: aPts },
    ...(bPts.length
      ? [{ name: rxn.bLabel!, color: "#3b82f6", points: bPts }]
      : []),
    { name: rxn.pLabel, color: "#10b981", points: pPts },
  ];

  const conversionPct = (p / cA0) * 100;
  return {
    rxn,
    k,
    eaEffKj,
    tHalf,
    initialRate,
    durationSec: duration,
    conversionPct,
    series,
  };
}

export function hasBenchKineticsReactants(vessel: Vessel): string[] {
  const q = vessel.q;
  const active: string[] = [];
  if (q["ref:CH3COOC2H5"] > 1e-9 && q.OH > 1e-9) active.push("saponification");
  if (q.HAc > 1e-9 && q["ref:C2H5OH"] > 1e-9) active.push("esterification");
  if (q["ref:C7H6O3"] > 1e-9 && q["ref:C4H6O3"] > 1e-9) active.push("aspirin");
  if (q["ref:H2O2"] > 1e-9) active.push("h2o2_decomp");
  if (q.Zn_s > 1e-9 && q.H > 1e-9) active.push("zn_acid");
  return active;
}

export function getVesselKineticsInitials(
  vessel: Vessel,
  reactionId: string,
): { a0: number; b0?: number; hasReactants: boolean } {
  const rxn =
    KINETICS_REACTIONS.find((item) => item.id === reactionId) ??
    KINETICS_REACTIONS[0];
  const vol = vessel.ml > 1e-6 ? vessel.ml : 0;
  const q = vessel.q;
  if (!vol) {
    return { a0: rxn.defaultA0, b0: rxn.defaultB0, hasReactants: false };
  }
  const m = (id: string) => (q[id] || 0) / vol;
  if (reactionId === "saponification" && q["ref:CH3COOC2H5"] && q.OH) {
    return { a0: m("ref:CH3COOC2H5"), b0: m("OH"), hasReactants: true };
  }
  if (reactionId === "esterification" && q.HAc && q["ref:C2H5OH"]) {
    return { a0: m("HAc"), b0: m("ref:C2H5OH"), hasReactants: true };
  }
  if (reactionId === "aspirin" && q["ref:C7H6O3"] && q["ref:C4H6O3"]) {
    return { a0: m("ref:C7H6O3"), b0: m("ref:C4H6O3"), hasReactants: true };
  }
  if (reactionId === "h2o2_decomp" && q["ref:H2O2"]) {
    return { a0: m("ref:H2O2"), hasReactants: true };
  }
  if (reactionId === "zn_acid" && q.Zn_s && q.H) {
    return { a0: m("Zn_s"), b0: m("H"), hasReactants: true };
  }
  return { a0: rxn.defaultA0, b0: rxn.defaultB0, hasReactants: false };
}

export type BenchKineticsStepResult = {
  advancedSec: number;
  totalExtent: number;
  reactionsRun: string[];
};

const cleanup = (q: Record<string, number>, id: string) => {
  if ((q[id] ?? 0) <= 1e-9) delete q[id];
};

/**
 * Integrates active kinetic reactions directly on a live bench vessel over `dtSec`
 * seconds using adaptive RK4 steps, updating species concentrations, gas evolved,
 * exothermic temperature, elapsed time, and inspector step logs.
 */
export function stepBenchKinetics(
  vessel: Vessel,
  dtSec: number,
  options?: { catalyzed?: boolean; microwave?: boolean },
): BenchKineticsStepResult {
  const safeDt = Math.max(0, Number.isFinite(dtSec) ? dtSec : 0);
  if (safeDt <= 0 || vessel.ml <= 0 || vessel.frozen) {
    return { advancedSec: 0, totalExtent: 0, reactionsRun: [] };
  }

  const vol = vessel.ml;
  const steps = Math.max(20, Math.min(400, Math.ceil(safeDt / 2)));
  const h = safeDt / steps;
  const activeIds = hasBenchKineticsReactants(vessel);
  const priorEvents = vessel.events;
  const reactionsRun: string[] = [];
  let totalExtent = 0;

  const getRxn = (id: string) =>
    KINETICS_REACTIONS.find((item) => item.id === id)!;

  const runSecondOrder = (
    id: string,
    aKey: string,
    bKey: string,
    pKeys: string[],
    equation: string,
    heatKjPerMol: number,
    autoCat: boolean,
    reversibleKeq?: number,
    stoichB = 1,
    gasOut = false,
  ) => {
    const aStart = vessel.q[aKey] || 0;
    const bStart = vessel.q[bKey] || 0;
    if (aStart <= 1e-9 || bStart <= 1e-9) return;
    const rxn = getRxn(id);
    const catalyzed = Boolean(options?.catalyzed || autoCat);
    const k = rateConstant(rxn, vessel.temp, catalyzed, options?.microwave);
    let a = aStart / vol;
    let b = bStart / vol;
    let p = (pKeys.length ? vessel.q[pKeys[0]] || 0 : 0) / vol;
    const wConc = (effectiveWaterMl(vessel) * 55.5) / vol;

    const rateAt = (ca: number, cb: number, cp: number) => {
      const fwd = k * Math.max(0, ca) * Math.max(0, cb);
      if (!reversibleKeq) return fwd;
      const rev = (k / reversibleKeq) * Math.max(0, cp) * wConc;
      return Math.max(0, fwd - rev);
    };

    const subSteps = Math.max(
      steps,
      Math.min(
        2000,
        Math.ceil(
          safeDt *
            k *
            Math.max(a, b, reversibleKeq ? wConc / reversibleKeq : 0) *
            6,
        ),
      ),
    );
    const hSub = safeDt / subSteps;

    let extentM = 0;
    for (let i = 0; i < subSteps; i++) {
      const r1 = rateAt(a, b, p);
      if (r1 <= 0) break;
      const r2 = rateAt(
        a - 0.5 * hSub * r1,
        b - 0.5 * hSub * stoichB * r1,
        p + 0.5 * hSub * r1,
      );
      const r3 = rateAt(
        a - 0.5 * hSub * r2,
        b - 0.5 * hSub * stoichB * r2,
        p + 0.5 * hSub * r2,
      );
      const r4 = rateAt(a - hSub * r3, b - hSub * stoichB * r3, p + hSub * r3);
      const rawDx = (hSub / 6) * (r1 + 2 * r2 + 2 * r3 + r4);
      let maxDx = Math.min(a, b / stoichB);
      if (reversibleKeq && rawDx > 0) {
        // Clamp dx so forward rate never overshoots equilibrium (fwd === rev).
        if (rateAt(a - maxDx, b - stoichB * maxDx, p + maxDx) <= 0) {
          let lo = 0;
          let hi = maxDx;
          for (let iter = 0; iter < 24; iter++) {
            const mid = 0.5 * (lo + hi);
            if (rateAt(a - mid, b - stoichB * mid, p + mid) > 0) lo = mid;
            else hi = mid;
          }
          maxDx = Math.min(maxDx, 0.5 * (lo + hi));
        }
      }
      const dx = Math.max(0, Math.min(maxDx, rawDx));
      a -= dx;
      b -= stoichB * dx;
      p += dx;
      extentM += dx;
    }

    const extentMmol = extentM * vol;
    if (extentMmol <= 1e-9) return;
    vessel.q[aKey] = Math.max(0, aStart - extentMmol);
    vessel.q[bKey] = Math.max(0, bStart - stoichB * extentMmol);
    cleanup(vessel.q, aKey);
    cleanup(vessel.q, bKey);
    for (const pKey of pKeys) {
      vessel.q[pKey] = (vessel.q[pKey] || 0) + extentMmol;
    }
    if (gasOut) vessel.gas += extentMmol;
    const heatJ = extentMmol * heatKjPerMol;
    vessel.temp = Math.min(
      100,
      vessel.temp + heatJ / (4.184 * Math.max(1, vol)),
    );
    totalExtent += extentMmol;
    reactionsRun.push(rxn.name);

    const detail = `Timed RK4 kinetics (Δt = ${safeDt.toFixed(0)} s, k = ${k.toExponential(2)} M⁻¹s⁻¹${catalyzed ? ", catalysed" : ""}): ${extentMmol.toFixed(3)} mmol reacted.`;
    vessel.events = [
      `Kinetics · ${rxn.name}|${equation}|${detail}`,
      ...vessel.events.slice(0, 5),
    ];
    vessel.status = "reacted";
    vessel.last = `${rxn.name} (+${safeDt.toFixed(0)} s)`;
  };

  for (const id of activeIds) {
    if (id === "saponification") {
      runSecondOrder(
        id,
        "ref:CH3COOC2H5",
        "OH",
        ["Ac", "ref:C2H5OH"],
        "CH₃COOC₂H₅ + OH⁻ → CH₃COO⁻ + C₂H₅OH",
        54,
        false,
      );
    } else if (id === "esterification") {
      runSecondOrder(
        id,
        "HAc",
        "ref:C2H5OH",
        ["ref:CH3COOC2H5"],
        "CH₃COOH + C₂H₅OH ⇌ CH₃COOC₂H₅ + H₂O",
        4,
        (vessel.q.H || 0) > 0,
        4.0,
      );
    } else if (id === "aspirin") {
      runSecondOrder(
        id,
        "ref:C7H6O3",
        "ref:C4H6O3",
        ["ref:C9H8O4", "HAc"],
        "C₇H₆O₃ + C₄H₆O₃ → C₉H₈O₄ + CH₃COOH",
        58,
        (vessel.q.H || 0) > 0 || (vessel.q["ref:H3PO4"] || 0) > 0,
      );
    } else if (id === "zn_acid") {
      runSecondOrder(
        id,
        "Zn_s",
        "H",
        ["Zn"],
        "Zn + 2 H⁺ → Zn²⁺ + H₂ ↑",
        153.9,
        false,
        undefined,
        2,
        true,
      );
    } else if (id === "h2o2_decomp") {
      const aStart = vessel.q["ref:H2O2"] || 0;
      if (aStart <= 1e-9) continue;
      const rxn = getRxn(id);
      const autoCat = Boolean(
        vessel.q.Fe3 || vessel.q.Cu || vessel.q.MnO4 || vessel.q.I,
      );
      const catalyzed = Boolean(options?.catalyzed || autoCat);
      const k = rateConstant(rxn, vessel.temp, catalyzed, options?.microwave);
      let a = aStart / vol;
      for (let i = 0; i < steps; i++) {
        const r1 = k * a;
        const r2 = k * Math.max(0, a - 0.5 * h * r1);
        const r3 = k * Math.max(0, a - 0.5 * h * r2);
        const r4 = k * Math.max(0, a - h * r3);
        const dx = Math.max(
          0,
          Math.min(a, (h / 6) * (r1 + 2 * r2 + 2 * r3 + r4)),
        );
        a -= dx;
      }
      const consumedMmol = aStart - a * vol;
      if (consumedMmol <= 1e-9) continue;
      vessel.q["ref:H2O2"] = Math.max(0, aStart - consumedMmol);
      cleanup(vessel.q, "ref:H2O2");
      const o2Mmol = consumedMmol * 0.5;
      vessel.gas += o2Mmol;
      vessel.temp = Math.min(
        100,
        vessel.temp + (consumedMmol * 98) / (4.184 * Math.max(1, vol)),
      );
      totalExtent += consumedMmol;
      reactionsRun.push(rxn.name);
      const detail = `Timed RK4 kinetics (Δt = ${safeDt.toFixed(0)} s, k = ${k.toExponential(2)} s⁻¹${catalyzed ? ", catalysed" : ""}): ${consumedMmol.toFixed(3)} mmol H₂O₂ decomposed, ${o2Mmol.toFixed(3)} mmol O₂ ↑.`;
      vessel.events = [
        `Kinetics · ${rxn.name}|2 H₂O₂ → 2 H₂O + O₂ ↑|${detail}`,
        ...vessel.events.slice(0, 5),
      ];
      vessel.status = "reacted";
      vessel.last = `${rxn.name} (+${safeDt.toFixed(0)} s)`;
    }
  }

  if (reactionsRun.length) {
    vessel.events = [
      ...priorEvents.slice(0, vessel.steps.length),
      ...vessel.events.slice(0, reactionsRun.length),
      ...priorEvents.slice(vessel.steps.length, vessel.steps.length + 4),
    ];
  }
  vessel.elapsedSec = (vessel.elapsedSec || 0) + safeDt;
  return { advancedSec: safeDt, totalExtent, reactionsRun };
}

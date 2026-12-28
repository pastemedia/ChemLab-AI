import type { Vessel } from "./chemistry.ts";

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
    rxn.order === 1 ? k * Math.max(0, ca) : k * Math.max(0, ca) * Math.max(0, cb);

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
    ...(bPts.length ? [{ name: rxn.bLabel!, color: "#3b82f6", points: bPts }] : []),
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

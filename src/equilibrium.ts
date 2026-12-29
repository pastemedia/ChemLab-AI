import { liquidDensity } from "./graph.ts";
import {
  ChemGraph as G,
  PURE_LIQUID_PROPS,
  records,
  SOLID_DH_SOL,
} from "./graph.ts";
import type { Mixture } from "./engine.ts";

// Approximate 1 atm pKw values for water. Linear interpolation in log space.
const pKwTable = [
  [0, 14.94],
  [10, 14.53],
  [20, 14.17],
  [25, 14],
  [30, 13.83],
  [40, 13.54],
  [50, 13.26],
  [60, 13.02],
  [70, 12.81],
  [80, 12.6],
  [90, 12.42],
  [100, 12.26],
];

export function pKw(temp: number) {
  const clampedTemp = Math.max(0, Math.min(100, temp));
  const upperIndex = pKwTable.findIndex(
    ([tempPoint]) => tempPoint >= clampedTemp,
  );
  if (!upperIndex) return pKwTable[0][1];
  const [lowTemp, lowValue] = pKwTable[upperIndex - 1];
  const [highTemp, highValue] = pKwTable[upperIndex];
  return (
    lowValue +
    ((highValue - lowValue) * (clampedTemp - lowTemp)) / (highTemp - lowTemp)
  );
}

export function daviesGamma(charge: number, ionicStrength: number) {
  if (!charge || !(ionicStrength > 0)) return 1;
  const iEff = Math.min(0.5, ionicStrength);
  const root = Math.sqrt(iEff);
  const logGamma = -0.509 * charge * charge * (root / (1 + root) - 0.3 * iEff);
  return 10 ** logGamma;
}

export function kspAtTemp(solidId: string, baseKsp: number, temp: number) {
  const dHKj = SOLID_DH_SOL[solidId];
  if (!dHKj || temp === 25) return baseKsp;
  const dH = dHKj * 1000;
  const factor = Math.exp(
    (-dH / 8.314462618) * (1 / (temp + 273.15) - 1 / 298.15),
  );
  return baseKsp * factor;
}

function aqueousWaterMl(quantities: Mixture["q"], totalMl: number) {
  let nonWaterVol = 0;
  for (const [id, mmol] of Object.entries(quantities)) {
    const density = liquidDensity(id);
    if (!density) continue;
    const mass = G.get(id)?.mass ?? 0;
    if (mass > 0 && density > 0) {
      nonWaterVol += (mmol * mass) / (density * 1000);
    }
  }
  const waterMl = totalMl - nonWaterVol;
  return waterMl > 1e-9 ? waterMl : 0;
}

const SKIP_RAW_ION = new Set([
  "SO4",
  "H",
  "OH",
  "NH4",
  "Ac",
  "HAc",
  "CO3",
  "HCO3",
]);

// Weak organic / polyprotic acids (pKa constants at 25 °C).
const POLYPROTIC_ACIDS: readonly { id: string; ks: readonly number[] }[] = [
  // PubChem CID 784, Dissociation Constants, pKa 11.62.
  { id: "ref:H2O2", ks: [10 ** -11.62] },
  { id: "ref:H3PO4", ks: [7.5e-3, 6.2e-8, 4.2e-13] },
  { id: "ref:C2H2O4", ks: [5.6e-2, 5.4e-5] },
  { id: "ref:C6H8O7", ks: [7.4e-4, 1.7e-5, 4.0e-7] },
  { id: "ref:C3H6O3", ks: [1.38e-4] },
  { id: "ref:C9H8O4", ks: [3.2e-4] },
  { id: "ref:C7H6O2", ks: [6.3e-5] },
  { id: "ref:C7H6O3", ks: [1.07e-3] },
];

const customWeakAcids = new Map<string, readonly number[]>();

export function registerCustomWeakAcid(id: string, ks: readonly number[]) {
  if (!ks.length) customWeakAcids.delete(id);
  else customWeakAcids.set(id, ks);
}

// Collect only families actually present in this sample, including cases where
// the original acid has been converted entirely into its conjugate base.
const builtInKa = new Map(POLYPROTIC_ACIDS.map((a) => [a.id, a.ks]));
function activeAcids(q: Mixture["q"], volumeMl: number) {
  const families = new Map<
    string,
    { id: string; amount: number; ks: readonly number[] }
  >();
  for (const [key, mmol] of Object.entries(q)) {
    if (!mmol) continue;
    const id = key.startsWith("conjugate:")
      ? key.slice("conjugate:".length)
      : key;
    const ks = builtInKa.get(id) ?? customWeakAcids.get(id);
    if (!ks) continue;
    const family = families.get(id) ?? { id, ks, amount: 0 };
    family.amount += mmol / volumeMl;
    families.set(id, family);
  }
  return [...families.values()];
}

function acidChargeStats(hydrogen: number, ks: readonly number[]) {
  if (ks.length === 1) {
    const alpha1 = ks[0] / (hydrogen + ks[0]);
    return { charge: alpha1, iFactor: alpha1 };
  }
  if (ks.length === 2) {
    const denom = hydrogen * hydrogen + ks[0] * hydrogen + ks[0] * ks[1];
    const alpha1 = (ks[0] * hydrogen) / denom;
    const alpha2 = (ks[0] * ks[1]) / denom;
    return { charge: alpha1 + 2 * alpha2, iFactor: alpha1 + 4 * alpha2 };
  }
  const k12 = ks[0] * ks[1];
  const k123 = k12 * ks[2];
  const denom =
    hydrogen ** 3 + ks[0] * hydrogen * hydrogen + k12 * hydrogen + k123;
  const alpha1 = (ks[0] * hydrogen * hydrogen) / denom;
  const alpha2 = (k12 * hydrogen) / denom;
  const alpha3 = k123 / denom;
  return {
    charge: alpha1 + 2 * alpha2 + 3 * alpha3,
    iFactor: alpha1 + 4 * alpha2 + 9 * alpha3,
  };
}

function solvePhNewton(
  chargeBalance: (h: number) => number,
  lowStart = -3,
  highStart = 18,
  maxIterations = 40,
) {
  let lowPh = lowStart;
  let highPh = highStart;
  let fLow = chargeBalance(10 ** -lowPh); // positive when lowPh is too acidic
  let fHigh = chargeBalance(10 ** -highPh); // negative when highPh is too basic
  if (fLow === 0) return lowPh;
  if (fHigh === 0) return highPh;
  let pH = 0.5 * (lowPh + highPh);

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const h = 10 ** -pH;
    const f = chargeBalance(h);
    if (Math.abs(f) < 1e-13 || highPh - lowPh < 1e-12) return pH;

    if (f > 0) {
      lowPh = pH;
      fLow = f;
    } else {
      highPh = pH;
      fHigh = f;
    }

    const eps = 1e-6;
    const fPlus = chargeBalance(10 ** -(pH + eps));
    const fMinus = chargeBalance(10 ** -(pH - eps));
    const dfDpH = (fPlus - fMinus) / (2 * eps);

    let nextPh =
      Number.isFinite(dfDpH) && Math.abs(dfDpH) > 1e-18
        ? pH - f / dfDpH
        : 0.5 * (lowPh + highPh);

    // Fallback to bisection if Newton step escapes bracket or stalls.
    if (
      !Number.isFinite(nextPh) ||
      nextPh <= lowPh ||
      nextPh >= highPh ||
      Math.abs(nextPh - pH) > 0.75 * (highPh - lowPh)
    ) {
      nextPh = 0.5 * (lowPh + highPh);
    }
    pH = nextPh;
  }
  return pH;
}

const METAL_HYDROLYSIS = [
  ["Fe3", 2.2],
  ["Cu", 8],
  ["Fe", 9.5],
  ["Zn", 9],
  ["Mg", 11.4],
] as const;

// Ideal charge balance using analytical family totals; implicit solvent is a reservoir.
// Also reports Davies activity coefficients and activity-corrected pH.
export function aqueous(mixture: Mixture) {
  const { q: quantities, ml: totalMl, temp } = mixture;
  if (!totalMl) return null;
  const volumeMl = aqueousWaterMl(quantities, totalMl);
  if (!volumeMl) return null;

  const pk = pKw(temp);
  const kw = 10 ** -pk;
  const ka = G.acids.acetate;
  const k1 = 4.3e-7;
  const k2 = G.acids.carbonate;

  const molarity = (id: string) => (quantities[id] || 0) / volumeMl;
  const sulfateTotal = molarity("SO4");
  const acetate = molarity("Ac") + molarity("HAc");
  const carbon = molarity("CO3") + molarity("HCO3");
  const ammonia = molarity("ref:NH3") + molarity("NH4");
  const ammoniaKb = 1.8e-5;
  const excess =
    Object.keys(quantities)
      .filter((id) => id.startsWith("conjugate:"))
      .reduce((sum, id) => sum + molarity(id), 0) +
    molarity("OH") -
    molarity("H") -
    molarity("NH4") +
    molarity("Ac") +
    molarity("HCO3") +
    2 * molarity("CO3");

  const activePoly = activeAcids(quantities, volumeMl);

  // First hydrolysis only, approximate pKa values of hydrated metal ions.
  const hydrolysis = METAL_HYDROLYSIS.filter(([id]) => quantities[id]).map(
    ([id, pKa]) => ({ amount: molarity(id), invKa: 10 ** pKa }),
  );

  let phValue: number;
  let hydrogen: number;
  if (
    !sulfateTotal &&
    !acetate &&
    !carbon &&
    !ammonia &&
    !activePoly.length &&
    !hydrolysis.length
  ) {
    // Stable quadratic for either sign, including pure water.
    const major =
      (Math.hypot(excess, 2 * Math.sqrt(kw)) + Math.abs(excess)) / 2;
    hydrogen = excess > 0 ? kw / major : major;
    phValue = -Math.log10(hydrogen);
  } else {
    const chargeBalance = (h: number) =>
      h +
      (sulfateTotal * h) / (G.acids.bisulfate + h) +
      excess -
      kw / h +
      (ammonia * (ammoniaKb * h)) / (ammoniaKb * h + kw) -
      (acetate * ka) / (ka + h) -
      (carbon * k1 * (h + 2 * k2)) / (h * h + k1 * h + k1 * k2) -
      activePoly.reduce(
        (sum, acid) => sum + acid.amount * acidChargeStats(h, acid.ks).charge,
        0,
      ) -
      hydrolysis.reduce(
        (sum, metal) => sum + metal.amount / (1 + h * metal.invKa),
        0,
      );

    phValue = solvePhNewton(chargeBalance);
    hydrogen = 10 ** -phValue;
  }

  const hydroxide = kw / hydrogen;
  const ammonium =
    (ammonia * (ammoniaKb * hydrogen)) / (ammoniaKb * hydrogen + kw);
  const acetateEq = (acetate * ka) / (ka + hydrogen);
  const carbDenom = hydrogen * hydrogen + k1 * hydrogen + k1 * k2;
  const bicarbonateEq = (carbon * k1 * hydrogen) / carbDenom;
  const carbonateEq = (carbon * k1 * k2) / carbDenom;

  const bisulfate = (sulfateTotal * hydrogen) / (G.acids.bisulfate + hydrogen);
  const sulfate = sulfateTotal - bisulfate;
  let ionicStrength =
    0.5 *
    (hydrogen +
      4 * sulfate +
      bisulfate +
      hydroxide +
      ammonium +
      acetateEq +
      bicarbonateEq +
      4 * carbonateEq);
  for (const [id, amount] of Object.entries(quantities)) {
    if (
      id.startsWith("conjugate:") ||
      SKIP_RAW_ION.has(id) ||
      PURE_LIQUID_PROPS[id] ||
      id.endsWith("_s")
    )
      continue;
    const charge = records.get(id)?.charge ?? 0;
    if (!charge) continue;
    ionicStrength += 0.5 * (amount / volumeMl) * charge * charge;
  }
  for (const acid of activePoly) {
    ionicStrength +=
      0.5 * acid.amount * acidChargeStats(hydrogen, acid.ks).iFactor;
  }

  const gamma1 = daviesGamma(1, ionicStrength);
  const gamma2 = daviesGamma(2, ionicStrength);
  const gamma3 = daviesGamma(3, ionicStrength);
  const activityPh = -Math.log10(Math.max(1e-20, gamma1 * hydrogen));

  return {
    ph: phValue,
    activityPh,
    ionicStrength,
    gamma1,
    gamma2,
    gamma3,
    hydrogen,
    hydroxide,
    ammonium,
    sulfate,
    bisulfate,
    bicarbonate: bicarbonateEq,
    neutral: pk / 2,
    acetate: acetateEq,
    carbonate: carbonateEq,
    waterMl: volumeMl,
  };
}

export type CoupledEquilibriumResult = {
  converged: boolean;
  iterations: number;
  residual: number;
  ph: number;
  activityPh: number;
  ionicStrength: number;
  gamma1: number;
  gamma2: number;
  gamma3: number;
  speciation: Record<string, number>;
  solids: Record<string, number>;
  saturationIndices: Record<string, number>;
};

// Cumulative stability constants (25 °C) for coupled aqueous complexation.
const COMPLEX_BETA = {
  CuNH3_4: 2.1e13, // Cu²⁺ + 4 NH₃ ⇌ Cu(NH₃)₄²⁺
  ZnOH_4: 3.0e15, // Zn²⁺ + 4 OH⁻ ⇌ Zn(OH)₄²⁻
  AgNH3_2: 1.66e7, // Ag⁺ + 2 NH₃ ⇌ Ag(NH₃)₂⁺
} as const;

/**
 * Simultaneously solves acid–base speciation, metal–ligand complexation,
 * solid-phase precipitation/dissolution (using activity-corrected IAP vs Ksp(T)),
 * and Davies ionic strength via damped outer fixed-point iteration with
 * bracketed Newton–Raphson charge-balance root-finding.
 */
export function solveCoupledEquilibrium(
  mixture: Mixture,
  options?: { useActivities?: boolean; maxIterations?: number },
): CoupledEquilibriumResult | null {
  const { q: quantities, ml: totalMl, temp } = mixture;
  if (!totalMl) return null;
  const volumeMl = aqueousWaterMl(quantities, totalMl);
  if (!volumeMl) return null;

  const useActivities = options?.useActivities !== false;
  const maxIterations = Math.max(5, options?.maxIterations ?? 80);
  const pk = pKw(temp);
  const kw = 10 ** -pk;
  const kbNH3 = 1.8e-5;
  const molar = (id: string) => (quantities[id] || 0) / volumeMl;

  // Build parsed solid definitions for all solids whose component elements appear.
  const solidTotals = new Map<string, number>();
  const ionTotals: Record<string, number> = {};
  const addIonTotal = (id: string, val: number) => {
    if (val > 0) ionTotals[id] = (ionTotals[id] || 0) + val;
  };

  for (const [id, mmol] of Object.entries(quantities)) {
    if (mmol <= 0 || id.endsWith("_s") || PURE_LIQUID_PROPS[id]) continue;
    // Conjugates are counted once through the parent acid's analytical total.
    if (id.startsWith("conjugate:")) continue;
    if (id === "Cu(NH3)4") {
      addIonTotal("Cu", mmol / volumeMl);
      addIonTotal("NH3_TOT", (4 * mmol) / volumeMl);
    } else if (id === "Zn(OH)4") {
      addIonTotal("Zn", mmol / volumeMl);
    } else if (id === "Ag(NH3)2") {
      addIonTotal("Ag", mmol / volumeMl);
      addIonTotal("NH3_TOT", (2 * mmol) / volumeMl);
    } else if (id === "ref:NH3" || id === "NH4") {
      addIonTotal("NH3_TOT", mmol / volumeMl);
    } else if (id === "Ac" || id === "HAc") {
      addIonTotal("AC_TOT", mmol / volumeMl);
    } else if (id === "CO3" || id === "HCO3") {
      addIonTotal("CO3_TOT", mmol / volumeMl);
    } else if (id !== "H" && id !== "OH") {
      addIonTotal(id, mmol / volumeMl);
    }
  }

  const parsedSolids = G.solids.map((solidDef) => {
    const partIds = solidDef.parts.split(" ");
    const x = partIds.filter((id) => id === solidDef.a).length;
    const y = partIds.length - x;
    return {
      ...solidDef,
      effKsp: kspAtTemp(solidDef.id, solidDef.ksp, temp),
      x,
      y,
      za: Math.abs(records.get(solidDef.a)?.charge ?? 1),
      zb: Math.abs(records.get(solidDef.b)?.charge ?? 1),
    };
  });

  // Fold existing solid quantities into conserved analytical totals.
  for (const s of parsedSolids) {
    const solidM = molar(s.id);
    if (solidM <= 0) continue;
    solidTotals.set(s.id, solidM);
    addIonTotal(s.a, s.x * solidM);
    if (s.b === "CO3") addIonTotal("CO3_TOT", s.y * solidM);
    else if (s.b !== "OH") addIonTotal(s.b, s.y * solidM);
  }

  // Only solids whose cation & anion totals exist can participate.
  const activeSolids = parsedSolids.filter((s) => {
    const hasA = (ionTotals[s.a] || 0) > 0;
    const hasB =
      s.b === "OH"
        ? true
        : s.b === "CO3"
          ? (ionTotals.CO3_TOT || 0) > 0
          : (ionTotals[s.b] || 0) > 0;
    return hasA && hasB;
  });

  // Target net aqueous charge from the starting mixture (conserved across all reactions).
  let targetCharge = molar("H") - molar("OH");
  for (const [id, mmol] of Object.entries(quantities)) {
    if (
      mmol <= 0 ||
      id === "H" ||
      id === "OH" ||
      id.endsWith("_s") ||
      PURE_LIQUID_PROPS[id]
    ) {
      continue;
    }
    const z = records.get(id)?.charge ?? 0;
    if (z) targetCharge += (z * mmol) / volumeMl;
  }

  const activePoly = activeAcids(quantities, volumeMl);

  // Track current precipitated solid concentrations (mol/L equivalent).
  const solidConc: Record<string, number> = {};
  for (const s of activeSolids) {
    solidConc[s.id] = solidTotals.get(s.id) || 0;
  }

  const nh3Total = ionTotals.NH3_TOT || 0;
  const acTotal = ionTotals.AC_TOT || 0;
  const co3Total = ionTotals.CO3_TOT || 0;

  // Spectator & fixed non-acid/base ion charge (excluding species recomputed explicitly).
  const dynamicKeys = new Set([
    "NH3_TOT",
    "AC_TOT",
    "CO3_TOT",
    "H",
    "OH",
    "ref:NH3",
    "NH4",
    "Ac",
    "HAc",
    "CO3",
    "HCO3",
  ]);
  const nonAcidSolidsIonTotal = (ionId: string) => {
    let used = 0;
    for (const s of activeSolids) {
      if (s.a === ionId) used += s.x * (solidConc[s.id] || 0);
      if (s.b === ionId) used += s.y * (solidConc[s.id] || 0);
    }
    return Math.max(0, (ionTotals[ionId] || 0) - used);
  };

  let ionicStrength = 0.01;
  let gamma1 = 1;
  let gamma2 = 1;
  let gamma3 = 1;
  let phValue = 7;
  let hydrogen = 1e-7;
  let hydroxide = kw / hydrogen;
  let freeNH3 = 0;
  let nh4 = 0;
  let cuFree = 0;
  let cuNH3 = 0;
  let znFree = 0;
  let znOH = 0;
  let agFree = 0;
  let agNH3 = 0;
  let acFree = 0;
  let hco3Free = 0;
  let co3Free = 0;
  let converged = false;
  let iterations = 0;
  let residual = Infinity;

  const gammaOf = (z: number) => {
    const abs = Math.abs(z);
    if (!useActivities || abs === 0) return 1;
    if (abs === 1) return gamma1;
    if (abs === 2) return gamma2;
    return gamma3;
  };

  const solveComplexation = (
    cuAq: number,
    znAq: number,
    agAq: number,
    oh: number,
    h: number,
  ) => {
    const ohAct = gamma1 * oh;
    const znDenom = 1 + COMPLEX_BETA.ZnOH_4 * Math.pow(ohAct, 4);
    const localZnFree = znAq / znDenom;
    const localZnOH = znAq - localZnFree;

    const alphaNH3 = (kbNH3 * h) / (kbNH3 * h + kw); // fraction as NH4+
    const fracNeutralNH3 = Math.max(1e-18, 1 - alphaNH3);
    let localFreeNH3 = nh3Total * fracNeutralNH3;
    let localCuFree = cuAq;
    let localCuNH3 = 0;
    let localAgFree = agAq;
    let localAgNH3 = 0;

    if (nh3Total > 0 && (cuAq > 0 || agAq > 0)) {
      const boundNH3 = (l: number) => {
        const l2 = l * l;
        const l4 = l2 * l2;
        const cCu =
          (cuAq * COMPLEX_BETA.CuNH3_4 * l4) / (1 + COMPLEX_BETA.CuNH3_4 * l4);
        const cAg =
          (agAq * COMPLEX_BETA.AgNH3_2 * l2) / (1 + COMPLEX_BETA.AgNH3_2 * l2);
        return l / fracNeutralNH3 + 4 * cCu + 2 * cAg - nh3Total;
      };
      let lo = 0;
      let hi = nh3Total * fracNeutralNH3;
      if (hi > 0) {
        for (let iter = 0; iter < 60; iter++) {
          const mid = 0.5 * (lo + hi);
          if (mid === lo || mid === hi) break;
          if (boundNH3(mid) > 0) hi = mid;
          else lo = mid;
        }
        localFreeNH3 = 0.5 * (lo + hi);
        const l2 = localFreeNH3 * localFreeNH3;
        const l4 = l2 * l2;
        localCuNH3 =
          (cuAq * COMPLEX_BETA.CuNH3_4 * l4) / (1 + COMPLEX_BETA.CuNH3_4 * l4);
        localCuFree = cuAq - localCuNH3;
        localAgNH3 =
          (agAq * COMPLEX_BETA.AgNH3_2 * l2) / (1 + COMPLEX_BETA.AgNH3_2 * l2);
        localAgFree = agAq - localAgNH3;
      }
    }

    return {
      freeNH3: localFreeNH3,
      nh4: (nh3Total > 0 ? localFreeNH3 / fracNeutralNH3 : 0) * alphaNH3,
      cuFree: localCuFree,
      cuNH3: localCuNH3,
      znFree: localZnFree,
      znOH: localZnOH,
      agFree: localAgFree,
      agNH3: localAgNH3,
    };
  };

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;
    gamma1 = useActivities ? daviesGamma(1, ionicStrength) : 1;
    gamma2 = useActivities ? daviesGamma(2, ionicStrength) : 1;
    gamma3 = useActivities ? daviesGamma(3, ionicStrength) : 1;
    const kwEff = kw / (gamma1 * gamma1);

    // Current free aqueous totals given current precipitated solid amounts.
    const co3SolidUsed = activeSolids.reduce(
      (sum, s) => sum + (s.b === "CO3" ? s.y * (solidConc[s.id] || 0) : 0),
      0,
    );
    const co3Aq = Math.max(0, co3Total - co3SolidUsed);
    const cuAq = nonAcidSolidsIonTotal("Cu");
    const znAq = nonAcidSolidsIonTotal("Zn");
    const agAq = nonAcidSolidsIonTotal("Ag");
    const sulfateAq = nonAcidSolidsIonTotal("SO4");
    // H+ and HSO4- have equal Davies factors. Only the SO4 factor remains.
    const ka2 = G.acids.bisulfate / gamma2;
    // Convert thermodynamic Ka to concentration constants for this iteration.
    const kaAc = G.acids.acetate / (gamma1 * gamma1);
    const k1C = 4.3e-7 / (gamma1 * gamma1);
    const k2C = G.acids.carbonate / gamma2;
    const conditional = activePoly.map(({ ks, amount }) => ({
      amount,
      ks: ks.map((k, i) => (k * gammaOf(i)) / (gamma1 * gammaOf(i + 1))),
    }));

    // Precompute net charge of all non-dynamic aqueous ions (excluding Cu, Zn, Ag which are handled via complexation).
    let fixedIonCharge = 0;
    const otherMetalsHydrolysis: {
      id: string;
      amount: number;
      invKa: number;
    }[] = [];
    for (const [id, total] of Object.entries(ionTotals)) {
      if (dynamicKeys.has(id) || id === "Cu" || id === "Zn" || id === "Ag")
        continue;
      const aq = nonAcidSolidsIonTotal(id);
      const z = records.get(id)?.charge ?? 0;
      if (z) fixedIonCharge += z * aq;
      const hyd = METAL_HYDROLYSIS.find(([mId]) => mId === id);
      if (hyd) {
        otherMetalsHydrolysis.push({ id, amount: aq, invKa: 10 ** hyd[1] });
      }
    }

    const chargeBalance = (
      h: number,
      metal = "",
      removed = 0,
      charge = 0,
      carbonLoss = 0,
    ) => {
      const oh = kwEff / h;
      const cu = metal === "Cu" ? cuAq - removed : cuAq;
      const zn = metal === "Zn" ? znAq - removed : znAq;
      const fixedLoss = metal === "Cu" || metal === "Zn" ? 0 : charge * removed;
      const comp = solveComplexation(cu, zn, agAq, oh, h);
      const acTerm = (acTotal * kaAc) / (kaAc + h);
      const carbDenom = h * h + k1C * h + k1C * k2C;
      const carbonLeft = co3Aq - carbonLoss;
      const hco3Term = (carbonLeft * k1C * h) / carbDenom;
      const co3Term = (carbonLeft * k1C * k2C) / carbDenom;
      const polyTerm = conditional.reduce(
        (sum, acid) => sum + acid.amount * acidChargeStats(h, acid.ks).charge,
        0,
      );
      const otherHyd = otherMetalsHydrolysis.reduce(
        (sum, m) =>
          sum +
          (m.id === metal ? m.amount - removed : m.amount) / (1 + h * m.invKa),
        0,
      );
      const cuHyd = comp.cuFree / (1 + h * 1e8);
      const znHyd = comp.znFree / (1 + h * 1e9);

      return (
        h -
        oh +
        comp.nh4 -
        acTerm -
        hco3Term -
        2 * co3Term -
        polyTerm +
        fixedIonCharge -
        fixedLoss +
        (sulfateAq * h) / (ka2 + h) +
        2 * cu -
        cuHyd +
        2 * comp.znFree -
        2 * comp.znOH -
        znHyd +
        agAq -
        otherHyd -
        targetCharge
      );
    };

    const nextPh = solvePhNewton(chargeBalance);
    const nextH = 10 ** -nextPh;
    const nextOH = kwEff / nextH;
    const comp = solveComplexation(cuAq, znAq, agAq, nextOH, nextH);

    const carbDenom = nextH * nextH + k1C * nextH + k1C * k2C;
    const alpha1C = (k1C * nextH) / carbDenom;
    const alpha2C = (k1C * k2C) / carbDenom;
    const nextHCO3 = co3Aq * alpha1C;
    const nextCO3 = co3Aq * alpha2C;
    const nextAc = (acTotal * kaAc) / (kaAc + nextH);

    // Update solid concentrations simultaneously against activity-corrected IAP vs Ksp(T).
    let maxDelta = Math.abs(nextPh - phValue) * 1e-4;
    const damping = iter <= 25 ? 0.65 : 0.4;

    // When a divalent metal forms both MCO3 and M(OH)2, alternating
    // precipitation can converge very slowly. At coexistence both Ksp
    // equations determine free metal and dissolved carbon for a given pH.
    const carbonate = activeSolids.find((s) => s.b === "CO3" && s.x === 1);
    const hydroxideSolid = activeSolids.find(
      (s) => s.b === "OH" && s.a === carbonate?.a && s.y === 2,
    );
    let coexist = false;
    if (
      activeSolids.length === 2 &&
      carbonate &&
      hydroxideSolid &&
      carbonate.a !== "Zn"
    ) {
      const metal = carbonate.a;
      const total = ionTotals[metal];
      const current = nonAcidSolidsIonTotal(metal);
      const dissolved = (h: number) => {
        const metalFree =
          hydroxideSolid.effKsp / (gamma2 * ((gamma1 * kwEff) / h) ** 2);
        const alpha = (k1C * k2C) / (h * h + k1C * h + k1C * k2C);
        const carbon = carbonate.effKsp / (gamma2 * gamma2 * metalFree * alpha);
        return { metalFree, carbon };
      };
      const root = solvePhNewton((h) => {
        const { metalFree, carbon } = dissolved(h);
        return chargeBalance(h, metal, current - metalFree, 2, co3Aq - carbon);
      });
      const { metalFree, carbon } = dissolved(10 ** -root);
      const salt = co3Total - carbon;
      const hydroxideAmount = total - metalFree - salt;
      if (salt >= 0 && hydroxideAmount >= 0) {
        coexist = true;
        for (const [id, amount] of [
          [carbonate.id, salt],
          [hydroxideSolid.id, hydroxideAmount],
        ] as const) {
          maxDelta = Math.max(maxDelta, Math.abs(solidConc[id] - amount));
          solidConc[id] = amount;
        }
      }
    }
    for (const s of activeSolids) {
      if (coexist) break;
      const aTotal = nonAcidSolidsIonTotal(s.a);
      const lNH3 = comp.freeNH3;
      const ohAct = gamma1 * nextOH;
      const freeFactorA =
        s.a === "Cu"
          ? 1 / (1 + COMPLEX_BETA.CuNH3_4 * Math.pow(lNH3, 4))
          : s.a === "Zn"
            ? 1 / (1 + COMPLEX_BETA.ZnOH_4 * Math.pow(ohAct, 4))
            : s.a === "Ag"
              ? 1 / (1 + COMPLEX_BETA.AgNH3_2 * Math.pow(lNH3, 2))
              : 1;
      const bTotal =
        s.b === "OH"
          ? nextOH
          : s.b === "CO3"
            ? co3Aq
            : nonAcidSolidsIonTotal(s.b);
      const freeFactorB =
        s.b === "CO3" ? alpha2C : s.b === "SO4" ? ka2 / (ka2 + nextH) : 1;
      const ga = gammaOf(s.za);
      const gb = gammaOf(s.zb);
      const curSolid = solidConc[s.id] || 0;

      const iapAtDelta = (delta: number) => {
        // Hydroxide and carbonate activities depend strongly on the trial pH.
        // Rebalance charge at each candidate extent to avoid oscillation.
        if ((s.b === "OH" || s.b === "CO3") && delta !== 0) {
          const removed = s.x * delta;
          const carbonLoss = s.b === "CO3" ? s.y * delta : 0;
          const trialH =
            10 **
            -solvePhNewton((h) =>
              chargeBalance(h, s.a, removed, s.za, carbonLoss),
            );
          const trialOH = kwEff / trialH;
          let free = Math.max(0, aTotal - removed);
          if (s.a === "Cu" || s.a === "Zn") {
            const trial = solveComplexation(
              s.a === "Cu" ? free : cuAq,
              s.a === "Zn" ? free : znAq,
              agAq,
              trialOH,
              trialH,
            );
            free = s.a === "Cu" ? trial.cuFree : trial.znFree;
          }
          if (s.a === "Ag")
            free = solveComplexation(cuAq, znAq, free, trialOH, trialH).agFree;
          const anion =
            s.b === "OH"
              ? trialOH
              : (Math.max(0, co3Aq - carbonLoss) * k1C * k2C) /
                (trialH * trialH + k1C * trialH + k1C * k2C);
          return (ga * free) ** s.x * (gb * anion) ** s.y;
        }
        const aConc = Math.max(0, (aTotal - s.x * delta) * freeFactorA);
        const bConc =
          s.b === "OH"
            ? Math.max(0, nextOH)
            : Math.max(0, (bTotal - s.y * delta) * freeFactorB);
        return Math.pow(ga * aConc, s.x) * Math.pow(gb * bConc, s.y);
      };

      let lo = -curSolid;
      let hi =
        s.b === "OH" ? aTotal / s.x : Math.min(aTotal / s.x, bTotal / s.y);

      let targetDelta = 0;
      const iapLo = iapAtDelta(lo);
      const iapZero = iapAtDelta(0);

      if (iapLo <= s.effKsp && curSolid > 0) {
        targetDelta = lo; // Undersaturated even if all solid dissolves.
      } else if (iapZero <= s.effKsp && curSolid === 0) {
        targetDelta = 0; // No solid present and undersaturated.
      } else if (Math.abs(iapZero - s.effKsp) / s.effKsp < 1e-10) {
        targetDelta = 0;
      } else {
        let bLo = iapZero > s.effKsp ? 0 : lo;
        let bHi = iapZero > s.effKsp ? hi : 0;
        for (let step = 0; step < 64; step++) {
          const mid = 0.5 * (bLo + bHi);
          if (
            mid === bLo ||
            mid === bHi ||
            ((s.b === "OH" || s.b === "CO3") && bHi - bLo < 1e-14)
          )
            break;
          if (iapAtDelta(mid) > s.effKsp) bLo = mid;
          else bHi = mid;
        }
        targetDelta = 0.5 * (bLo + bHi);
      }

      const nextSolid = Math.max(0, curSolid + damping * targetDelta);
      maxDelta = Math.max(maxDelta, Math.abs(nextSolid - curSolid));
      solidConc[s.id] = nextSolid;
    }

    // Recompute ionic strength with updated speciation.
    let nextI =
      0.5 *
      (nextH +
        nextOH +
        comp.nh4 +
        nextAc +
        nextHCO3 +
        4 * nextCO3 +
        4 * comp.cuFree +
        4 * comp.cuNH3 +
        4 * comp.znFree +
        4 * comp.znOH +
        comp.agFree +
        comp.agNH3);
    for (const [id] of Object.entries(ionTotals)) {
      if (dynamicKeys.has(id) || id === "Cu" || id === "Zn" || id === "Ag")
        continue;
      const z = records.get(id)?.charge ?? 0;
      if (!z) continue;
      const aq = nonAcidSolidsIonTotal(id);
      nextI +=
        0.5 * aq * (id === "SO4" ? 4 - (3 * nextH) / (ka2 + nextH) : z * z);
    }
    for (const acid of conditional) {
      nextI += 0.5 * acid.amount * acidChargeStats(nextH, acid.ks).iFactor;
    }
    maxDelta = Math.max(maxDelta, Math.abs(nextI - ionicStrength));
    ionicStrength = useActivities ? 0.5 * ionicStrength + 0.5 * nextI : nextI;

    phValue = nextPh;
    hydrogen = nextH;
    hydroxide = nextOH;
    freeNH3 = comp.freeNH3;
    nh4 = comp.nh4;
    cuFree = comp.cuFree;
    cuNH3 = comp.cuNH3;
    znFree = comp.znFree;
    znOH = comp.znOH;
    agFree = comp.agFree;
    agNH3 = comp.agNH3;
    acFree = nextAc;
    hco3Free = nextHCO3;
    co3Free = nextCO3;
    residual = maxDelta;

    if (maxDelta < 1e-10) {
      converged = true;
      break;
    }
  }

  // Build final speciation map (mmol) and saturation indices log10(IAP / Ksp(T)).
  const speciation: Record<string, number> = {
    H: hydrogen * volumeMl,
    OH: hydroxide * volumeMl,
  };
  if (freeNH3 > 0) speciation["ref:NH3"] = freeNH3 * volumeMl;
  if (nh4 > 0) speciation.NH4 = nh4 * volumeMl;
  if (acFree > 0) speciation.Ac = acFree * volumeMl;
  if (acTotal - acFree > 0) speciation.HAc = (acTotal - acFree) * volumeMl;
  const dissolvedCarbon =
    co3Total -
    activeSolids.reduce(
      (sum, s) => sum + (s.b === "CO3" ? s.y * solidConc[s.id] : 0),
      0,
    );
  const carbonic = dissolvedCarbon - hco3Free - co3Free;
  if (carbonic > 0) speciation["ref:H2CO3"] = carbonic * volumeMl;
  if (hco3Free > 0) speciation.HCO3 = hco3Free * volumeMl;
  if (co3Free > 0) speciation.CO3 = co3Free * volumeMl;
  if (cuFree > 0) speciation.Cu = cuFree * volumeMl;
  if (cuNH3 > 0) speciation["Cu(NH3)4"] = cuNH3 * volumeMl;
  if (znFree > 0) speciation.Zn = znFree * volumeMl;
  if (znOH > 0) speciation["Zn(OH)4"] = znOH * volumeMl;
  if (agFree > 0) speciation.Ag = agFree * volumeMl;
  if (agNH3 > 0) speciation["Ag(NH3)2"] = agNH3 * volumeMl;
  for (const [id] of Object.entries(ionTotals)) {
    if (dynamicKeys.has(id) || id === "Cu" || id === "Zn" || id === "Ag")
      continue;
    const aq = nonAcidSolidsIonTotal(id);
    if (aq > 0) speciation[id] = aq * volumeMl;
  }

  // Return actual HA/A- fractions, even after the last stock molecule
  // was consumed. The formal vessel inventory stays unchanged.
  for (const { id, amount, ks } of activePoly) {
    if (id !== "ref:H2O2" && records.get(id)?.importedModel?.kind !== "acid")
      continue;
    const ka = ks[0] / (gamma1 * gamma1);
    const total = amount * volumeMl;
    speciation[id] = (total * hydrogen) / (ka + hydrogen);
    speciation[id === "ref:H2O2" ? "HO2" : "conjugate:" + id] =
      (total * ka) / (ka + hydrogen);
  }
  if (speciation.SO4) {
    const total = speciation.SO4;
    speciation.HSO4 =
      (total * hydrogen) / (G.acids.bisulfate / gamma2 + hydrogen);
    speciation.SO4 = total - speciation.HSO4;
  }
  const solidsOut: Record<string, number> = {};
  const saturationIndices: Record<string, number> = {};
  for (const s of activeSolids) {
    solidsOut[s.id] = (solidConc[s.id] || 0) * volumeMl;
    const aConc =
      s.a === "Cu"
        ? cuFree
        : s.a === "Zn"
          ? znFree
          : s.a === "Ag"
            ? agFree
            : nonAcidSolidsIonTotal(s.a);
    const bConc =
      s.b === "OH"
        ? hydroxide
        : s.b === "CO3"
          ? co3Free
          : s.b === "SO4"
            ? (speciation.SO4 ?? 0) / volumeMl
            : nonAcidSolidsIonTotal(s.b);
    const iap =
      Math.pow(gammaOf(s.za) * Math.max(0, aConc), s.x) *
      Math.pow(gammaOf(s.zb) * Math.max(0, bConc), s.y);
    saturationIndices[s.id] = iap > 0 ? Math.log10(iap / s.effKsp) : -Infinity;
  }

  return {
    converged,
    iterations,
    residual,
    ph: phValue,
    activityPh: -Math.log10(Math.max(1e-20, gamma1 * hydrogen)),
    ionicStrength,
    gamma1,
    gamma2,
    gamma3,
    speciation,
    solids: solidsOut,
    saturationIndices,
  };
}

export function redox(potentialV: number, electrons: number, temp: number) {
  const deltaG = (-electrons * 96485.33212 * potentialV) / 1000;
  return {
    deltaG,
    logK: (-deltaG * 1000) / (8.314462618 * (temp + 273.15) * Math.LN10),
  };
}

// Coordinate descent on the feasible solid quantities. Negative extent returns ions to solution.
export function equilibrate(
  quantities: Mixture["q"],
  volumeMl: number,
  temp = 25,
) {
  const pool = { ...quantities };
  // Quantities conserve formal acid equivalents. Only unprotonated sulfate
  // contributes to Q. Solve S = s + H_total*s/(Ka + s) in mmol.
  const protons = quantities.H || 0;
  const k = volumeMl * G.acids.bisulfate;
  function freeIon(id: string, total: number) {
    if (id !== "SO4" || !protons || !total) return total;
    const b = k + protons - total;
    const root = Math.hypot(b, 2 * Math.sqrt(total * k));
    return b >= 0 ? (2 * total * k) / (root + b) : (root - b) / 2;
  }
  function analyticalIon(id: string, free: number) {
    return id === "SO4" && protons && Number.isFinite(free)
      ? free + (protons * free) / (k + free)
      : free;
  }
  const possible = new Set(Object.keys(quantities));
  for (const solidDef of G.solids) {
    if (quantities[solidDef.id]) {
      possible.add(solidDef.a);
      possible.add(solidDef.b);
    }
  }

  const active = G.solids
    .filter((solidDef) => possible.has(solidDef.a) && possible.has(solidDef.b))
    .map((solidDef) => {
      const partIds = solidDef.parts.split(" ");
      const cationCoeff = partIds.filter((id) => id === solidDef.a).length;
      const anionCoeff = partIds.length - cationCoeff;
      const effKsp = kspAtTemp(solidDef.id, solidDef.ksp, temp);
      const ionProduct = (delta: number) =>
        Math.max(
          0,
          ((pool[solidDef.a] || 0) - delta * cationCoeff) / volumeMl,
        ) **
          cationCoeff *
        (freeIon(
          solidDef.b,
          Math.max(0, (pool[solidDef.b] || 0) - delta * anionCoeff),
        ) /
          volumeMl) **
          anionCoeff;
      return {
        ...solidDef,
        ksp: effKsp,
        x: cationCoeff,
        y: anionCoeff,
        product: ionProduct,
        initial: ionProduct(0),
      };
    })
    .sort(
      (first, second) =>
        second.initial / second.ksp - first.initial / first.ksp,
    );

  if (!active.length) return { changes: [], converged: true, pool };

  // With one shared ion there is a monotone scalar mass balance. Solving
  // for free ion directly avoids cancellation and slow phase exchange.
  const sharedIon = [active[0].a, active[0].b].find((ionId) =>
    active.every((solidDef) => solidDef.a === ionId || solidDef.b === ionId),
  );

  let converged = false;
  if (sharedIon) {
    const terms = active.map((solidDef) => {
      const [otherIon, sharedCoeff, otherCoeff] =
        solidDef.a === sharedIon
          ? ([solidDef.b, solidDef.x, solidDef.y] as const)
          : ([solidDef.a, solidDef.y, solidDef.x] as const);
      const totalOther =
        (quantities[otherIon] || 0) +
        otherCoeff * (quantities[solidDef.id] || 0);
      const freeOther = (freeShared: number) =>
        Math.min(
          totalOther,
          analyticalIon(
            otherIon,
            volumeMl *
              (solidDef.ksp /
                (freeIon(sharedIon, freeShared) / volumeMl) ** sharedCoeff) **
                (1 / otherCoeff),
          ),
        );
      return {
        solidDef,
        otherIon,
        sharedCoeff,
        otherCoeff,
        freeOther,
        totalOther,
      };
    });

    const totalShared =
      (quantities[sharedIon] || 0) +
      terms.reduce(
        (sum, term) =>
          sum + term.sharedCoeff * (quantities[term.solidDef.id] || 0),
        0,
      );

    let low = 0;
    let high = totalShared;
    for (let iteration = 0; iteration < 160; iteration++) {
      const mid = (low + high) / 2;
      if (mid === low || mid === high) break;
      const boundShared = terms.reduce(
        (sum, term) =>
          sum +
          (term.sharedCoeff * (term.totalOther - term.freeOther(mid))) /
            term.otherCoeff,
        0,
      );
      if (mid + boundShared > totalShared) high = mid;
      else low = mid;
    }

    pool[sharedIon] = (low + high) / 2;
    for (const term of terms) {
      pool[term.otherIon] = term.freeOther(pool[sharedIon]);
      pool[term.solidDef.id] =
        (term.totalOther - pool[term.otherIon]) / term.otherCoeff;
    }
    converged = true;
  }

  for (let iteration = 0; !sharedIon && iteration < 100; iteration++) {
    let maxChange = 0;
    for (const solidDef of active) {
      let low = -(pool[solidDef.id] || 0);
      let high = Math.min(
        (pool[solidDef.a] || 0) / solidDef.x,
        (pool[solidDef.b] || 0) / solidDef.y,
      );
      if (solidDef.product(low) <= solidDef.ksp) {
        high = low;
      } else {
        for (let step = 0; step < 64; step++) {
          const mid = (high + low) / 2;
          if (mid === high || mid === low) break;
          if (solidDef.product(mid) > solidDef.ksp) low = mid;
          else high = mid;
        }
      }
      const delta = (low + high) / 2;
      pool[solidDef.a] = (pool[solidDef.a] || 0) - solidDef.x * delta;
      pool[solidDef.b] = (pool[solidDef.b] || 0) - solidDef.y * delta;
      pool[solidDef.id] = (pool[solidDef.id] || 0) + delta;
      maxChange = Math.max(maxChange, Math.abs(delta));
    }
    if (maxChange < 1e-11) {
      converged = true;
      break;
    }
  }

  const changes = active
    .map((solidDef) => ({
      id: solidDef.id,
      a: solidDef.a,
      b: solidDef.b,
      ksp: solidDef.ksp,
      initial: solidDef.initial,
      final: solidDef.product(0),
      extent: (pool[solidDef.id] || 0) - (quantities[solidDef.id] || 0),
    }))
    .sort((first, second) => first.extent - second.extent);

  return { changes, converged, pool };
}

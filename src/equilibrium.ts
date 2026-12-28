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
  const upperIndex = pKwTable.findIndex(([tempPoint]) => tempPoint >= clampedTemp);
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
    const prop = PURE_LIQUID_PROPS[id];
    if (!prop) continue;
    const mass = G.get(id)?.mass ?? 0;
    if (mass > 0 && prop.density > 0) {
      nonWaterVol += (mmol * mass) / (prop.density * 1000);
    }
  }
  const waterMl = totalMl - nonWaterVol;
  return waterMl > 1e-9 ? waterMl : 0;
}

const SKIP_RAW_ION = new Set(["H", "OH", "NH4", "Ac", "HAc", "CO3", "HCO3"]);

// Weak organic / polyprotic acids (pKa constants at 25 °C).
const POLYPROTIC_ACIDS: readonly { id: string; ks: readonly number[] }[] = [
  { id: "ref:H3PO4", ks: [7.5e-3, 6.2e-8, 4.2e-13] },
  { id: "ref:C2H2O4", ks: [5.6e-2, 5.4e-5] },
  { id: "ref:C6H8O7", ks: [7.4e-4, 1.7e-5, 4.0e-7] },
  { id: "ref:C3H6O3", ks: [1.38e-4] },
  { id: "ref:C9H8O4", ks: [3.2e-4] },
  { id: "ref:C7H6O2", ks: [6.3e-5] },
  { id: "ref:C7H6O3", ks: [1.07e-3] },
];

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
  const acetate = molarity("Ac") + molarity("HAc");
  const carbon = molarity("CO3") + molarity("HCO3");
  const ammonia = molarity("ref:NH3") + molarity("NH4");
  const ammoniaKb = 1.8e-5;
  const excess =
    molarity("OH") -
    molarity("H") -
    molarity("NH4") +
    molarity("Ac") +
    molarity("HCO3") +
    2 * molarity("CO3");

  const activePoly = POLYPROTIC_ACIDS.filter(({ id }) => quantities[id]).map(
    ({ id, ks }) => ({ amount: molarity(id), ks }),
  );

  // First hydrolysis only, approximate pKa values of hydrated metal ions.
  const metals = [
    ["Fe3", 2.2],
    ["Cu", 8],
    ["Fe", 9.5],
    ["Zn", 9],
    ["Mg", 11.4],
  ] as const;

  const hydrolysis = metals
    .filter(([id]) => quantities[id])
    .map(([id, pKa]) => ({ amount: molarity(id), invKa: 10 ** pKa }));

  let phValue: number;
  let hydrogen: number;
  if (!acetate && !carbon && !ammonia && !activePoly.length && !hydrolysis.length) {
    // Stable quadratic for either sign, including pure water.
    const major =
      (Math.hypot(excess, 2 * Math.sqrt(kw)) + Math.abs(excess)) / 2;
    hydrogen = excess > 0 ? kw / major : major;
    phValue = -Math.log10(hydrogen);
  } else {
    const chargeBalance = (h: number) =>
      h +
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

    let lowPh = -3;
    let highPh = 18;
    for (let iteration = 0; iteration < 54; iteration++) {
      const midPh = (lowPh + highPh) / 2;
      if (chargeBalance(10 ** -midPh) > 0) lowPh = midPh;
      else highPh = midPh;
    }
    phValue = (lowPh + highPh) / 2;
    hydrogen = 10 ** -phValue;
  }

  const hydroxide = kw / hydrogen;
  const ammonium = (ammonia * (ammoniaKb * hydrogen)) / (ammoniaKb * hydrogen + kw);
  const acetateEq = (acetate * ka) / (ka + hydrogen);
  const carbDenom = hydrogen * hydrogen + k1 * hydrogen + k1 * k2;
  const bicarbonateEq = (carbon * k1 * hydrogen) / carbDenom;
  const carbonateEq = (carbon * k1 * k2) / carbDenom;

  let ionicStrength =
    0.5 *
    (hydrogen +
      hydroxide +
      ammonium +
      acetateEq +
      bicarbonateEq +
      4 * carbonateEq);
  for (const [id, amount] of Object.entries(quantities)) {
    if (SKIP_RAW_ION.has(id) || PURE_LIQUID_PROPS[id] || id.endsWith("_s")) continue;
    const charge = records.get(id)?.charge ?? 0;
    if (!charge) continue;
    ionicStrength += 0.5 * (amount / volumeMl) * charge * charge;
  }
  for (const acid of activePoly) {
    ionicStrength += 0.5 * acid.amount * acidChargeStats(hydrogen, acid.ks).iFactor;
  }

  const gamma1 = daviesGamma(1, ionicStrength);
  const gamma2 = daviesGamma(2, ionicStrength);
  const activityPh = -Math.log10(Math.max(1e-20, gamma1 * hydrogen));

  return {
    ph: phValue,
    activityPh,
    ionicStrength,
    gamma1,
    gamma2,
    hydrogen,
    hydroxide,
    ammonium,
    bicarbonate: bicarbonateEq,
    neutral: pk / 2,
    acetate: acetateEq,
    carbonate: carbonateEq,
    waterMl: volumeMl,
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
        Math.max(0, ((pool[solidDef.a] || 0) - delta * cationCoeff) / volumeMl) **
          cationCoeff *
        Math.max(0, ((pool[solidDef.b] || 0) - delta * anionCoeff) / volumeMl) **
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
    .sort((first, second) => second.initial / second.ksp - first.initial / first.ksp);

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
          volumeMl *
            (solidDef.ksp / (freeShared / volumeMl) ** sharedCoeff) **
              (1 / otherCoeff),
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
        (sum, term) => sum + term.sharedCoeff * (quantities[term.solidDef.id] || 0),
        0,
      );

    let low = 0;
    let high = totalShared;
    for (let iteration = 0; iteration < 160; iteration++) {
      const mid = (low + high) / 2;
      if (mid === low || mid === high) break;
      const boundShared = terms.reduce(
        (sum, term) =>
          sum + (term.sharedCoeff * (term.totalOther - term.freeOther(mid))) / term.otherCoeff,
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

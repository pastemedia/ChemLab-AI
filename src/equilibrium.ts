import { ChemGraph as G } from "./graph.ts";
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

// Ideal charge balance using analytical family totals; implicit solvent is a reservoir.
export function aqueous(mixture: Mixture) {
  const { q: quantities, ml: volumeMl, temp } = mixture;
  if (!volumeMl) return null;

  const pk = pKw(temp);
  const kw = 10 ** -pk;
  const ka = G.acids.acetate;
  const k1 = 4.3e-7;
  const k2 = G.acids.carbonate;

  const molarity = (id: string) => (quantities[id] || 0) / volumeMl;
  const acetate = molarity("Ac") + molarity("HAc");
  const carbon = molarity("CO3") + molarity("HCO3");
  const ammonia = molarity("ref:NH3");
  const ammoniaKb = 1.8e-5;
  const excess =
    molarity("OH") -
    molarity("H") +
    molarity("Ac") +
    molarity("HCO3") +
    2 * molarity("CO3");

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

  if (!acetate && !carbon && !ammonia && !hydrolysis.length) {
    // Stable quadratic for either sign, including pure water.
    const major =
      (Math.hypot(excess, 2 * Math.sqrt(kw)) + Math.abs(excess)) / 2;
    const hydrogen = excess > 0 ? kw / major : major;
    return {
      ph: -Math.log10(hydrogen),
      hydrogen,
      hydroxide: kw / hydrogen,
      neutral: pk / 2,
      acetate: 0,
      carbonate: 0,
    };
  }

  const chargeBalance = (hydrogen: number) =>
    hydrogen +
    excess -
    kw / hydrogen +
    (ammonia * (ammoniaKb * hydrogen)) / (ammoniaKb * hydrogen + kw) -
    (acetate * ka) / (ka + hydrogen) -
    (carbon * k1 * (hydrogen + 2 * k2)) /
      (hydrogen * hydrogen + k1 * hydrogen + k1 * k2) -
    hydrolysis.reduce(
      (sum, metal) => sum + metal.amount / (1 + hydrogen * metal.invKa),
      0,
    );

  let lowPh = -3;
  let highPh = 18;
  for (let iteration = 0; iteration < 54; iteration++) {
    const midPh = (lowPh + highPh) / 2;
    if (chargeBalance(10 ** -midPh) > 0) lowPh = midPh;
    else highPh = midPh;
  }

  const phValue = (lowPh + highPh) / 2;
  const hydrogen = 10 ** -phValue;
  return {
    ph: phValue,
    hydrogen,
    hydroxide: kw / hydrogen,
    neutral: pk / 2,
    acetate: (acetate * ka) / (ka + hydrogen),
    carbonate:
      (carbon * k1 * k2) / (hydrogen * hydrogen + k1 * hydrogen + k1 * k2),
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
export function equilibrate(quantities: Mixture["q"], volumeMl: number) {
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
      const ionProduct = (delta: number) =>
        Math.max(0, ((pool[solidDef.a] || 0) - delta * cationCoeff) / volumeMl) **
          cationCoeff *
        Math.max(0, ((pool[solidDef.b] || 0) - delta * anionCoeff) / volumeMl) **
          anionCoeff;
      return {
        ...solidDef,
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

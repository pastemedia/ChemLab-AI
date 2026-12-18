import { ChemGraph as G } from "./graph.ts";
import type { Mixture } from "./engine.ts";
// Approximate 1 atm pKw values for water. Linear interpolation in log space.
const points = [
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
  const t = Math.max(0, Math.min(100, temp)),
    i = points.findIndex(([x]) => x >= t);
  if (!i) return points[0][1];
  const [x, y] = points[i - 1],
    [u, v] = points[i];
  return y + ((v - y) * (t - x)) / (u - x);
}
// Ideal charge balance using analytical family totals; implicit solvent is a reservoir.
export function aqueous(v: Mixture) {
  const { q, ml, temp } = v;
  if (!ml) return null;
  const pk = pKw(temp),
    kw = 10 ** -pk,
    ka = G.acids.acetate,
    k1 = 4.3e-7,
    k2 = G.acids.carbonate;
  const n = (id: string) => (q[id] || 0) / ml;
  const acetate = n("Ac") + n("HAc"),
    carbon = n("CO3") + n("HCO3");
  const excess = n("OH") - n("H") + n("Ac") + n("HCO3") + 2 * n("CO3");
  // First hydrolysis only, approximate pKa values of hydrated metal ions.
  const metals = [
    ["Fe3", 2.2],
    ["Cu", 8],
    ["Fe", 9.5],
    ["Zn", 9],
    ["Mg", 11.4],
  ] as const;
  const hydrolysis = metals
    .filter(([id]) => q[id])
    .map(([id, p]) => ({ amount: n(id), invKa: 10 ** p }));
  if (!acetate && !carbon && !hydrolysis.length) {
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
  const charge = (h: number) =>
    h +
    excess -
    kw / h -
    (acetate * ka) / (ka + h) -
    (carbon * k1 * (h + 2 * k2)) / (h * h + k1 * h + k1 * k2) -
    hydrolysis.reduce((a, m) => a + m.amount / (1 + h * m.invKa), 0);
  let lo = -3,
    hi = 18;
  for (let i = 0; i < 54; i++) {
    const mid = (lo + hi) / 2;
    if (charge(10 ** -mid) > 0) lo = mid;
    else hi = mid;
  }
  const ph = (lo + hi) / 2,
    h = 10 ** -ph;
  return {
    ph,
    hydrogen: h,
    hydroxide: kw / h,
    neutral: pk / 2,
    acetate: (acetate * ka) / (ka + h),
    carbonate: (carbon * k1 * k2) / (h * h + k1 * h + k1 * k2),
  };
}
export function redox(E: number, electrons: number, temp: number) {
  const deltaG = (-electrons * 96485.33212 * E) / 1000;
  return {
    deltaG,
    logK: (-deltaG * 1000) / (8.314462618 * (temp + 273.15) * Math.LN10),
  };
}
// Coordinate descent on the feasible solid quantities. Negative extent returns ions to solution.
export function equilibrate(q: Mixture["q"], ml: number) {
  const pool = { ...q };
  const possible = new Set(Object.keys(q));
  for (const s of G.solids)
    if (q[s.id]) {
      possible.add(s.a);
      possible.add(s.b);
    }
  const active = G.solids
    .filter((s) => possible.has(s.a) && possible.has(s.b))
    .map((s) => {
      const ids = s.parts.split(" "),
        x = ids.filter((i) => i === s.a).length,
        y = ids.length - x;
      const product = (d: number) =>
        Math.max(0, ((pool[s.a] || 0) - d * x) / ml) ** x *
        Math.max(0, ((pool[s.b] || 0) - d * y) / ml) ** y;
      return { ...s, x, y, product, initial: product(0) };
    })
    .sort((s, t) => t.initial / t.ksp - s.initial / s.ksp);
  // With one shared ion there is a monotone scalar mass balance. Solving
  // for free ion directly avoids cancellation and slow phase exchange.
  const shared =
    active.length &&
    [active[0].a, active[0].b].find((id) =>
      active.every((s) => s.a === id || s.b === id),
    );
  if (!active.length) return { changes: [], converged: true, pool };
  let converged = false;
  if (shared) {
    const terms = active.map((s) => {
      const [other, m, n] =
        s.a === shared
          ? ([s.b, s.x, s.y] as const)
          : ([s.a, s.y, s.x] as const);
      const total = (q[other] || 0) + n * (q[s.id] || 0);
      const free = (x: number) =>
        Math.min(total, ml * (s.ksp / (x / ml) ** m) ** (1 / n));
      return { s, other, m, n, free, total };
    });
    const total =
      (q[shared] || 0) +
      terms.reduce((sum, t) => sum + t.m * (q[t.s.id] || 0), 0);
    let lo = 0,
      hi = total;
    for (let i = 0; i < 160; i++) {
      const x = (lo + hi) / 2;
      if (x === lo || x === hi) break;
      const bound = terms.reduce(
        (sum, t) => sum + (t.m * (t.total - t.free(x))) / t.n,
        0,
      );
      if (x + bound > total) hi = x;
      else lo = x;
    }
    pool[shared] = (lo + hi) / 2;
    for (const t of terms) {
      pool[t.other] = t.free(pool[shared]);
      pool[t.s.id] = (t.total - pool[t.other]) / t.n;
    }
    converged = true;
  }
  for (let i = 0; !shared && i < 100; i++) {
    let change = 0;
    for (const s of active) {
      let low = -(pool[s.id] || 0),
        high = Math.min((pool[s.a] || 0) / s.x, (pool[s.b] || 0) / s.y);
      if (s.product(low) <= s.ksp) high = low;
      else
        for (let j = 0; j < 64; j++) {
          const d = (high + low) / 2;
          if (d === high || d === low) break;
          if (s.product(d) > s.ksp) low = d;
          else high = d;
        }
      const d = (low + high) / 2;
      pool[s.a] = (pool[s.a] || 0) - s.x * d;
      pool[s.b] = (pool[s.b] || 0) - s.y * d;
      pool[s.id] = (pool[s.id] || 0) + d;
      change = Math.max(change, Math.abs(d));
    }
    if (change < 1e-11) {
      converged = true;
      break;
    }
  }
  const changes = active
    .map((s) => ({
      id: s.id,
      a: s.a,
      b: s.b,
      ksp: s.ksp,
      initial: s.initial,
      final: s.product(0),
      extent: (pool[s.id] || 0) - (q[s.id] || 0),
    }))
    .sort((a, b) => a.extent - b.extent);
  return { changes, converged, pool };
}

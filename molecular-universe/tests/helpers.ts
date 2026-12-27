import { gammaP } from '../src/physics/special';
import { Edmd } from '../src/physics/edmd';
import { AIR, GASES, dHS, type Gas } from '../src/physics/gases';
import { KB, numberDensity, ATM } from '../src/physics/constants';
import { Dsmc, type DsmcOptions } from '../src/physics/dsmc';
import { N0, T0, lambdaOf } from '../src/solvers/cases';
import { cMean } from '../src/physics/gases';

/** Probability of a chi-square value at least this large if the hypothesis is true. */
export const chiSquareP = (chi2: number, dof: number) => 1 - gammaP(dof / 2, chi2 / 2);

/** Chi-square test of a sample against a distribution given by its cumulative function; bins of equal probability. */
export function goodness(sample: ArrayLike<number>, cdf: (x: number) => number, bins = 24): number {
  const c = new Float64Array(bins),
    n = sample.length;
  for (let i = 0; i < n; i++) c[Math.min(bins - 1, Math.max(0, Math.floor(cdf(sample[i]) * bins)))]++;
  let s = 0;
  for (const q of c) s += (q - n / bins) ** 2 / (n / bins);
  return chiSquareP(s, bins - 1);
}

/** Air at the given state in a periodic cube; lengths in nm, times in ps, masses in 1e-27 kg. */
export function airBox(N: number, seed = 3, T = 293.15, p = ATM): { md: Edmd; n: number; T: number } {
  const n = numberDensity(p, T),
    L = Math.cbrt(N / n) * 1e9,
    md = new Edmd({ n: N, L: [L, L, L], seed }),
    names = ['N2', 'O2', 'Ar'] as const;
  for (let i = 0; i < N; i++) {
    const u = md.rng.next(),
      s = u < AIR.N2 ? 0 : u < AIR.N2 + AIR.O2 ? 1 : 2;
    md.sp[i] = s;
    md.m[i] = GASES[names[s]].m * 1e27;
    md.r[i] = dHS(GASES[names[s]], T) * 0.5e9;
  }
  md.placeRandom();
  md.thermalise(KB * T * 1e21);
  md.start();
  return { md, n, T };
}

/** Argon at rest in a closed box of the DSMC solver, one cell row, periodic or with walls. */
export function gasBox(o: Partial<DsmcOptions> & { perCell?: number; cellsPerMfp?: number; ncell?: number } = {}): {
  s: Dsmc;
  lambda: number;
  tau: number;
  gas: Gas;
} {
  const gas = o.gas ?? GASES.Ar,
    model = o.model ?? 'VHS',
    lambda = lambdaOf(gas, model, N0, T0),
    tau = lambda / cMean(gas.m, T0),
    nc = o.ncell ?? 20,
    D = lambda / (o.cellsPerMfp ?? 4);
  const s = new Dsmc({
    gas,
    model,
    scheme: 'NTC',
    L: [nc * D, D],
    depth: D,
    cells: [nc, 1],
    particles: nc * (o.perCell ?? 50),
    n0: N0,
    T0,
    dt: 0.2 * tau,
    seed: 5,
    Ths: T0,
    sides: {},
    ...o,
  } as DsmcOptions);
  // no drift and exactly the temperature T0, so that the only noise left is that of the method
  let u = 0,
    v = 0,
    w = 0,
    e = 0;
  for (let i = 0; i < s.n; i++) {
    u += s.vx[i] / s.n;
    v += s.vy[i] / s.n;
    w += s.vz[i] / s.n;
  }
  for (let i = 0; i < s.n; i++) {
    s.vx[i] -= u;
    s.vy[i] -= v;
    s.vz[i] -= w;
    e += (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2) / s.n;
  }
  const f = Math.sqrt((3 * KB * T0) / gas.m / e);
  for (let i = 0; i < s.n; i++) {
    s.vx[i] *= f;
    s.vy[i] *= f;
    s.vz[i] *= f;
  }
  return { s, lambda, tau, gas };
}
export const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
/** Slope of a straight line through (x, y). */
export const slope = (x: number[], y: number[]) => {
  const a = mean(x),
    b = mean(y);
  let p = 0,
    q = 0;
  x.forEach((v, i) => {
    p += (v - a) * (y[i] - b);
    q += (v - a) ** 2;
  });
  return p / q;
};

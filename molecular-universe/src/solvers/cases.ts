import { KB } from '../physics/constants';
import { Dsmc, NM, cellState, type DsmcOptions, type Side } from '../physics/dsmc';
import { cMean, dHS, GASES, mfpHS, mfpVHS, type Gas } from '../physics/gases';
import { rankineHugoniot } from '../physics/shock';
import type { CollisionModel } from '../physics/scattering';
import type { Scheme } from '../physics/dsmc';

/** DSMC set-ups of the benchmark problems. The browser, the tests and the validation report share this file. */

export const T0 = 273;
/** Reference density at which lengths are expressed; results depend on the Knudsen number only. */
export const N0 = 1e20;
/** Mean free path of a collision model in equilibrium. */
export const lambdaOf = (g: Gas, model: CollisionModel, n: number, T: number, Ths = T0) =>
  model === 'HS' ? mfpHS(dHS(g, Ths), n) : mfpVHS(g, n, T);

export interface SlabParams {
  Kn: number;
  Uw: number;
  Tl: number;
  Th: number;
  N: number;
  cellsPerMfp?: number;
  gas?: Gas;
  model?: CollisionModel;
  scheme?: Scheme;
  seed?: number;
  alpha?: number;
  dtFactor?: number;
  cells?: number;
  aspect?: number;
  n0?: number;
}
/** Gas between parallel walls at y = 0 and y = L. Walls slide at -Uw and +Uw (m/s) and are held at Tl and Th. */
export function slab(p: SlabParams): { sim: Dsmc; L: number; lambda: number; v0: number } {
  const g = p.gas ?? GASES.Ar,
    model = p.model ?? 'VHS',
    n0 = p.n0 ?? N0,
    T = T0,
    lambda = lambdaOf(g, model, n0, T),
    L = lambda / p.Kn,
    ny = p.cells ?? Math.max(20, Math.min(400, Math.ceil((p.cellsPerMfp ?? 4) / p.Kn))),
    v0 = Math.sqrt((2 * KB * T) / g.m),
    asp = p.aspect ?? 1.6;
  const dt = Math.min((0.2 * lambda) / cMean(g.m, T), (0.5 * L) / ny / v0) * (p.dtFactor ?? 1),
    al = p.alpha ?? 1,
    gsi = al >= 1 ? undefined : ({ kind: 'maxwell', alpha: al } as const);
  const sim = new Dsmc({
    gas: g,
    model,
    scheme: p.scheme,
    L: [asp * L, L],
    depth: L,
    cells: [1, ny],
    particles: p.N,
    n0,
    T0: T,
    dt,
    seed: p.seed ?? 3,
    Ths: T,
    sides: {
      y0: { kind: 'wall', T: p.Tl, u: [-p.Uw, 0, 0], gsi },
      y1: { kind: 'wall', T: p.Th, u: [p.Uw, 0, 0], gsi },
    },
  });
  return { sim, L, lambda, v0 };
}

/** Give the simulators of a slab the velocity, temperature and density (at uniform pressure) of a smooth profile in units of v0 and T0. */
export function startFrom(
  s: Dsmc,
  v0: number,
  p: { y: ArrayLike<number>; u: ArrayLike<number>; T: ArrayLike<number> },
): void {
  const n = p.y.length,
    at = (A: ArrayLike<number>, y: number) => {
      let k = 0;
      while (k < n - 2 && p.y[k + 1] < y) k++;
      const t = Math.min(1, Math.max(0, (y - p.y[k]) / (p.y[k + 1] - p.y[k])));
      return A[k] + t * (A[k + 1] - A[k]);
    },
    r = s.rng;
  let lo = Infinity;
  for (let i = 0; i < n; i++) lo = Math.min(lo, p.T[i]);
  for (let i = 0; i < s.n; i++) {
    let y = r.next(),
      T = at(p.T, y);
    while (r.next() > lo / T) {
      y = r.next();
      T = at(p.T, y);
    }
    const c = v0 * Math.sqrt(T / 2);
    s.y[i] = y * s.Ly;
    s.vx[i] = at(p.u, y) * v0 + c * r.normal();
    s.vy[i] = c * r.normal();
    s.vz[i] = c * r.normal();
  }
  s.index();
}

export interface CavityParams {
  delta: number;
  U: number;
  N: number;
  cells: number;
  seed?: number;
  sin2?: boolean;
  scheme?: Scheme;
}
/** Square cavity, hard spheres, walls at T0, lid at y = L moving in +x with speed U (in units of sqrt(R T0)), optionally times sin^2(pi x). */
export function cavity(p: CavityParams): { sim: Dsmc; L: number; lambda: number; cs: number } {
  const g = GASES.Ar,
    Kn = 0.8885 / p.delta,
    lambda = lambdaOf(g, 'HS', N0, T0),
    L = lambda / Kn,
    cs = Math.sqrt((KB * T0) / g.m),
    w: Side = { kind: 'wall', T: T0 },
    dt = Math.min((0.2 * lambda) / cMean(g.m, T0), (0.4 * L) / p.cells / (1.5 * cs + p.U * cs));
  const sim = new Dsmc({
    gas: g,
    model: 'HS',
    scheme: p.scheme ?? 'NTC',
    L: [L, L],
    depth: L,
    cells: [p.cells, p.cells],
    particles: p.N,
    n0: N0,
    T0,
    dt,
    seed: p.seed ?? 5,
    Ths: T0,
    sides: {
      x0: w,
      x1: w,
      y0: w,
      y1: {
        kind: 'wall',
        T: T0,
        u: [p.U * cs, 0, 0],
        profile: p.sin2 === false ? undefined : (s) => Math.sin(Math.PI * s) ** 2,
      },
    },
  });
  return { sim, L, lambda, cs };
}

/** Plane shock of hard spheres. Samples are taken in the frame of the shock, whose position follows from the total mass. */
export class ShockCase {
  sim: Dsmc;
  lambda: number;
  X: number;
  bins: number;
  dx: number;
  M: Float64Array;
  samples = 0;
  v0: number;
  s: ReturnType<typeof rankineHugoniot>;
  fv: Float64Array;
  private stations = [-6, -2, -0.5, 0.5, 2, 6];
  nv = 60;
  vMin: number;
  vMax: number;
  constructor(
    readonly Mach: number,
    N: number,
    readonly half = 22,
    seed = 4,
  ) {
    const g = GASES.Ar;
    this.s = rankineHugoniot(Mach);
    const lam = (this.lambda = lambdaOf(g, 'HS', N0, T0)),
      Lx = 2 * half * lam,
      r2 = this.s.r2,
      cell = Math.min(0.25, 0.7 / r2) * lam,
      nx = Math.ceil(Lx / cell),
      v0 = (this.v0 = Math.sqrt((2 * KB * T0) / g.m)),
      u1 = this.s.u1 * v0,
      u2 = this.s.u2 * v0,
      s2 = Math.sqrt((KB * T0 * this.s.T2) / g.m),
      s1 = Math.sqrt((KB * T0) / g.m);
    this.X = Lx;
    const nMean = (1 + r2) / 2,
      sides = {
        x0: { kind: 'reservoir', T: T0, n: N0, u: [u1, 0, 0] } as Side,
        x1: { kind: 'reservoir', T: T0 * this.s.T2, n: N0 * r2, u: [u2, 0, 0] } as Side,
      };
    this.sim = new Dsmc({
      gas: g,
      model: 'HS',
      L: [Lx, lam],
      depth: lam,
      cells: [nx, 1],
      particles: Math.round((N * r2) / nMean),
      n0: N0 * r2,
      T0,
      dt: Math.min((0.15 * lam) / r2 / (s2 * 1.6), (0.35 * cell) / (u1 + s1)),
      seed,
      Ths: T0,
      sides,
      capacity: Math.ceil(N * 1.8),
      init: (rng, x, _y, v) => {
        const up = x < Lx / 2;
        if (up && rng.next() > 1 / r2) return false;
        const s = up ? s1 : s2;
        v[0] = (up ? u1 : u2) + s * rng.normal();
        v[1] = s * rng.normal();
        v[2] = s * rng.normal();
        return true;
      },
    });
    this.dx = 0.25 * lam;
    this.bins = Math.round((2 * (half - 4) * lam) / this.dx);
    this.M = new Float64Array(this.bins * NM);
    this.vMin = u2 - 4.2 * s2;
    this.vMax = Math.max(u1 + 4 * s1, u2 + 4.2 * s2);
    this.fv = new Float64Array(this.stations.length * this.nv);
  }
  /** instantaneous shock position from the number of molecules in the domain */
  center(): number {
    const F = this.sim.Fnum,
      A = this.sim.Ly * this.sim.Lz,
      m = (this.sim.n * F) / A / N0;
    return (this.s.r2 * this.X - m) / (this.s.r2 - 1);
  }
  step(sample: boolean): void {
    this.sim.step(sample ? () => this.collect() : false);
  }
  private collect(): void {
    const S = this.sim,
      c = this.center(),
      M = this.M,
      b2 = (this.bins * this.dx) / 2,
      { x, vx, vy, vz } = S;
    for (let i = 0; i < S.n; i++) {
      const q = Math.floor((x[i] - c + b2) / this.dx);
      if (q < 0 || q >= this.bins) continue;
      const k = q * NM,
        a = vx[i],
        b = vy[i],
        d = vz[i],
        e = a * a + b * b + d * d;
      M[k]++;
      M[k + 1] += a;
      M[k + 2] += b;
      M[k + 3] += d;
      M[k + 4] += a * a;
      M[k + 5] += b * b;
      M[k + 6] += d * d;
      M[k + 7] += a * b;
      M[k + 8] += a * d;
      M[k + 9] += b * d;
      M[k + 10] += e * a;
      M[k + 11] += e * b;
      M[k + 12] += e * d;
      M[k + 13] += e * e;
      const X = (x[i] - c) / this.lambda;
      for (let s = 0; s < this.stations.length; s++)
        if (Math.abs(X - this.stations[s]) < 0.25) {
          const v = Math.floor(((a - this.vMin) / (this.vMax - this.vMin)) * this.nv);
          if (v >= 0 && v < this.nv) this.fv[s * this.nv + v]++;
        }
    }
    this.samples++;
  }
  profile(): {
    x: Float64Array;
    rho: Float64Array;
    u: Float64Array;
    T: Float64Array;
    sigma: Float64Array;
    q: Float64Array;
  } {
    const n = this.bins,
      o = {
        x: new Float64Array(n),
        rho: new Float64Array(n),
        u: new Float64Array(n),
        T: new Float64Array(n),
        sigma: new Float64Array(n),
        q: new Float64Array(n),
      },
      S = this.sim,
      m = S.gas.m,
      w = S.Fnum / (this.dx * S.Ly * S.Lz),
      u1 = this.s.u1 * this.v0,
      r1 = N0 * m;
    for (let i = 0; i < n; i++) {
      const c = cellState(this.M, i * NM, Math.max(1, this.samples), w, m);
      o.x[i] = ((i + 0.5) * this.dx) / this.lambda - (n * this.dx) / 2 / this.lambda;
      o.rho[i] = c.n / N0;
      o.u[i] = c.u / u1;
      o.T[i] = c.T / T0;
      o.sigma[i] = c.sxx / (r1 * u1 * u1);
      o.q[i] = c.qx / (r1 * u1 ** 3);
    }
    // origin at the density midpoint, the convention of the published profiles
    const mid = (1 + this.s.r2) / 2;
    let sh = 0;
    for (let i = 1; i < n; i++)
      if (o.rho[i - 1] < mid && o.rho[i] >= mid) {
        sh = o.x[i - 1] + ((mid - o.rho[i - 1]) / (o.rho[i] - o.rho[i - 1])) * (o.x[i] - o.x[i - 1]);
        break;
      }
    for (let i = 0; i < n; i++) o.x[i] -= sh;
    return o;
  }
  get stationList() {
    return this.stations;
  }
}

export interface PlateParams {
  Kn: number;
  Thot: number;
  Tcold: number;
  N: number;
  cells: number;
  seed?: number;
  box?: number;
}
/** Thin vane of height h in the middle of a square chamber of side box*h. One face hot, the other cold. */
export function radiometer(p: PlateParams): { sim: Dsmc; h: number; L: number; p0: number } {
  const g = GASES.Ar,
    lam = lambdaOf(g, 'VHS', N0, T0),
    h = lam / p.Kn,
    L = (p.box ?? 2.6) * h,
    w: Side = { kind: 'wall', T: p.Tcold },
    dt = Math.min((0.2 * lam) / cMean(g.m, T0), (0.35 * L) / p.cells / Math.sqrt((2 * KB * p.Thot) / g.m));
  const sim = new Dsmc({
    gas: g,
    model: 'VHS',
    L: [L, L],
    depth: h,
    cells: [p.cells, p.cells],
    particles: p.N,
    n0: N0,
    T0: p.Tcold,
    dt,
    seed: p.seed ?? 6,
    sides: { x0: w, x1: w, y0: w, y1: w },
    plates: [{ x: L / 2, y0: (L - h) / 2, y1: (L + h) / 2, left: { T: p.Thot }, right: { T: p.Tcold } }],
  });
  return { sim, h, L, p0: N0 * KB * p.Tcold };
}
/** Two chambers at different temperature joined by a slit. */
export function transpiration(p: {
  Kn: number;
  T1: number;
  T2: number;
  N: number;
  cells: number;
  seed?: number;
  slit?: number;
  /** pressure of the cold side over that of the hot side at the start; without it both sides start with the same density */
  start?: number;
}): { sim: Dsmc; L: number; a: number } {
  const g = GASES.Ar,
    lam = lambdaOf(g, 'VHS', N0, T0),
    a = lam / p.Kn,
    L = a / (p.slit ?? 0.2),
    dt = Math.min((0.2 * lam) / cMean(g.m, T0), (0.35 * L) / p.cells / Math.sqrt((2 * KB * p.T2) / g.m));
  // the mean density stays N0, whatever the densities of the two sides are at the start
  const k = p.start ? (p.start * p.T2) / p.T1 : 1,
    up = (2 * k) / (1 + k);
  const W = (T: number): Side => ({ kind: 'wall', T }),
    sim = new Dsmc({
      gas: g,
      model: 'VHS',
      L: [2 * L, L],
      depth: a,
      cells: [2 * p.cells, p.cells],
      particles: Math.round(p.N * up),
      n0: N0 * up,
      T0,
      dt,
      seed: p.seed ?? 7,
      sides: { x0: W(p.T1), x1: W(p.T2), y0: { kind: 'specular' }, y1: { kind: 'specular' } },
      plates: [
        { x: L, y0: 0, y1: (L - a) / 2, left: { T: p.T1 }, right: { T: p.T2 } },
        { x: L, y0: (L + a) / 2, y1: L, left: { T: p.T1 }, right: { T: p.T2 } },
      ],
      init: (rng, x, _y, v) => {
        const T = x < L ? p.T1 : p.T2,
          s = Math.sqrt((KB * T) / g.m);
        if (k > 1 && x >= L && rng.next() > 1 / k) return false;
        v[0] = s * rng.normal();
        v[1] = s * rng.normal();
        v[2] = s * rng.normal();
        return true;
      },
    });
  return { sim, L, a };
}
/** Gas released from x < L0 into empty space. Lengths in units of L0. */
export function expansion(p: { Kn: number; N: number; cells?: number; seed?: number; span?: number }): {
  sim: Dsmc;
  L0: number;
  s: number;
} {
  const g = GASES.Ar,
    lam = lambdaOf(g, 'HS', N0, T0),
    L0 = lam / p.Kn,
    span = p.span ?? 4,
    Lx = span * L0,
    nx = p.cells ?? Math.max(80, Math.min(600, Math.ceil((2.5 * span) / p.Kn))),
    s = Math.sqrt((KB * T0) / g.m);
  const sim = new Dsmc({
    gas: g,
    model: 'HS',
    L: [Lx, L0],
    depth: L0,
    cells: [nx, 1],
    particles: p.N * span,
    n0: N0,
    T0,
    dt: Math.min((0.2 * lam) / cMean(g.m, T0), (0.3 * Lx) / nx / s),
    seed: p.seed ?? 8,
    Ths: T0,
    sides: { x0: { kind: 'specular' }, x1: { kind: 'vacuum' } },
    init: (_r, x) => x < L0,
    capacity: Math.ceil(p.N * 1.3) + 1000,
  });
  return { sim, L0, s };
}
export type { DsmcOptions };

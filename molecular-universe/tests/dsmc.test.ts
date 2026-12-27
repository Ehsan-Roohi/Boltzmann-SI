import { describe, expect, it } from 'vitest';
import type { Dsmc, Scheme } from '../src/physics/dsmc';
import type { CollisionModel } from '../src/physics/scattering';
import { KB } from '../src/physics/constants';
import { cMean } from '../src/physics/gases';
import { gamma } from '../src/physics/special';
import { speedCdf } from '../src/physics/maxwell';
import { deltaFromKn, solveCouette } from '../src/physics/dvm1d';
import { N0, T0, ShockCase, slab, startFrom } from '../src/solvers/cases';
import { gasBox, goodness, slope } from './helpers';

const MODELS: CollisionModel[] = ['HS', 'VHS', 'VSS'],
  SCHEMES: Scheme[] = ['NTC', 'MFS', 'SBT'],
  ALL = SCHEMES.flatMap((s) => MODELS.map((m) => [s, m] as const));
/** collisions of one molecule per second in equilibrium, n <sigma c_r>, for a cross section K c_r^(p-1) */
const rate = (s: Dsmc) => N0 * s.K * Math.pow((4 * KB * T0) / s.gas.m, s.p / 2) * (gamma((s.p + 3) / 2) / gamma(1.5));
const scale = (s: Dsmc) => s.n * Math.sqrt((KB * T0) / s.gas.m);

describe('collision step of DSMC', () => {
  it.each(ALL)('%s with %s conserves mass, momentum and energy', (scheme, model) => {
    const { s } = gasBox({ scheme, model, perCell: 100 }),
      a = s.totals();
    s.index();
    for (let k = 0; k < 200; k++) s.collide();
    const b = s.totals();
    expect(s.collisions).toBeGreaterThan(4000);
    expect(b.n).toBe(a.n);
    for (const q of ['px', 'py', 'pz'] as const) expect(Math.abs(b[q] - a[q]) / scale(s)).toBeLessThan(1e-12);
    expect(Math.abs(b.e / a.e - 1)).toBeLessThan(1e-12);
  });
  it.each(ALL)('%s with %s has the collision frequency of kinetic theory', (scheme, model) => {
    const { s } = gasBox({ scheme, model, perCell: 60, ncell: 30, dt: 0.05 * gasBox().tau });
    for (let k = 0; k < 4000; k++) s.step(false);
    const got = (2 * s.collisions) / s.n / s.time;
    expect(s.collisions).toBeGreaterThan(100000);
    expect(Math.abs(got / rate(s) - 1)).toBeLessThan(0.012);
  });
  it('has the mean free path that defines the Knudsen number', () => {
    for (const model of ['HS', 'VHS'] as const) {
      const { s, lambda } = gasBox({ model });
      expect(cMean(s.gas.m, T0) / rate(s) / lambda).toBeCloseTo(1, model === 'HS' ? 9 : 2);
    }
  });
});

describe('a closed box', () => {
  it('conserves mass and energy between elastic walls', () => {
    const W = { kind: 'specular' as const },
      { s } = gasBox({ sides: { x0: W, x1: W, y0: W, y1: W } }),
      a = s.totals();
    for (let k = 0; k < 1500; k++) s.step(false);
    const b = s.totals();
    expect(b.n).toBe(a.n);
    expect(Math.abs(b.e / a.e - 1)).toBeLessThan(1e-11);
    expect(s.wallHits).toBeGreaterThan(1000);
  });
  it('stays Maxwellian, and becomes Maxwellian from two opposing streams', () => {
    const { s } = gasBox({ perCell: 400, ncell: 25 }),
      c = Math.sqrt((3 * KB * T0) / s.gas.m),
      s2 = (KB * T0) / s.gas.m;
    for (let i = 0; i < s.n; i++) {
      s.vx[i] = (i % 2 ? 1 : -1) * 0.8 * c;
      const q = 0.6 * c,
        f = 6.28318530718 * s.rng.next();
      s.vy[i] = q * Math.cos(f);
      s.vz[i] = q * Math.sin(f);
    }
    const speeds = () => Float64Array.from({ length: s.n }, (_, i) => Math.hypot(s.vx[i], s.vy[i], s.vz[i])),
      axis = () => {
        let x = 0,
          y = 0;
        for (let i = 0; i < s.n; i++) {
          x += s.vx[i] ** 2;
          y += s.vy[i] ** 2;
        }
        return x / y;
      };
    expect(axis()).toBeGreaterThan(3);
    while (s.time < 14 * gasBox().tau) s.step(false);
    expect(goodness(speeds(), (q) => speedCdf(q, s2))).toBeGreaterThan(0.001);
    expect(axis()).toBeGreaterThan(0.95);
    expect(axis()).toBeLessThan(1.05);
    s.resetSampling();
    for (let k = 0; k < 2500; k++) s.step(k % 5 === 0);
    let k4 = 0,
      m = 0;
    for (let c0 = 0; c0 < s.nc; c0++) {
      const F = s.field(c0);
      m += F.T / s.nc;
      k4 += s.M[c0 * 14 + 13];
    }
    expect(Math.abs(m / T0 - 1)).toBeLessThan(0.006);
    let N = 0;
    for (let c0 = 0; c0 < s.nc; c0++) N += s.M[c0 * 14];
    expect(Math.abs(k4 / N / (15 * s2 * s2) - 1)).toBeLessThan(0.01); // the fourth moment of a Maxwellian is 15 (kT/m)^2
  });
  it('has noise that falls with the square root of the number of samples', () => {
    const M = [4, 16, 64, 256],
      E = M.map((m) => {
        let v = 0,
          n = 0;
        for (let r = 0; r < 12; r++) {
          const { s } = gasBox({ perCell: 30, ncell: 20, seed: 100 + r, dt: 2.5 * gasBox().tau });
          for (let k = 0; k < 5; k++) s.step(false);
          s.resetSampling();
          for (let k = 0; k < m; k++) s.step(true);
          for (let c = 0; c < s.nc; c++) {
            v += (s.field(c).T / T0 - 1) ** 2;
            n++;
          }
        }
        return Math.sqrt(v / n);
      });
    const k = slope(M.map(Math.log), E.map(Math.log));
    expect(k).toBeGreaterThan(-0.58);
    expect(k).toBeLessThan(-0.42);
    expect(E[0] / Math.sqrt(2 / (3 * 30 * 4))).toBeGreaterThan(0.85);
    expect(E[0] / Math.sqrt(2 / (3 * 30 * 4))).toBeLessThan(1.15);
  });
});

describe('flows', () => {
  const walls = { a: { T: 1, U: -0.5 }, b: { T: 1, U: 0.5 } };
  it('Couette flow: stress inside equals the drag on the walls and agrees with the kinetic model', () => {
    const Kn = 0.2,
      S = slab({ Kn, Uw: 1, Tl: T0, Th: T0, N: 24000, cells: 40, seed: 2 }),
      s = S.sim,
      ref = solveCouette({
        delta: deltaFromKn(Kn, 0.81),
        omega: 0.81,
        Pr: 2 / 3,
        wall0: walls.a,
        wall1: walls.b,
        ny: 61,
        nv: 24,
        tol: 1e-6,
      });
    s.sides.y0.u = [-0.5 * S.v0, 0, 0];
    s.sides.y1.u = [0.5 * S.v0, 0, 0];
    startFrom(s, S.v0, ref);
    for (let k = 0; k < 300; k++) s.step(false);
    s.resetSampling();
    for (let k = 0; k < 2400; k++) s.step(true);
    let p = 0,
      inner = 0;
    for (let q = 0; q < s.surf[2].length; q += 5) p += s.surf[2][q + 1];
    for (let q = 0; q < s.surf[3].length; q += 5) p -= s.surf[3][q + 1];
    const rho = N0 * s.gas.m,
      wall = Math.abs((p * s.Fnum) / (2 * s.Lx * s.Lz) / s.surfTime) / rho / S.v0 ** 2;
    for (let j = 0; j < s.ny; j++) inner += Math.abs(s.field(j).sxy) / s.ny / rho / S.v0 ** 2;
    expect(Math.abs(inner / wall - 1)).toBeLessThan(0.02); // sampling only after the collisions would make it several per cent too small
    expect(Math.abs(wall / Math.abs(ref.pxy[30]) - 1)).toBeLessThan(0.03);
    let e = 0;
    for (let j = 0; j < s.ny; j++) {
      const y = (j + 0.5) / s.ny;
      let k = 0;
      while (k < ref.y.length - 2 && ref.y[k + 1] < y) k++;
      const t = (y - ref.y[k]) / (ref.y[k + 1] - ref.y[k]);
      e += (s.field(j).u / S.v0 - (ref.u[k] + t * (ref.u[k + 1] - ref.u[k]))) ** 2 / s.ny;
    }
    expect(Math.sqrt(e)).toBeLessThan(0.012);
  });
  it('a shock wave keeps the fluxes of mass, momentum and energy', () => {
    const s = new ShockCase(2, 14000, 22, 3);
    for (let k = 0; k < 500; k++) s.step(false);
    for (let k = 0; k < 900; k++) s.step(true);
    const p = s.profile(),
      n = p.x.length,
      u1 = s.s.u1;
    const F = (i: number) => {
      const r = p.rho[i],
        u = p.u[i],
        T = p.T[i],
        P = (r * T) / 2 / u1 ** 2;
      return [
        r * u,
        r * u * u + P + p.sigma[i],
        r * u * (0.5 * u * u + (2.5 * T) / 2 / u1 ** 2) + p.sigma[i] * u + p.q[i],
      ];
    };
    const A = [0, 0, 0];
    for (let i = 4; i < n - 4; i++)
      F(i).forEach((q, k) => {
        A[k] += q / (n - 8);
      });
    const E = [1, 1 + 0.5 / u1 ** 2, 0.5 + 1.25 / u1 ** 2];
    for (let k = 0; k < 3; k++) expect(Math.abs(A[k] / E[k] - 1)).toBeLessThan(0.02);
    expect(p.rho[n - 6] / s.s.r2).toBeGreaterThan(0.95);
    expect(p.rho[n - 6] / s.s.r2).toBeLessThan(1.05);
  });
});

import { describe, expect, it } from 'vitest';
import { BoltzmannOperator } from '../src/physics/fsm';
import { IsotropicBoltzmann } from '../src/physics/isotropic';
import { solveCouette } from '../src/physics/dvm1d';
import { nsCouette, freeMolecularCouette } from '../src/physics/ns';

/** Exact relaxing solution of Bobylev, Krook and Wu for Maxwell molecules with one collision per unit time. */
const bkw = (t: number, r2: number) => {
  const K = 1 - Math.exp(-t / 6);
  return (
    (1 / (2 * (2 * Math.PI * K) ** 1.5)) * Math.exp(-r2 / (2 * K)) * ((5 * K - 3) / K + ((1 - K) / (K * K)) * r2)
  );
};
const fill = (Q: BoltzmannOperator, N: number, fn: (x: number, y: number, z: number) => number) => {
  const f = new Float64Array(N ** 3);
  for (let a = 0, k = 0; a < N; a++)
    for (let b = 0; b < N; b++) for (let c = 0; c < N; c++, k++) f[k] = fn(Q.v[a], Q.v[b], Q.v[c]);
  return f;
};

describe('the full collision operator, fast spectral method', () => {
  const N = 32,
    Q = new BoltzmannOperator({ N, L: 8, K: 1, p: 0, R: 8, nr: 16, sphere: 38 }),
    t = 6.5,
    f = fill(Q, N, (x, y, z) => bkw(t, x * x + y * y + z * z)),
    q = new Float64Array(N ** 3);
  it('agrees with the exact solution of Bobylev, Krook and Wu', () => {
    Q.apply(f, q, false);
    let e = 0,
      s = 0;
    const h = 1e-4,
      ex = fill(Q, N, (x, y, z) => {
        const r = x * x + y * y + z * z;
        return (bkw(t + h, r) - bkw(t - h, r)) / (2 * h);
      });
    for (let k = 0; k < q.length; k++) {
      e += (q[k] - ex[k]) ** 2;
      s += ex[k] ** 2;
    }
    expect(Math.sqrt(e / s)).toBeLessThan(3e-4);
  });
  it('conserves mass, momentum and energy', () => {
    const w = Q.dv ** 3,
      shifted = fill(
        Q,
        N,
        (x, y, z) =>
          0.6 * Math.exp(-((x - 1.1) ** 2 + y * y + z * z) / 1.2) +
          0.4 * Math.exp(-((x + 1.4) ** 2 + (y - 0.4) ** 2 + z * z) / 0.9),
      );
    Q.apply(shifted, q, true);
    const m = [0, 0, 0, 0, 0];
    let gain = 0;
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          const x = Q.v[a],
            y = Q.v[b],
            z = Q.v[c],
            g = q[k] * w;
          m[0] += g;
          m[1] += g * x;
          m[2] += g * y;
          m[3] += g * z;
          m[4] += g * (x * x + y * y + z * z);
          gain += Math.abs(g);
        }
    for (const x of m) expect(Math.abs(x) / gain).toBeLessThan(1e-12);
  });
  it('vanishes for a Maxwellian', () => {
    const M = fill(Q, N, (x, y, z) => Math.exp(-((x - 0.3) ** 2 + y * y + z * z) / 2) / (2 * Math.PI) ** 1.5);
    Q.apply(M, q, false);
    let e = 0;
    for (let k = 0; k < q.length; k++) e = Math.max(e, Math.abs(q[k]));
    expect(e / Math.max(...M)).toBeLessThan(2e-4);
  });
});

describe('the isotropic Boltzmann equation for hard spheres', () => {
  it('conserves density and energy, and H never rises', () => {
    const b = new IsotropicBoltzmann({ N: 72, eMax: 12, d: 1 });
    b.setMono(Math.sqrt(3), 1);
    let H = b.H();
    for (let k = 0; k < 240; k++) {
      b.step(0.006);
      const h = b.H();
      expect(h).toBeLessThanOrEqual(H + 1e-10);
      H = h;
    }
    expect(b.density()).toBeCloseTo(1, 10);
    expect(b.energy()).toBeCloseTo(1.5, 10);
    expect(H).toBeCloseTo(-1.5 * Math.log(2 * Math.PI) - 1.5, 2);
  });
  it('has the collision rate of kinetic theory in equilibrium', () => {
    const b = new IsotropicBoltzmann({ N: 96, eMax: 16, d: 1 });
    b.setFrom((v) => Math.exp((-v * v) / 2) / (2 * Math.PI) ** 1.5, 1, 1.5);
    b.operator(b.f, new Float64Array(96));
    let nu = 0;
    for (let i = 0; i < 96; i++) nu += b.weight(i) * b.f[i] * b.loss[i];
    expect(Math.abs(nu / (Math.SQRT2 * Math.PI * Math.sqrt(8 / Math.PI)) - 1)).toBeLessThan(0.012);
  });
});

describe('the discrete velocity solver between two plates', () => {
  it('gives the published velocity slip and temperature jump coefficients of the BGK model', () => {
    const delta = 40,
      U = 0.01,
      j = 80,
      o = { delta, omega: 1, Pr: 1, ny: 161, nv: 48, tol: 1e-9 },
      r = solveCouette({ ...o, wall0: { T: 1, U: -U }, wall1: { T: 1, U } }),
      du = (r.u[j + 3] - r.u[j - 3]) / (r.y[j + 3] - r.y[j - 3]);
    expect(Math.abs((U / du - 0.5) * delta - 1.01619)).toBeLessThan(0.006);
    const D = 0.005,
      q = solveCouette({ ...o, wall0: { T: 1 - D, U: 0 }, wall1: { T: 1 + D, U: 0 } }),
      dT = (q.T[j + 3] - q.T[j - 3]) / (q.y[j + 3] - q.y[j - 3]);
    expect(Math.abs((D / dT - 0.5) * delta - 1.30272)).toBeLessThan(0.006);
  });
  it('keeps shear stress and energy flux constant across the gap', () => {
    const r = solveCouette({
      delta: 9,
      omega: 0.81,
      Pr: 2 / 3,
      wall0: { T: 1, U: -0.5 },
      wall1: { T: 1.3, U: 0.5 },
      ny: 81,
      nv: 32,
      tol: 1e-8,
    });
    const e = r.u.map((u, i) => r.qy[i] + r.pxy[i] * u);
    for (const a of [r.pxy, e])
      expect((Math.max(...a) - Math.min(...a)) / Math.max(...a.map(Math.abs))).toBeLessThan(0.004);
  });
  it('approaches free flight for large and Navier–Stokes for small Knudsen numbers', () => {
    const w0 = { T: 1, U: -0.05 },
      w1 = { T: 1, U: 0.05 },
      thin = solveCouette({ delta: 0.004, omega: 0.5, Pr: 2 / 3, wall0: w0, wall1: w1, ny: 81, nv: 32, tol: 1e-9 });
    expect(Math.abs(thin.pxy[40] / freeMolecularCouette(w0, w1).pxy - 1)).toBeLessThan(0.006);
    const thick = solveCouette({
      delta: 30,
      omega: 0.5,
      Pr: 2 / 3,
      wall0: w0,
      wall1: w1,
      ny: 121,
      nv: 32,
      tol: 1e-9,
    });
    expect(Math.abs(thick.pxy[60] / nsCouette(30, 0.5, w0, w1, 'kinetic', 61).pxy - 1)).toBeLessThan(0.01);
  });
});

import { describe, expect, it } from 'vitest';
import {
  chiPdf,
  collide,
  conservationErrors,
  deflection,
  impactFor,
  ljTrajectory,
  sampleCosChi,
  type Vec3,
} from '../src/physics/scattering';
import { GASES, dHS, dVHS, viscosity } from '../src/physics/gases';
import { gaussLegendre } from '../src/physics/special';
import { KB } from '../src/physics/constants';
import { gamma } from '../src/physics/special';
import { Rng } from '../src/physics/rng';
import { goodness } from './helpers';

const int = (f: (x: number) => number, a: number, b: number, n = 200) => {
  const q = gaussLegendre(n, a, b);
  let s = 0;
  for (let i = 0; i < n; i++) s += q.w[i] * f(q.x[i]);
  return s;
};
describe('binary collisions', () => {
  it('conserve momentum and energy for any masses and angles', () => {
    const r = new Rng(1);
    for (let k = 0; k < 3000; k++) {
      const v = (): Vec3 => [900 * r.normal(), 900 * r.normal(), 900 * r.normal()],
        a = v(),
        b = v(),
        m1 = r.range(1, 200) * 1e-27,
        m2 = r.range(1, 200) * 1e-27,
        c = collide(a, b, m1, m2, r.range(-1, 1), r.range(0, 6.283)),
        o = c as unknown as { v1: Vec3; v2: Vec3; a: Vec3; b: Vec3 },
        A = o.v1 ?? o.a,
        B = o.v2 ?? o.b,
        e = conservationErrors(a, b, A, B, m1, m2);
      for (const q of Object.values(e)) if (typeof q === 'number') expect(Math.abs(q)).toBeLessThan(1e-12);
    }
  });
  it('relate impact parameter and angle consistently', () => {
    for (const al of [1, 1.4, 1.66])
      for (const b of [0.05, 0.4, 0.93]) expect(impactFor(deflection(b, 1, al), 1, al)).toBeCloseTo(b, 12);
    expect(deflection(0, 1)).toBeCloseTo(Math.PI, 12);
    expect(deflection(1, 1)).toBeCloseTo(0, 12);
  });
  it('draw scattering angles from the law of the model', () => {
    const r = new Rng(3),
      n = 100000;
    for (const al of [1, 1.4]) {
      expect(int((x) => chiPdf(x, al), 0, Math.PI)).toBeCloseTo(1, 10);
      const x = Float64Array.from({ length: n }, () => Math.acos(sampleCosChi(r, al)));
      expect(goodness(x, (q) => 1 - Math.pow(Math.cos(q / 2), 2 * al), 50)).toBeGreaterThan(0.001);
    }
  });
  it('hard spheres and VHS spheres reproduce the reference viscosity', () => {
    const g = GASES.Ar,
      T = 273; // first Chapman-Enskog approximation, evaluated by quadrature over relative speed and angle
    const om = (s: (cr: number) => number) => {
        const mr = g.m / 2;
        return int(
          (x) => {
            const cr = Math.sqrt((2 * KB * T) / mr) * x;
            return Math.pow(x, 7) * Math.exp(-x * x) * s(cr);
          },
          0,
          8,
        );
      },
      mu = (sigma: (cr: number) => number) =>
        ((5 / 8) * Math.sqrt(Math.PI * g.m * KB * T)) / om((c) => (2 / 3) * sigma(c));
    expect(mu(() => Math.PI * dHS(g, T) ** 2) / viscosity(g, T)).toBeCloseTo(1, 3);
    const nu = g.omega - 0.5,
      d = dVHS(g),
      sig = (cr: number) =>
        (Math.PI * d * d * Math.pow((2 * KB * T) / ((g.m / 2) * cr * cr), nu)) / gamma(2.5 - g.omega);
    expect(mu(sig) / viscosity(g, T)).toBeCloseTo(1, 2);
  });
  it('follow a Lennard-Jones path without losing energy', () => {
    for (const [b, e] of [
      [0.2, 2],
      [1.1, 1.5],
      [2, 0.6],
    ]) {
      const t = ljTrajectory(b, e);
      expect(Math.abs(t.dE)).toBeLessThan(2e-4);
    }
  });
});

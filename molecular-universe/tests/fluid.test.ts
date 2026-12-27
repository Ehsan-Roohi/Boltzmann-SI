import { describe, expect, it } from 'vitest';
import { nsCouette } from '../src/physics/ns';
import { densityThickness, nsShock, rankineHugoniot } from '../src/physics/shock';

describe('Navier–Stokes', () => {
  it('Couette flow without slip becomes linear with friction mu U/L for slow walls', () => {
    const d = 12,
      U = 0.002,
      r = nsCouette(d, 0.5, { T: 1, U: -U }, { T: 1, U }, 'none', 41);
    r.y.forEach((y, i) => expect(r.u[i]).toBeCloseTo((2 * y - 1) * U, 7));
    expect(Math.abs(r.pxy) / (U / d)).toBeCloseTo(1, 4);
  });
  it('viscous heating gives the parabola of the exact solution for constant viscosity', () => {
    const U = 0.3,
      r = nsCouette(10, 0, { T: 1, U: -U }, { T: 1, U }, 'none', 81),
      m = r.T[40] - 1;
    for (const k of [10, 25, 60]) expect((r.T[k] - 1) / m).toBeCloseTo(4 * r.y[k] * (1 - r.y[k]), 2);
    expect(m).toBeGreaterThan(0);
  });
  it('slip lowers the friction', () => {
    const a = (s: 'none' | 'maxwell' | 'kinetic') =>
      Math.abs(nsCouette(5, 0.5, { T: 1, U: -0.1 }, { T: 1, U: 0.1 }, s, 41).pxy);
    expect(a('maxwell')).toBeLessThan(a('none'));
    expect(a('kinetic')).toBeLessThan(a('none'));
  });
});

describe('shock waves', () => {
  it.each([1.5, 2, 5, 10])('Mach %d: the jump conserves mass, momentum and energy', (M) => {
    const s = rankineHugoniot(M),
      c = 5 / 3,
      F = (r: number, u: number, T: number) => [
        r * u,
        r * u * u + (r * T) / 2,
        r * u * (0.5 * u * u + (2.5 * T) / 2),
      ],
      a = F(1, s.u1, 1),
      b = F(s.r2, s.u2, s.T2);
    a.forEach((q, k) => expect(b[k] / q).toBeCloseTo(1, 12));
    expect(s.r2).toBeCloseTo(((c + 1) * M * M) / ((c - 1) * M * M + 2), 12);
    expect(s.M2).toBeLessThan(1);
  });
  it('the Navier–Stokes profile connects the two states and is monotonic', () => {
    const p = nsShock(2),
      s = rankineHugoniot(2),
      n = p.rho.length;
    expect(p.rho[0]).toBeCloseTo(1, 2);
    expect(p.rho[n - 1] / s.r2).toBeCloseTo(1, 2);
    for (let i = 1; i < n; i++) expect(p.rho[i]).toBeGreaterThanOrEqual(p.rho[i - 1] - 1e-9);
    for (let i = 0; i < n; i += 50) expect(p.rho[i] * p.u[i]).toBeCloseTo(s.u1, 6);
  });
  it('the shock gets thinner from Mach 1.5 to Mach 3', () => {
    const t = (M: number) => {
      const p = nsShock(M);
      return densityThickness(p.x, p.rho);
    };
    expect(t(3)).toBeLessThan(t(2));
    expect(t(2)).toBeLessThan(t(1.5));
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { Edmd } from '../src/physics/edmd';
import { AIR, GASES, cMean, dHS, mixtureCollisionRate } from '../src/physics/gases';
import { ATM, KB } from '../src/physics/constants';
import { speedCdf } from '../src/physics/maxwell';
import { airBox, goodness } from './helpers';

describe('molecular dynamics of air, 6,500 molecules', () => {
  const N = 6500;
  let b: ReturnType<typeof airBox>,
    E0 = 0,
    p0: number[] = [],
    P0 = 0;
  beforeAll(() => {
    b = airBox(N);
    const { md } = b;
    E0 = md.kineticEnergy();
    p0 = md.momentum();
    P0 = Math.sqrt(2 * E0 * N * 48);
    md.advance(300);
    md.resetCounters();
    md.advance(1800);
  });
  it('conserves mass: every molecule stays in the box and none overlap', () => {
    const { md } = b;
    md.sync();
    expect(md.n).toBe(N);
    for (let i = 0; i < N; i++)
      for (const [q, L] of [
        [md.x[i], md.L[0]],
        [md.y[i], md.L[1]],
        [md.z[i], md.L[2]],
      ]) {
        expect(q).toBeGreaterThanOrEqual(-1e-9);
        expect(q).toBeLessThanOrEqual(L + 1e-9);
      }
    expect(md.minGap()).toBeGreaterThan(-1e-9);
  });
  it('conserves momentum to round-off', () => {
    const p = b.md.momentum();
    for (let k = 0; k < 3; k++) expect(Math.abs(p[k] - p0[k]) / P0).toBeLessThan(1e-12);
  });
  it('conserves energy to round-off', () => expect(Math.abs(b.md.kineticEnergy() / E0 - 1)).toBeLessThan(1e-12));
  it('has the collision frequency of kinetic theory', () => {
    const { md, n, T } = b,
      names = ['N2', 'O2', 'Ar'] as const,
      comps = names.map((k) => ({ m: GASES[k].m, d: dHS(GASES[k], T), n: n * AIR[k] })),
      nu = names.reduce((s, k, p) => s + AIR[k] * mixtureCollisionRate(p, comps, T), 0) * 1e-12,
      got = (2 * md.collisions) / N / 1500;
    expect(md.collisions).toBeGreaterThan(25000);
    expect(Math.abs(got / nu - 1)).toBeLessThan(0.015);
  });
  it('has the mean free path of kinetic theory', () => {
    const { md, n, T } = b,
      names = ['N2', 'O2', 'Ar'] as const,
      comps = names.map((k) => ({ m: GASES[k].m, d: dHS(GASES[k], T), n: n * AIR[k] }));
    let th = 0,
      w = 0;
    names.forEach((k, p) => {
      const r = mixtureCollisionRate(p, comps, T);
      th += AIR[k] * cMean(GASES[k].m, T);
      w += AIR[k] * r;
    });
    const lam = (th / w) * 1e9,
      got = md.pathSum / (2 * md.collisions);
    expect(Math.abs(got / lam - 1)).toBeLessThan(0.02);
  });
  it('keeps the Maxwell speed distribution for each species', () => {
    const { md, T } = b;
    for (const s of [0, 1]) {
      const v: number[] = [];
      for (let i = 0; i < N; i++) if (md.sp[i] === s) v.push(Math.hypot(md.vx[i], md.vy[i], md.vz[i]));
      const s2 = (KB * T * 1e21) / md.m[md.sp.indexOf(s)];
      expect(goodness(v, (c) => speedCdf(c, s2), 20)).toBeGreaterThan(0.001);
    }
  });
});

describe('approach to equilibrium', () => {
  it('turns one speed for all molecules into Maxwell’s distribution', () => {
    const N = 4000,
      T = 293.15,
      n = (20 * ATM) / (KB * T),
      L = Math.cbrt(N / n) * 1e9,
      g = GASES.N2,
      md = new Edmd({ n: N, L: [L, L, L], seed: 9 });
    for (let i = 0; i < N; i++) {
      md.m[i] = g.m * 1e27;
      md.r[i] = dHS(g, T) * 0.5e9;
    }
    md.placeRandom();
    const kT = KB * T * 1e21,
      c = Math.sqrt((3 * kT) / md.m[0]),
      v = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      md.rng.direction(v);
      md.vx[i] = c * v[0];
      md.vy[i] = c * v[1];
      md.vz[i] = c * v[2];
    }
    md.removeDrift();
    md.rescaleTo(kT);
    md.start();
    const sp = () => Array.from({ length: N }, (_, i) => Math.hypot(md.vx[i], md.vy[i], md.vz[i])),
      cdf = (q: number) => speedCdf(q, kT / md.m[0]);
    expect(goodness(sp(), cdf)).toBeLessThan(1e-9);
    while ((2 * md.collisions) / N < 12) md.advance(md.time + 5);
    expect(goodness(sp(), cdf)).toBeGreaterThan(0.001);
  });
  it('returns to its starting half when every velocity is reversed', () => {
    const N = 900,
      T = 293.15,
      n = (3 * ATM) / (KB * T),
      a = Math.cbrt(N / (n * 1e-27) / 2),
      W = { kind: 'specular' as const },
      md = new Edmd({
        n: N,
        L: [2 * a, a, a],
        walls: [
          [W, W],
          [W, W],
          [W, W],
        ],
        seed: 5,
      }),
      g = GASES.N2;
    for (let i = 0; i < N; i++) {
      md.m[i] = g.m * 1e27;
      md.r[i] = dHS(g, T) * 0.5e9;
    }
    md.placeRandom([0, 0, 0], [a, a, a]);
    md.thermalise(KB * T * 1e21, false);
    md.start();
    const left = () => {
      let k = 0;
      for (let i = 0; i < N; i++) if (md.x[i] + md.vx[i] * (md.time - md.tl[i]) < a) k++;
      return k;
    };
    expect(left()).toBe(N);
    md.advance(90);
    expect(left()).toBeLessThan(0.65 * N);
    md.reverse();
    md.advance(180);
    expect(left()).toBe(N);
  });
});

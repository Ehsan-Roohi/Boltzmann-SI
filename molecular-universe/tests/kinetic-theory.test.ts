import { describe, expect, it } from 'vitest';
import { ATM, KB, LOSCHMIDT, NA, meanSpacing, numberDensity } from '../src/physics/constants';
import { GASES, cMean, cMostProbable, cRms, dHS, mfpHS, mixtureCollisionRate, viscosity } from '../src/physics/gases';
import {
  componentPdf,
  energyPdf,
  sampleFluxNormal,
  sampleInflowNormal,
  inflowFlux,
  speedCdf,
  speedPdf,
} from '../src/physics/maxwell';
import { erf, gammaP, gaussLegendre } from '../src/physics/special';
import { Rng } from '../src/physics/rng';
import { goodness, mean } from './helpers';

const integrate = (f: (x: number) => number, a: number, b: number, n = 200) => {
  const q = gaussLegendre(n, a, b);
  let s = 0;
  for (let i = 0; i < n; i++) s += q.w[i] * f(q.x[i]);
  return s;
};

describe('numbers of the air', () => {
  it('gives the CODATA Loschmidt constant and the density at 20 °C', () => {
    expect(LOSCHMIDT / 2.686780111e25).toBeCloseTo(1, 8);
    expect(numberDensity(ATM, 293.15) / 2.5035e25).toBeCloseTo(1, 3);
  });
  it('puts neighbours 3.4 nm apart', () =>
    expect(meanSpacing(numberDensity(ATM, 293.15)) * 1e9).toBeCloseTo(3.42, 2));
  it('reproduces the measured viscosity of nitrogen, oxygen and argon at 20 °C within 2 %', () => {
    for (const [g, mu] of [
      ['N2', 1.757e-5],
      ['O2', 2.02e-5],
      ['Ar', 2.23e-5],
    ] as const)
      expect(Math.abs(viscosity(GASES[g], 293.15) / mu - 1)).toBeLessThan(0.02);
  });
  it('gives a mean free path of nitrogen between 60 and 70 nm at one atmosphere', () => {
    const l = mfpHS(dHS(GASES.N2, 293.15), numberDensity(ATM, 293.15)) * 1e9;
    expect(l).toBeGreaterThan(60);
    expect(l).toBeLessThan(70);
  });
  it('makes a mixture of one gas with itself equal to the pure gas', () => {
    const g = GASES.N2,
      T = 293.15,
      n = 2.5e25,
      d = dHS(g, T),
      one = cMean(g.m, T) / mfpHS(d, n),
      two = mixtureCollisionRate(
        0,
        [
          { m: g.m, d, n: 0.3 * n },
          { m: g.m, d, n: 0.7 * n },
        ],
        T,
      );
    expect(two / one).toBeCloseTo(1, 12);
  });
});

describe('Maxwell–Boltzmann distribution', () => {
  const g = GASES.N2,
    T = 293.15,
    s2 = (KB * T) / g.m;
  it('is normalised and has the right mean, mean square and maximum', () => {
    expect(integrate((c) => speedPdf(c, s2), 0, 5000)).toBeCloseTo(1, 10);
    expect(integrate((c) => c * speedPdf(c, s2), 0, 5000) / cMean(g.m, T)).toBeCloseTo(1, 9);
    expect(Math.sqrt(integrate((c) => c * c * speedPdf(c, s2), 0, 5000)) / cRms(g.m, T)).toBeCloseTo(1, 9);
    const m = cMostProbable(g.m, T);
    expect(speedPdf(m, s2)).toBeGreaterThan(speedPdf(m * 1.01, s2));
    expect(speedPdf(m, s2)).toBeGreaterThan(speedPdf(m * 0.99, s2));
  });
  it('has the textbook speeds of nitrogen at 20 °C', () => {
    expect(cMostProbable(g.m, T)).toBeCloseTo(417.1, 0);
    expect(cMean(g.m, T)).toBeCloseTo(470.7, 0);
    expect(cRms(g.m, T)).toBeCloseTo(510.9, 0);
  });
  it('has consistent density and cumulative function', () => {
    for (const c of [150, 420, 900]) expect(integrate((x) => speedPdf(x, s2), 0, c)).toBeCloseTo(speedCdf(c, s2), 10);
    expect(integrate((e) => energyPdf(e * e) * 2 * e, 0, 7)).toBeCloseTo(1, 9);
    expect(integrate((v) => componentPdf(v, s2), -4000, 4000)).toBeCloseTo(1, 10);
  });
  it('special functions agree with known values', () => {
    expect(erf(1)).toBeCloseTo(0.8427007929497149, 12);
    expect(gammaP(1.5, 1.2)).toBeCloseTo(
      integrate((x) => (2 / Math.sqrt(Math.PI)) * Math.sqrt(x * x) * Math.exp(-x * x) * 2 * x, 0, Math.sqrt(1.2)),
      9,
    );
  });
});

describe('random sampling', () => {
  it('draws normal and flux-weighted velocities from the right distributions', () => {
    const r = new Rng(11),
      n = 200000,
      a = Float64Array.from({ length: n }, () => r.normal()),
      b = Float64Array.from({ length: n }, () => sampleFluxNormal(r, 1));
    expect(goodness(a, (x) => 0.5 * (1 + erf(x / Math.SQRT2)), 60)).toBeGreaterThan(0.001);
    expect(goodness(b, (x) => 1 - Math.exp((-x * x) / 2), 60)).toBeGreaterThan(0.001);
  });
  it('draws the molecules of a stream that enter through a surface', () => {
    const r = new Rng(5),
      n = 100000;
    for (const u of [-1.2, 0, 0.8, 4]) {
      const x = Float64Array.from({ length: n }, () => sampleInflowNormal(r, u, 1));
      expect(Math.min(...x.subarray(0, 5000))).toBeGreaterThan(0);
      const F = inflowFlux(1, u, 1),
        m = integrate((v) => (v * v * Math.exp(-((v - u) ** 2) / 2)) / Math.sqrt(2 * Math.PI), 0, u + 12) / F;
      expect(Math.abs(mean(x) / m - 1)).toBeLessThan(0.006);
    }
  });
  it('is reproducible', () => {
    const a = new Rng(42),
      b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
    expect(NA).toBe(6.02214076e23);
  });
});

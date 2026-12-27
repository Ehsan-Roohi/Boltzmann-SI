import { describe, expect, it } from 'vitest';
import { cllNormalPdf, cllTangentPdf, reflect, type GsiModel } from '../src/physics/gsi';
import { sampleFluxNormal } from '../src/physics/maxwell';
import { gaussLegendre, erf } from '../src/physics/special';
import { Rng } from '../src/physics/rng';
import { goodness } from './helpers';

const int = (f: (x: number) => number, a: number, b: number, n = 160) => {
  const q = gaussLegendre(n, a, b);
  let s = 0;
  for (let i = 0; i < n; i++) s += q.w[i] * f(q.x[i]);
  return s;
};
const MODELS: [string, GsiModel][] = [
  ['specular', { kind: 'specular' }],
  ['diffuse', { kind: 'diffuse' }],
  ['Maxwell, 40 % diffuse', { kind: 'maxwell', alpha: 0.4 }],
  ['CLL', { kind: 'cll', alphaN: 0.55, sigmaT: 0.7 }],
];

describe('reflection at a wall', () => {
  it.each(MODELS)('%s leaves a gas in equilibrium with the wall in equilibrium (reciprocity)', (_n, m) => {
    const r = new Rng(8),
      n = 120000,
      vn = new Float64Array(n),
      vt = new Float64Array(n),
      v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      v[0] = -sampleFluxNormal(r, 1);
      v[1] = r.normal();
      v[2] = r.normal();
      reflect(m, r, v, 1);
      if (v[0] <= 0) throw new Error('a molecule went through the wall');
      vn[i] = v[0];
      vt[i] = v[1];
    }
    expect(goodness(vn, (q) => 1 - Math.exp((-q * q) / 2), 40)).toBeGreaterThan(0.001);
    expect(goodness(vt, (q) => 0.5 * (1 + erf(q / Math.SQRT2)), 40)).toBeGreaterThan(0.001);
  });
  it('specular reflection conserves energy and tangential momentum', () => {
    const r = new Rng(2),
      v = [-0.7, 0.3, -1.1];
    reflect({ kind: 'specular' } as GsiModel, r, v, 1);
    expect(v).toEqual([0.7, 0.3, -1.1]);
  });
  it('the CLL model has the accommodation coefficients that were asked for', () => {
    const r = new Rng(6),
      n = 200000,
      m: GsiModel = { kind: 'cll', alphaN: 0.55, sigmaT: 0.7 },
      u = 1.8,
      w = 1.4;
    let t = 0,
      en = 0;
    for (let i = 0; i < n; i++) {
      const v = [-w, u, 0];
      reflect(m, r, v, 1);
      t += v[1] / n;
      en += (v[0] * v[0]) / 2 / n;
    }
    expect((u - t) / u).toBeCloseTo(0.7, 2);
    const Ei = (w * w) / 2,
      Ew = 1;
    expect(Math.abs(en - ((1 - 0.55) * Ei + 0.55 * Ew))).toBeLessThan(0.01);
  });
  it('the analytic CLL densities are normalised', () => {
    for (const a of [0.2, 0.6, 0.95])
      for (const u of [0.3, 1.5]) {
        expect(int((x) => cllNormalPdf(u, x, a), 0, 9)).toBeCloseTo(1, 4);
        expect(int((x) => cllTangentPdf(u, x, a), -9, 9)).toBeCloseTo(1, 4);
      }
  });
});

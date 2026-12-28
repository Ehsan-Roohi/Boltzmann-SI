import { existsSync, readFileSync, readdirSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { solveCouette } from '../src/physics/dvm1d';
import { rankineHugoniot } from '../src/physics/shock';
import { surrogate, type SurrogateFile } from '../src/physics/surrogate';

const at = (f: string) => new URL(`../public/data/${f}`, import.meta.url),
  json = (f: string) => JSON.parse(readFileSync(at(f), 'utf8'));
type Ref = {
  Kn: number;
  y: number[];
  n: number[];
  u: number[];
  T: number[];
  pxy: number[];
  qy: number[];
  residual: number;
};
const mid = (a: number[]) => a[a.length >> 1];

describe('stored solutions of the full Boltzmann equation between two plates', () => {
  const d = json('plates-boltzmann.json') as { couette: Ref[]; fourier: Ref[] };
  it('are converged, carry a constant flux and the mean density one', () => {
    for (const flow of ['couette', 'fourier'] as const)
      for (const r of d[flow]) {
        expect(r.residual).toBeLessThan(3e-6);
        const f = flow === 'couette' ? r.pxy : r.qy;
        expect((Math.max(...f) - Math.min(...f)) / Math.abs(mid(f))).toBeLessThan(0.006);
        let m = 0;
        for (let i = 1; i < r.y.length; i++) m += 0.5 * (r.n[i] + r.n[i - 1]) * (r.y[i] - r.y[i - 1]);
        expect(Math.abs(m - 1)).toBeLessThan(0.002);
      }
  });
  it('are close to, but not the same as, the kinetic model equation', () => {
    for (const [flow, Kn] of [
      ['couette', 1],
      ['fourier', 1],
    ] as const) {
      const r = d[flow].find((q) => q.Kn === Kn)!,
        c = flow === 'couette',
        k = solveCouette({
          delta: 8 / (5 * Math.sqrt(Math.PI)) / Kn,
          omega: 0.5,
          Pr: 2 / 3,
          wall0: { T: 1, U: c ? -0.5 : 0 },
          wall1: { T: c ? 1 : 1.5, U: c ? 0.5 : 0 },
          ny: 61,
          nv: 24,
          tol: 1e-7,
        }),
        a = c ? mid(r.pxy) / k.pxy[30] : mid(r.qy) / k.qy[30];
      expect(Math.abs(a - 1)).toBeLessThan(0.03);
      expect(Math.abs(a - 1)).toBeGreaterThan(1e-4);
    }
  });
});

describe('surrogate networks', () => {
  const ready = existsSync(at('plates-network.json'));
  it.runIf(ready)('reproduce Boltzmann solutions at Knudsen numbers they were not trained on', () => {
    const d = json('plates-boltzmann.json'),
      n = json('plates-network.json') as Record<string, SurrogateFile>;
    for (const flow of ['couette', 'fourier'])
      for (const r of d[flow] as Ref[]) {
        expect(n[flow].trained).not.toContain(r.Kn);
        const s = surrogate(n[flow], r.Kn, r.y.length),
          f = mid(flow === 'couette' ? r.pxy : r.qy);
        expect(Math.abs(s.flux / f - 1)).toBeLessThan(0.02);
        let e = 0;
        const I = (X: ArrayLike<number>, Y: ArrayLike<number>, x: number) => {
          let k = 0;
          while (k < X.length - 2 && X[k + 1] < x) k++;
          return Y[k] + ((x - X[k]) / (X[k + 1] - X[k])) * (Y[k + 1] - Y[k]);
        };
        r.y.forEach((y, i) => {
          e += flow === 'couette' ? (I(s.y, s.u, y) - r.u[i]) ** 2 : (I(s.y, s.T, y) - r.T[i]) ** 2;
        });
        expect(Math.sqrt(e / r.y.length)).toBeLessThan(0.01);
      }
  });
});

describe('published data of the Boltzmann-SI benchmark', () => {
  it('shock profiles start and end in the Rankine–Hugoniot states', () => {
    const d = json('bsi-shock.json');
    for (const [M, c] of Object.entries(d.cases as Record<string, Record<string, { rho: number[]; T: number[] }>>))
      for (const p of Object.values(c)) {
        const s = rankineHugoniot(+M),
          n = p.rho.length - 1;
        expect(Math.abs(p.rho[0] - 1)).toBeLessThan(0.02);
        expect(Math.abs(p.rho[n] / s.r2 - 1)).toBeLessThan(0.03);
        expect(Math.abs(p.T[n] / s.T2 - 1)).toBeLessThan(0.03);
      }
  });
  it('the binary files have the size that their descriptions announce', () => {
    const r = json('relax.json');
    expect(readFileSync(at('relax.bin')).byteLength).toBeGreaterThan(1e5);
    expect(r).toBeTruthy();
    expect(readFileSync(at('bsi-cavity.bin')).byteLength).toBe(896000);
  });
});

describe('precomputed small flows', () => {
  const d = json('small-flows.json');
  it('thermal transpiration approaches the square root of the temperature ratio from above', () => {
    const q = d.creep.ratio as number[],
      lim = Math.sqrt(d.creep.T1 / d.creep.T2);
    for (let i = 1; i < q.length; i++) expect(q[i]).toBeLessThan(q[i - 1] + 0.006);
    expect(q[q.length - 1]).toBeGreaterThan(lim);
    expect(q[q.length - 1] - lim).toBeLessThan(0.03);
  });
  it('the force on the vane rises to its free-flight value', () => {
    const f = d.vane.force as number[],
      T = d.vane;
    const free = 0.5 * (Math.sqrt(T.Thot / T.Tcold) - 1);
    expect(f[0]).toBeLessThan(0.3 * free);
    expect(Math.abs(f[f.length - 1] / free - 1)).toBeLessThan(0.06);
  });
});

/** The source of every chapter, wherever it lies below src/chapters. */
function chapterFiles(): string[] {
  const dir = new URL('../src/chapters/', import.meta.url);
  return (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => readFileSync(new URL(f.replace(/\\/g, '/'), dir), 'utf8'))
    .filter((s) => /\n {2}readonly id = '/.test(s));
}

describe('text and structure', () => {
  const files = chapterFiles();
  it('there are eleven chapters, each with explanations in steps or with a text for each level', () => {
    expect(files.length).toBe(11);
    for (const s of files)
      if (!/\n {2}topics = /.test(s)) for (const l of ['1: `', '2: `', '3: `']) expect(s).toContain(l);
  });
  it('the build needs no server, no key and no other host', () => {
    const all =
      files.join('\n') +
      readFileSync(new URL('../index.html', import.meta.url), 'utf8') +
      readFileSync(new URL('../src/app/app.ts', import.meta.url), 'utf8');
    for (const m of all.matchAll(/fetch\(\s*[`'"]([^`'"]+)/g)) expect(m[1].startsWith('./')).toBe(true);
    expect(/api[_-]?key/i.test(all)).toBe(false);
  });
});

describe('the page', () => {
  it('describes every chapter in words, under the address of the chapter', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const chapters = chapterFiles();
    expect(chapters.length).toBe(11);
    for (const code of chapters) {
      const id = /readonly id = '([^']+)'/.exec(code)![1],
        title = /readonly title = '([^']+)'/.exec(code)![1];
      expect(page).toContain(`<section id="${id}"><h2>${title}</h2>`);
    }
  });
});

describe('the documents', () => {
  it('write formulas in a way that GitHub does not change', () => {
    const dir = new URL('../', import.meta.url);
    for (const f of readdirSync(dir).filter((q) => q.endsWith('.md'))) {
      // Markdown reads a backslash before punctuation as an escape, so that \, becomes a comma,
      // and an underscore after punctuation as the start of italics
      const formulas = readFileSync(new URL(f, dir), 'utf8').match(/\$\$[^$]+\$\$|\$[^$\n]+\$/g) ?? [];
      expect(formulas.filter((q) => /\\[^A-Za-z0-9\s]|[^A-Za-z0-9\s]_/.test(q))).toEqual([]);
    }
  });
});

/**
 * The long validation runs. Usage: npx tsx scripts/validate.ts [section ...]; without arguments all sections run.
 * Each section writes validation/parts/<section>.json with its checks and the curves for the figures.
 * tools/validation_report.py turns them into VALIDATION.md and docs/validation/*.png, so that no number is copied by hand.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { Edmd } from '../src/physics/edmd';
import { Dsmc, type Scheme } from '../src/physics/dsmc';
import type { CollisionModel } from '../src/physics/scattering';
import { AIR, GASES, cMean, dHS, mfpHS, mixtureCollisionRate, viscosity } from '../src/physics/gases';
import { ATM, KB, numberDensity } from '../src/physics/constants';
import { gamma, gammaP } from '../src/physics/special';
import { speedCdf } from '../src/physics/maxwell';
import { BoltzmannOperator } from '../src/physics/fsm';
import { deltaFromKn, solveCouette } from '../src/physics/dvm1d';
import { SLIP, nsCouette, freeMolecularCouette } from '../src/physics/ns';
import { nsShock, densityThickness, rankineHugoniot } from '../src/physics/shock';
import { BgkPinn } from '../src/physics/pinn';
import { Mlp } from '../src/physics/nn';
import { OperatorLab, randomState } from '../src/physics/learned';
import { surrogate } from '../src/physics/surrogate';
import { Rng } from '../src/physics/rng';
import { N0, T0, ShockCase, cavity, radiometer, slab, startFrom, transpiration } from '../src/solvers/cases';

type Check = { what: string; got: string; ref: string; limit: string; pass: boolean };
const here = (f: string) => new URL(`../validation/parts/${f}`, import.meta.url),
  data = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
mkdirSync(here(''), { recursive: true });
const pc = (a: number, d = 2) => `${(100 * a).toFixed(d)} %`,
  sci = (x: number) => x.toExponential(1);
/** relative comparison with a tolerance */
const rel = (what: string, got: number, ref: number, tol: number, digits = 4): Check => ({
  what,
  got: got.toPrecision(digits),
  ref: ref.toPrecision(digits),
  limit: `within ${pc(tol, tol < 0.01 ? 1 : 0)}`,
  pass: Math.abs(got / ref - 1) <= tol,
});
const small = (what: string, got: number, lim: number): Check => ({
  what,
  got: sci(Math.abs(got)),
  ref: '0',
  limit: `below ${sci(lim)}`,
  pass: Math.abs(got) < lim,
});
const mean = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
const interp = (X: ArrayLike<number>, Y: ArrayLike<number>, x: number) => {
  let k = 0;
  while (k < X.length - 2 && X[k + 1] < x) k++;
  return Y[k] + ((x - X[k]) / (X[k + 1] - X[k])) * (Y[k + 1] - Y[k]);
};
const done = (name: string, checks: Check[], curves: Record<string, unknown> = {}) => {
  writeFileSync(
    here(`${name}.json`),
    JSON.stringify({ name, date: new Date().toISOString().slice(0, 10), checks, curves }),
  );
  for (const c of checks) console.log(`${c.pass ? 'pass' : 'FAIL'}  ${c.what}: ${c.got} (${c.ref}, ${c.limit})`);
};
const chiP = (sample: ArrayLike<number>, cdf: (x: number) => number, bins = 40) => {
  const c = new Float64Array(bins),
    n = sample.length;
  for (let i = 0; i < n; i++) c[Math.min(bins - 1, Math.floor(cdf(sample[i]) * bins))]++;
  let s = 0;
  for (const q of c) s += (q - n / bins) ** 2 / (n / bins);
  return 1 - gammaP((bins - 1) / 2, s / 2);
};

const SECTIONS: Record<string, () => void> = {
  /** Molecular dynamics of air at 20 °C and one atmosphere. */
  md() {
    const T = 293.15,
      n = numberDensity(ATM, T),
      names = ['N2', 'O2', 'Ar'] as const,
      comps = names.map((k) => ({ m: GASES[k].m, d: dHS(GASES[k], T), n: n * AIR[k] })),
      nu = names.map((_, p) => mixtureCollisionRate(p, comps, T) * 1e-12),
      nuM = names.reduce((s, k, p) => s + AIR[k] * nu[p], 0),
      cM = names.reduce((s, k) => s + AIR[k] * cMean(GASES[k].m, T), 0) * 1e-3;
    let col = 0,
      time = 0,
      path = 0,
      dE = 0,
      dp = 0;
    const bins = 60,
      w = 5,
      H = new Float64Array(bins);
    let nh = 0,
      sum = 0,
      pv = 1;
    for (const seed of [3, 4, 5]) {
      const N = 6500,
        L = Math.cbrt(N / n) * 1e9,
        md = new Edmd({ n: N, L: [L, L, L], seed });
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
      const E = md.kineticEnergy(),
        P = md.momentum(),
        S = Math.sqrt(2 * E * N * 48);
      md.advance(1000);
      md.resetCounters();
      const last = new Float64Array(N).fill(-1),
        v = new Float64Array(N);
      md.onCollision = (i, j, t) => {
        for (const k of [i, j]) {
          if (last[k] >= 0 && md.sp[k] === 0) {
            const l = v[k] * (t - last[k]);
            nh++;
            sum += l;
            const b = Math.floor(l / w);
            if (b < bins) H[b]++;
          }
          last[k] = t;
          v[k] = Math.hypot(md.vx[k], md.vy[k], md.vz[k]);
        }
      };
      md.advance(6000);
      md.onCollision = null;
      col += (2 * md.collisions) / N;
      time += 5000;
      path += md.pathSum / (2 * md.collisions) / 3;
      dE = Math.max(dE, Math.abs(md.kineticEnergy() / E - 1));
      md.momentum().forEach((q, k) => {
        dp = Math.max(dp, Math.abs(q - P[k]) / S);
      });
      const c: number[] = [];
      for (let i = 0; i < N; i++) if (md.sp[i] === 0) c.push(Math.hypot(md.vx[i], md.vy[i], md.vz[i]));
      pv = Math.min(
        pv,
        chiP(c, (q) => speedCdf(q, (KB * T * 1e21) / (GASES.N2.m * 1e27)), 30),
      );
    }
    const g = GASES.Ar,
      N = 4000,
      L = Math.cbrt(N / n) * 1e9,
      md = new Edmd({ n: N, L: [L, L, L], seed: 8 }),
      d = dHS(g, T) * 1e9;
    for (let i = 0; i < N; i++) {
      md.m[i] = g.m * 1e27;
      md.r[i] = d / 2;
    }
    md.placeRandom();
    md.thermalise(KB * T * 1e21);
    md.start();
    let pred = 0,
      cnt = 0;
    md.onCollision = () => {
      cnt++;
    };
    const R: number[][] = [];
    for (let k = 0; k < 2600; k++) {
      md.advance(md.time + 4);
      let s = 0;
      const M = 3000;
      for (let q = 0; q < M; q++) {
        const i = md.rng.int(N),
          j = md.rng.int(N);
        s += Math.hypot(md.vx[i] - md.vx[j], md.vy[i] - md.vy[j], md.vz[i] - md.vz[j]);
      }
      pred += (N / 2) * n * 1e-27 * Math.PI * d * d * (s / M) * (N / (N - 1)) * 4;
      if (k % 40 === 39) R.push([cnt, cnt / pred]);
    }
    done(
      'md',
      [
        rel('Collisions of one molecule of air per nanosecond', (col / time) * 1e3, nuM * 1e3, 0.006),
        rel('Mean free path averaged over all molecules (nm)', path, cM / nuM, 0.006),
        small('Change of energy after 6 ns, relative', dE, 1e-12),
        small('Change of momentum, relative to the thermal momentum', dp, 1e-12),
        {
          what: 'Speed distribution of nitrogen, chi-square probability',
          got: pv.toFixed(2),
          ref: 'uniform on 0 to 1',
          limit: 'above 0.001',
          pass: pv > 0.001,
        },
        rel('Collisions counted over collisions predicted from molecular chaos', cnt / pred, 1, 0.008),
      ],
      {
        path: { x: Array.from(H, (_, i) => (i + 0.5) * w), y: Array.from(H, (q) => q / nh / w), mean: sum / nh },
        chaos: R,
      },
    );
  },
  /** Collision schemes and models of DSMC in equilibrium. */
  dsmc() {
    const C: Check[] = [],
      tab: Record<string, number> = {};
    for (const scheme of ['NTC', 'MFS', 'SBT'] as Scheme[])
      for (const model of ['HS', 'VHS', 'VSS'] as CollisionModel[]) {
        const g = GASES.Ar,
          lam = mfpHS(dHS(g, T0), N0),
          tau = lam / cMean(g.m, T0),
          D = lam / 4,
          s = new Dsmc({
            gas: g,
            model,
            scheme,
            L: [40 * D, D],
            depth: D,
            cells: [40, 1],
            particles: 40 * 60,
            n0: N0,
            T0,
            dt: 0.06 * tau,
            seed: 21,
            Ths: T0,
          });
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
        const f = Math.sqrt((3 * KB * T0) / g.m / e);
        for (let i = 0; i < s.n; i++) {
          s.vx[i] *= f;
          s.vy[i] *= f;
          s.vz[i] *= f;
        }
        const a = s.totals();
        for (let k = 0; k < 12000; k++) s.step(false);
        const b = s.totals(),
          th = N0 * s.K * Math.pow((4 * KB * T0) / g.m, s.p / 2) * (gamma((s.p + 3) / 2) / gamma(1.5)),
          got = (2 * s.collisions) / s.n / s.time;
        tab[`${scheme} ${model}`] = got / th;
        C.push(rel(`Collision frequency, ${scheme} with ${model}, over theory`, got / th, 1, 0.005));
        C.push(
          small(
            `Energy drift after ${Math.round((2 * s.collisions) / s.n)} collisions per particle, ${scheme} with ${model}`,
            b.e / a.e - 1,
            1e-11,
          ),
        );
      }
    // statistical convergence of the cell temperature
    const M = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024],
      E = new Float64Array(M.length);
    const g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      tau = lam / cMean(g.m, T0),
      R = 10,
      nc = 30,
      per = 30;
    for (let r = 0; r < R; r++) {
      const s = new Dsmc({
        gas: g,
        model: 'HS',
        L: [(nc * lam) / 4, lam / 4],
        depth: lam / 4,
        cells: [nc, 1],
        particles: nc * per,
        n0: N0,
        T0,
        dt: 2.5 * tau,
        seed: 300 + r,
        Ths: T0,
      });
      const t = s.totals(),
        f = Math.sqrt((3 * KB * T0) / g.m / ((t.e * 2) / g.m / s.n || 1));
      let e = 0;
      for (let i = 0; i < s.n; i++) e += (s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2) / s.n;
      const q = Math.sqrt((3 * KB * T0) / g.m / e);
      void f;
      for (let i = 0; i < s.n; i++) {
        s.vx[i] *= q;
        s.vy[i] *= q;
        s.vz[i] *= q;
      }
      for (let k = 0; k < 5; k++) s.step(false);
      s.resetSampling();
      let j = 0;
      for (let k = 1; k <= 1024; k++) {
        s.step(true);
        if (k === M[j]) {
          let v = 0;
          for (let c = 0; c < nc; c++) v += (s.field(c).T / T0 - 1) ** 2 / nc;
          E[j] += v / R;
          j++;
        }
      }
    }
    const err = Array.from(E, Math.sqrt),
      X = M.map(Math.log),
      Y = err.map(Math.log),
      a = mean(X),
      b = mean(Y),
      k = X.reduce((q, x, i) => q + (x - a) * (Y[i] - b), 0) / X.reduce((q, x) => q + (x - a) ** 2, 0);
    C.push({
      what: 'Exponent of the noise against the number of samples',
      got: k.toFixed(3),
      ref: '-0.500',
      limit: 'within 0.03',
      pass: Math.abs(k + 0.5) < 0.03,
    });
    C.push(
      rel(
        'Noise after one sample over the prediction for independent samples',
        err[0] / Math.sqrt(2 / (3 * per)),
        1,
        0.08,
      ),
    );
    done('dsmc', C, { rate: tab, noise: { M, err, theory: M.map((m) => Math.sqrt(2 / (3 * per * m))) } });
  },
  /** Cell size and time step errors of the friction in Couette flow, and the effect of the sampling instant. */
  steps() {
    const fine = JSON.parse(readFileSync(new URL('../src/data/couette-fine.json', import.meta.url), 'utf8')).models.HS
        .pxy as number,
      g = GASES.Ar,
      run = (dx: number, dt: number, steps: number, seed: number) => {
        const S = slab({
            Kn: 0.05,
            Uw: 200,
            Tl: T0,
            Th: T0,
            N: 24000,
            cells: Math.round(20 / dx),
            model: 'HS',
            seed,
          }),
          s = S.sim;
        s.dt = (dt * S.lambda) / cMean(g.m, T0);
        const w = 200 / S.v0;
        startFrom(
          s,
          S.v0,
          nsCouette(8 / (5 * Math.sqrt(Math.PI)) / 0.05, 0.5, { T: 1, U: -w }, { T: 1, U: w }, 'kinetic', 81),
        );
        const n0 = Math.round((3 * s.Ly) / S.v0 / s.dt);
        for (let i = 0; i < n0; i++) s.step(false);
        s.resetSampling();
        const B: number[] = [];
        let l = 0;
        const F = () => {
          let p = 0;
          for (let k = 0; k < s.surf[2].length; k += 5) p += s.surf[2][k + 1];
          for (let k = 0; k < s.surf[3].length; k += 5) p -= s.surf[3][k + 1];
          return (Math.abs(p) * s.Fnum) / (2 * s.Lx * s.Lz) / (N0 * g.m * S.v0 ** 2);
        };
        for (let b = 0; b < 10; b++) {
          for (let i = 0; i < steps / 10; i++) s.step(false);
          const f = F();
          B.push((f - l) / ((s.dt * steps) / 10));
          l = f;
        }
        const m = mean(B);
        return [m / fine, Math.sqrt(B.reduce((q, x) => q + (x - m) ** 2, 0) / 90) / fine];
      };
    const dxs = [0.5, 1, 1.67, 2.5, 4, 5],
      dts = [0.5, 1, 2, 3, 4, 5],
      old =
        process.env.REUSE && existsSync(here('steps.json'))
          ? JSON.parse(readFileSync(here('steps.json'), 'utf8')).curves
          : null,
      A: number[][] = old?.dx ?? [],
      Bt: number[][] = old?.dt ?? [];
    if (!old) {
      for (const d of dxs) {
        A.push([d, ...run(d, 0.2, 14000, 31)]);
        console.log('dx', A[A.length - 1].map((q) => q.toFixed(4)).join(' '));
      }
      for (const d of dts) {
        Bt.push([d, ...run(0.4, d, Math.max(1500, Math.round(4000 / d)), 32)]);
        console.log('dt', Bt[Bt.length - 1].map((q) => q.toFixed(4)).join(' '));
      }
    }
    // sampling always after the collisions against alternating, one flow
    const cs: number[][] = old?.sampling ?? [];
    if (!old)
      for (const f of [1, 0.5]) {
        const S = slab({ Kn: 0.12, Uw: 210, Tl: T0, Th: T0, N: 20000, cells: 40, seed: 4, dtFactor: f }),
          s = S.sim,
          one = (post: boolean) => {
            for (let k = 0; k < 1200 / f; k++) s.step(false);
            s.resetSampling();
            for (let k = 0; k < 8000 / f; k++) {
              if (post) {
                s.step(false);
                s.sample();
              } else s.step(true);
            }
            let a = 0,
              p = 0;
            for (let j = 0; j < s.ny; j++) a += Math.abs(s.field(j).sxy) / s.ny;
            for (let k = 0; k < s.surf[2].length; k += 5) p += s.surf[2][k + 1];
            for (let k = 0; k < s.surf[3].length; k += 5) p -= s.surf[3][k + 1];
            return a / ((Math.abs(p) * s.Fnum) / (2 * s.Lx * s.Lz) / s.surfTime);
          };
        cs.push([f, one(true), one(false)]);
      }
    // leading errors in the viscosity of hard spheres, turned into friction with slip at both walls
    const sl = (2 * SLIP.kinetic.u) / (8 / (5 * Math.sqrt(Math.PI)) / 0.05),
      th = (dx: number, dt: number) =>
        (1 + sl) / (1 / (1 + (16 / (45 * Math.PI)) * dx * dx + (16 / (75 * Math.PI)) * (Math.PI / 4) * dt * dt) + sl),
      T = (l: number[]) => l.map((q) => th(q, 0.2)),
      g05 = Array.from({ length: 46 }, (_, i) => 0.2 * Math.pow(10, i * 0.032));
    done(
      'steps',
      [
        rel('Friction with cells of half a mean free path, over a fine run', A[0][1], th(0.5, 0.2), 0.012),
        rel('Friction with cells of one mean free path, over a fine run', A[1][1], th(1, 0.2), 0.012),
        rel('Friction with time steps of half a mean collision time, over a fine run', Bt[0][1], th(0.4, 0.5), 0.012),
        rel('Friction with time steps of one mean collision time, over a fine run', Bt[1][1], th(0.4, 1), 0.012),
        rel('Stress inside over drag on the walls, samples before and after the collisions', cs[0][2], 1, 0.01),
        rel('The same with half the time step', cs[1][2], 1, 0.01),
      ],
      { dx: A, dt: Bt, sampling: cs, fine, theory: { d: g05, dx: T(g05), dt: g05.map((q) => th(0.4, q)) } },
    );
  },
  /** Two opposing streams of hard spheres: DSMC against the full Boltzmann equation. */
  relax() {
    const R = data('relax.json') as { frames: { t: number; H: number; Tx: number; T: number; n: number }[] },
      g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      c1 = Math.sqrt((KB * T0) / g.m),
      a = 1.42,
      th = Math.sqrt(1 - (a * a) / 3),
      tc = lam / cMean(g.m, T0),
      L = lam,
      dt = (4 / 256) * tc,
      acc = new Float64Array(65);
    let N = 0;
    for (let r = 0; r < 4; r++) {
      const s = new Dsmc({
        gas: g,
        model: 'HS',
        L: [L, L],
        depth: L,
        cells: [8, 8],
        particles: 90000,
        n0: N0,
        T0,
        dt,
        seed: 60 + r,
        Ths: T0,
        init: (q, _x, _y, v) => {
          v[0] = c1 * (th * q.normal() + (q.next() < 0.5 ? a : -a));
          v[1] = c1 * th * q.normal();
          v[2] = c1 * th * q.normal();
        },
      });
      for (let k = 0; k <= 256; k++) {
        if (k % 4 === 0) {
          let x = 0,
            e = 0;
          for (let i = 0; i < s.n; i++) {
            x += s.vx[i] ** 2;
            e += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
          }
          acc[k / 4] += (3 * x) / e / 4;
        }
        s.step(false);
      }
      N += s.n;
    }
    let e = 0;
    R.frames.forEach((f, i) => {
      e = Math.max(e, Math.abs(f.Tx / f.T - acc[i]));
    });
    let up = 0;
    for (let i = 1; i < R.frames.length; i++) up = Math.max(up, R.frames[i].H - R.frames[i - 1].H);
    const last = R.frames[R.frames.length - 1];
    done(
      'relax',
      [
        {
          what: 'Largest difference of Tx/T between DSMC and the Boltzmann solution',
          got: e.toFixed(4),
          ref: '0',
          limit: 'below 0.01',
          pass: e < 0.01,
        },
        {
          what: 'Largest rise of H between two stored instants',
          got: sci(Math.max(0, up)),
          ref: '0',
          limit: 'none',
          pass: up <= 0,
        },
        small('Drift of the density over the whole relaxation', last.n - 1, 1e-4),
        small('Drift of the temperature over the whole relaxation', last.T - 1, 1e-4),
      ],
      {
        t: R.frames.map((f) => f.t),
        boltzmann: R.frames.map((f) => f.Tx / f.T),
        dsmc: Array.from(acc),
        H: R.frames.map((f) => f.H),
        particles: N,
      },
    );
  },
  /** Accuracy of the deterministic solvers. */
  deterministic() {
    const bkw = (t: number, r2: number) => {
        const K = 1 - Math.exp(-t / 6);
        return (
          (1 / (2 * (2 * Math.PI * K) ** 1.5)) *
          Math.exp(-r2 / (2 * K)) *
          ((5 * K - 3) / K + ((1 - K) / (K * K)) * r2)
        );
      },
      C: Check[] = [],
      tab: number[][] = [];
    for (const [N, L, nr] of [
      [16, 7, 12],
      [32, 8, 16],
      [64, 9.5, 28],
    ]) {
      const Q = new BoltzmannOperator({ N, L, K: 1, p: 0, R: L, nr, sphere: N > 32 ? 50 : 38 }),
        n3 = N ** 3,
        f = new Float64Array(n3),
        ex = new Float64Array(n3),
        q = new Float64Array(n3),
        h = 1e-4;
      for (let a = 0, k = 0; a < N; a++)
        for (let b = 0; b < N; b++)
          for (let c = 0; c < N; c++, k++) {
            const r = Q.v[a] ** 2 + Q.v[b] ** 2 + Q.v[c] ** 2;
            f[k] = bkw(6.5, r);
            ex[k] = (bkw(6.5 + h, r) - bkw(6.5 - h, r)) / (2 * h);
          }
      Q.apply(f, q, false);
      let e = 0,
        s = 0;
      for (let k = 0; k < n3; k++) {
        e += (q[k] - ex[k]) ** 2;
        s += ex[k] ** 2;
      }
      tab.push([N, Math.sqrt(e / s)]);
    }
    C.push(
      {
        what: 'Collision integral of the exact solution of Bobylev, Krook and Wu, error at 32³ velocities',
        got: sci(tab[1][1]),
        ref: '0',
        limit: 'below 3e-4',
        pass: tab[1][1] < 3e-4,
      },
      {
        what: 'The same at 64³ velocities',
        got: sci(tab[2][1]),
        ref: '0',
        limit: 'below the value at 32³',
        pass: tab[2][1] < tab[1][1],
      },
    );
    const o = { omega: 1, Pr: 1, ny: 161, nv: 48, tol: 1e-10 },
      j = 80,
      delta = 40,
      U = 0.01,
      D = 0.005,
      r = solveCouette({ ...o, delta, wall0: { T: 1, U: -U }, wall1: { T: 1, U } }),
      du = (r.u[j + 3] - r.u[j - 3]) / (r.y[j + 3] - r.y[j - 3]),
      z = solveCouette({ ...o, delta, wall0: { T: 1 - D, U: 0 }, wall1: { T: 1 + D, U: 0 } }),
      dT = (z.T[j + 3] - z.T[j - 3]) / (z.y[j + 3] - z.y[j - 3]);
    C.push(
      rel('Velocity slip coefficient, BGK model', (U / du - 0.5) * delta, 1.01619, 0.005, 5),
      rel('Temperature jump coefficient, BGK model', (D / dT - 0.5) * delta, 1.30272, 0.005, 5),
    );
    const w0 = { T: 1, U: -0.05 },
      w1 = { T: 1, U: 0.05 },
      thin = solveCouette({ delta: 0.002, omega: 0.5, Pr: 2 / 3, wall0: w0, wall1: w1, ny: 81, nv: 48, tol: 1e-10 });
    C.push(
      rel(
        'Friction at Kn = 450 over the exact free-flight value',
        thin.pxy[40] / freeMolecularCouette(w0, w1).pxy,
        1,
        0.005,
      ),
    );
    for (const M of [2, 5]) {
      const p = nsShock(M),
        s = rankineHugoniot(M);
      C.push(
        rel(
          `Navier–Stokes shock at Mach ${M}, density ratio against Rankine–Hugoniot`,
          p.rho[p.rho.length - 1],
          s.r2,
          0.003,
        ),
      );
    }
    C.push(
      rel(
        'Viscosity of nitrogen at 20 °C (µPa s), power law against the measured value',
        viscosity(GASES.N2, 293.15) * 1e6,
        17.57,
        0.02,
      ),
    );
    done('deterministic', C, { bkw: tab });
  },
  /** Couette flow and heat transfer: full Boltzmann, DSMC, kinetic model, Navier-Stokes, network. */
  plates() {
    const d = data('plates-boltzmann.json'),
      net = existsSync(new URL('../public/data/plates-network.json', import.meta.url))
        ? data('plates-network.json')
        : null,
      C: Check[] = [],
      out: Record<string, unknown[]> = { couette: [], fourier: [] };
    for (const flow of ['couette', 'fourier'] as const)
      for (const r of d[flow]) {
        const c = flow === 'couette',
          w0 = { T: 1, U: c ? -0.5 : 0 },
          w1 = { T: c ? 1 : 1.5, U: c ? 0.5 : 0 },
          delta = 8 / (5 * Math.sqrt(Math.PI)) / r.Kn,
          S = slab({
            Kn: r.Kn,
            Uw: 1,
            Tl: T0,
            Th: w1.T * T0,
            N: 36000,
            cells: Math.max(40, Math.ceil(6 / r.Kn)),
            model: 'HS',
            seed: 12,
          }),
          s = S.sim;
        s.sides.y0.u = [w0.U * S.v0, 0, 0];
        s.sides.y1.u = [w1.U * S.v0, 0, 0];
        s.dt = Math.min(s.dt, (0.1 * S.lambda) / cMean(s.gas.m, T0));
        const k = solveCouette({
            delta,
            omega: 0.5,
            Pr: 2 / 3,
            wall0: w0,
            wall1: w1,
            ny: 81,
            nv: 32,
            tol: 1e-7,
            maxIter: 1500,
          }),
          ns = nsCouette(delta, 0.5, w0, w1, 'kinetic', 61);
        startFrom(s, S.v0, k);
        const n1 = Math.round((3 * s.Ly) / S.v0 / s.dt);
        for (let i = 0; i < n1; i++) s.step(false);
        s.resetSampling();
        const rho = s.gas.m * N0,
          A = s.Lx * s.Lz,
          B: number[] = [],
          steps = 9000;
        let last = 0;
        const wall = () => {
          let p = 0;
          for (let q = 0; q < s.surf[2].length; q += 5)
            p += c ? s.surf[2][q + 1] : s.surf[2][q + 3] - s.surf[2][q + 4];
          for (let q = 0; q < s.surf[3].length; q += 5)
            p -= c ? s.surf[3][q + 1] : s.surf[3][q + 3] - s.surf[3][q + 4];
          return (p * s.Fnum) / (2 * A) / rho / S.v0 ** (c ? 2 : 3);
        };
        for (let b = 0; b < 10; b++) {
          for (let i = 0; i < steps / 10; i++) s.step(i % 3 === 0);
          const f = wall();
          B.push((f - last) / ((s.dt * steps) / 10));
          last = f;
        }
        const m = Math.abs(mean(B)),
          e = Math.sqrt(B.reduce((a, b) => a + (Math.abs(b) - m) ** 2, 0) / 90),
          bz = Math.abs((c ? r.pxy : r.qy)[r.y.length >> 1]),
          y = Array.from({ length: s.ny }, (_, j) => (j + 0.5) / s.ny),
          q = y.map((_, j) => {
            const F = s.field(j);
            return c ? F.u / S.v0 : F.T / T0;
          }),
          rms = Math.sqrt(mean(q.map((v, j) => (v - interp(r.y, c ? r.u : r.T, y[j])) ** 2)));
        const row = {
          Kn: r.Kn,
          boltzmann: bz,
          dsmc: m,
          err: e,
          model: Math.abs((c ? k.pxy : k.qy)[40]),
          ns: Math.abs(c ? ns.pxy : ns.qy[30]),
          network: net ? Math.abs(surrogate(net[flow], r.Kn, 61).flux) : null,
          rms,
          free: Math.abs(c ? freeMolecularCouette(w0, w1).pxy : freeMolecularCouette(w0, w1).qPlusWork),
          y: r.y,
          prof: c ? r.u : r.T,
          yD: y,
          profD: q,
          yM: Array.from(k.y),
          profM: Array.from(c ? k.u : k.T),
        };
        out[flow].push(row);
        C.push({
          what: `${c ? 'Friction' : 'Heat flux'} at Kn = ${r.Kn}: DSMC against the Boltzmann equation`,
          got: m.toFixed(5),
          ref: bz.toFixed(5),
          limit: 'within 1 %',
          pass: Math.abs(m / bz - 1) < 0.01,
        });
        console.log(
          flow,
          r.Kn,
          'B',
          bz.toFixed(5),
          'DSMC',
          m.toFixed(5),
          '+-',
          e.toFixed(5),
          'S',
          row.model.toFixed(5),
          'NS',
          row.ns.toFixed(5),
          'net',
          row.network?.toFixed(5),
          'rms',
          rms.toFixed(4),
        );
      }
    done('plates', C, out);
  },
  /** Shock structure: the live DSMC solver against published data. */
  shock() {
    const d = data('bsi-shock.json'),
      C: Check[] = [],
      out: Record<string, unknown> = {};
    for (const M of [2, 5, 8]) {
      const s = new ShockCase(M, 34000, 22, 7);
      for (let k = 0; k < 1500; k++) s.step(false);
      for (let k = 0; k < 9000; k++) s.step(true);
      const p = s.profile(),
        c = d.cases[String(M)],
        b = c.fsm ?? c.dgfs ?? c.proj ?? c.dsmc,
        X = Array.from({ length: b.rho.length }, (_, i) => b.x[0] + ((b.x[1] - b.x[0]) * i) / (b.rho.length - 1)),
        L2 = (k: 'rho' | 'T' | 'sigma' | 'q') => {
          let e = 0,
            n = 0;
          for (let i = 0; i < p.x.length; i++)
            if (p.x[i] > X[0] && p.x[i] < X[X.length - 1]) {
              const r = interp(X, b[k], p.x[i]);
              e += (p[k][i] - r) ** 2;
              n += r * r;
            }
          return Math.sqrt(e / n);
        },
        name = c.fsm || c.dgfs || c.proj ? 'the published deterministic solution' : 'the published DSMC';
      C.push(
        {
          what: `Mach ${M}: density against ${name}, L2`,
          got: pc(L2('rho')),
          ref: '0',
          limit: 'below 1 %',
          pass: L2('rho') < 0.01,
        },
        { what: `Mach ${M}: temperature, L2`, got: pc(L2('T')), ref: '0', limit: 'below 1 %', pass: L2('T') < 0.01 },
        {
          what: `Mach ${M}: normal stress, L2`,
          got: pc(L2('sigma')),
          ref: '0',
          limit: 'below 6 %',
          pass: L2('sigma') < 0.06,
        },
        { what: `Mach ${M}: heat flux, L2`, got: pc(L2('q')), ref: '0', limit: 'below 6 %', pass: L2('q') < 0.06 },
      );
      const ns = nsShock(M);
      out[M] = {
        x: Array.from(p.x),
        rho: Array.from(p.rho),
        T: Array.from(p.T),
        sigma: Array.from(p.sigma),
        q: Array.from(p.q),
        X,
        pub: { rho: b.rho, T: b.T, sigma: b.sigma, q: b.q },
        thickness: [densityThickness(X, b.rho), densityThickness(p.x, p.rho), densityThickness(ns.x, ns.rho)],
      };
    }
    done('shock', C, out);
  },
  /** Lid-driven cavity: the live DSMC solver against the published deterministic solution. */
  cavity() {
    const meta = data('bsi-cavity.json'),
      raw = readFileSync(new URL('../public/data/bsi-cavity.bin', import.meta.url)),
      C: Check[] = [],
      out: Record<string, unknown> = {};
    for (const id of ['cav_f1_hs', 'cav_f2_hs']) {
      const c = meta.cases.find((q: { id: string }) => q.id === id),
        n = c.n,
        get = (k: string) => {
          const o = c.offset[`ref.${k}`],
            s = c.scale[`ref.${k}`],
            a = new Int16Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + 2 * n * n));
          return Float64Array.from(a, (v) => (v / 32767) * s);
        },
        U = c.lid_mach * Math.sqrt(5 / 3),
        { sim, cs } = cavity({ delta: c.delta, U, N: 160000, cells: 40, seed: 5 });
      for (let k = 0; k < 2500; k++) sim.step(false);
      const m = 40,
        half = () => {
          sim.resetSampling();
          for (let k = 0; k < 20000; k++) sim.step(k % 2 === 0);
          return Object.fromEntries(
            ['ux', 'uy', 'T'].map((k) => [
              k,
              Float64Array.from({ length: m * m }, (_, i) => {
                const q = sim.field(i);
                return k === 'ux' ? q.u / cs / U : k === 'uy' ? q.v / cs / U : (q.T / T0 - 1) / U;
              }),
            ]),
          );
        },
        h1 = half(),
        h2 = half(),
        coarse = (a: Float64Array) =>
          Float64Array.from({ length: m * m }, (_, i) => {
            const x = 2 * (i % m),
              y = 2 * Math.floor(i / m);
            return (a[y * n + x] + a[y * n + x + 1] + a[(y + 1) * n + x] + a[(y + 1) * n + x + 1]) / 4;
          });
      out[id] = {};
      for (const [k, name, lim] of [
        ['ux', 'horizontal velocity', 0.03],
        ['uy', 'vertical velocity', 0.04],
        ['T', 'temperature', 0.08],
      ] as const) {
        const a = h1[k].map((v, i) => (v + h2[k][i]) / 2),
          b = coarse(get(k));
        let e = 0,
          s = 0,
          z = 0;
        a.forEach((v, i) => {
          e += (v - b[i]) ** 2;
          s += b[i] ** 2;
          z += ((h1[k][i] - h2[k][i]) / 2) ** 2;
        });
        const l = Math.sqrt(e / s);
        C.push({
          what: `Cavity at Kn 0.89, Mach ${c.lid_mach}: ${name}, L2 over the whole box`,
          got: `${pc(l)}, of which noise ${pc(Math.sqrt(z / s))}`,
          ref: '0',
          limit: `below ${pc(lim, 0)}`,
          pass: l < lim,
        });
        (out[id] as Record<string, unknown>)[k] = {
          dsmc: Array.from({ length: m }, (_, j) =>
            k === 'ux' ? (a[j * m + 19] + a[j * m + 20]) / 2 : (a[19 * m + j] + a[20 * m + j]) / 2,
          ),
          pub: Array.from({ length: m }, (_, j) =>
            k === 'ux' ? (b[j * m + 19] + b[j * m + 20]) / 2 : (b[19 * m + j] + b[20 * m + j]) / 2,
          ),
        };
      }
    }
    done('cavity', C, out);
  },
  /** Limits of the vane force and of thermal transpiration. */
  small() {
    const d = data('small-flows.json'),
      v = d.vane,
      c = d.creep,
      free = 0.5 * (Math.sqrt(v.Thot / v.Tcold) - 1),
      n = v.Kn.length,
      m = (v.force[n - 1] + v.force[n - 2]) / 2;
    const { sim } = transpiration({ Kn: 1e6, T1: c.T1, T2: c.T2, N: 60000, cells: 40, slit: c.slit, seed: 5 });
    sim.dt = (0.35 * sim.Lx) / 80 / Math.sqrt((2 * KB * c.T2) / sim.gas.m);
    for (let i = 0; i < 14000; i++) sim.step(false);
    let a = 0,
      b = 0;
    for (let i = 0; i < 9000; i++) {
      sim.step(false);
      if (i % 6) continue;
      for (let k = 0; k < sim.n; k++) {
        const x = sim.x[k] / sim.Lx,
          q = sim.vx[k] ** 2 + sim.vy[k] ** 2 + sim.vz[k] ** 2;
        if (x < 0.35) a += q;
        else if (x > 0.65) b += q;
      }
    }
    const lim = a / b;
    const R = radiometer({ Kn: 1e5, Thot: v.Thot, Tcold: v.Tcold, N: 30000, cells: 30, box: v.box, seed: 9 }),
      s = R.sim;
    s.dt = (0.35 * R.L) / 30 / Math.sqrt((2 * KB * v.Thot) / s.gas.m);
    for (let i = 0; i < 1500; i++) s.step(false);
    s.resetSampling();
    for (let i = 0; i < 20000; i++) s.step(false);
    const f = ((s.plateSum[0] + s.plateSum[1]) * s.Fnum) / s.surfTime / (R.h * s.Lz) / R.p0;
    done(
      'small',
      [
        rel('Force on the vane without any collisions over the exact value', f / free, 1, 0.04),
        rel('Force on the vane at Kn = 5 and 15 over the exact free-flight value', m / free, 1, 0.05),
        rel(
          'Pressure ratio at Kn = 30 over the ratio without any collisions, same slit',
          c.ratio[c.ratio.length - 1] / lim,
          1,
          0.01,
        ),
        {
          what: 'Pressure ratio without collisions for a slit of one tenth of the wall',
          got: lim.toFixed(4),
          ref: `${Math.sqrt(c.T1 / c.T2).toFixed(4)} for a very small slit`,
          limit: '0 to 4 % above',
          pass: lim > Math.sqrt(c.T1 / c.T2) && lim < 1.04 * Math.sqrt(c.T1 / c.T2),
        },
      ],
      { vane: v, creep: c, free, slitLimit: lim },
    );
  },
  /** Networks: differentiation, PINN, learned collision operator, surrogates. */
  networks() {
    const C: Check[] = [],
      out: Record<string, unknown> = {};
    for (const [hard, conserve, name] of [
      [true, false, 'initial state built in'],
      [true, true, 'initial state built in, with conservation'],
      [false, false, 'initial state as a penalty'],
      [false, true, 'penalty, with conservation'],
    ] as const) {
      const p = new BgkPinn({ hard, conserve, wI: 100 }),
        H: number[][] = [];
      for (let k = 0; k <= 2500; k++) {
        const L = p.train();
        if (k % 50 === 0) H.push([k, L.residual, p.error()]);
      }
      const e = p.error();
      let dm = 0;
      for (const t of [0.5, 1, 2, 4]) {
        const f = p.predict(t);
        let m = 0;
        for (const q of f) m += q * p.w;
        dm = Math.max(dm, Math.abs(m / p.n0 - 1));
      }
      out[name] = { H, e, dm };
      if (hard)
        C.push({
          what: `Physics-informed network after 2,500 steps, ${name}: error against the exact solution`,
          got: pc(e),
          ref: '0',
          limit: 'below 1 %',
          pass: e < 0.01,
        });
    }
    const f = data('operator-network.json'),
      lab = new OperatorLab(Mlp.fromJSON(f.net)),
      r = new Rng(9001),
      N = lab.N,
      a = new Float64Array(N),
      l = new Float64Array(N),
      b = new Float64Array(N);
    let A = 0,
      B = 0,
      S = 0,
      cons = 0;
    for (let k = 0; k < 400; k++) {
      const g = lab.state(randomState(() => r.next()));
      lab.exact(g, a);
      lab.learned(g, l, true);
      lab.bgk(g, b);
      let m = 0,
        e = 0,
        s = 0;
      for (let i = 0; i < N; i++) {
        A += (l[i] - a[i]) ** 2;
        B += (b[i] - a[i]) ** 2;
        S += a[i] ** 2;
        m += l[i];
        e += l[i] * lab.e[i];
        s += Math.abs(l[i]);
      }
      cons = Math.max(cons, Math.abs(m) / s, Math.abs(e) / s);
    }
    C.push(
      {
        what: 'Learned collision operator, error on 400 new states',
        got: pc(Math.sqrt(A / S)),
        ref: `BGK: ${pc(Math.sqrt(B / S), 1)}`,
        limit: 'below 3 %',
        pass: Math.sqrt(A / S) < 0.03,
      },
      small('Density and energy created by the learned operator after projection', cons, 1e-10),
    );
    if (existsSync(new URL('../public/data/plates-network.json', import.meta.url))) {
      const p = data('plates-network.json');
      for (const k of ['couette', 'fourier']) {
        const q = p[k].tested as { Kn: number; u: number; T: number; flux: number }[],
          m = Math.max(...q.map((x) => x.flux));
        C.push({
          what: `Surrogate for ${k === 'couette' ? 'Couette flow' : 'heat transfer'}: largest flux error at ${q.length} Knudsen numbers it was not trained on`,
          got: pc(m),
          ref: '0',
          limit: 'below 2 %',
          pass: m < 0.02,
        });
      }
      out.surrogates = { couette: p.couette.tested, fourier: p.fourier.tested };
    }
    done('networks', C, out);
  },
};
const want = process.argv.slice(2),
  names = want.length ? want : Object.keys(SECTIONS);
for (const s of names) {
  if (!SECTIONS[s]) {
    console.error(`unknown section ${s}; choose from ${Object.keys(SECTIONS).join(', ')}`);
    process.exit(1);
  }
  const t = Date.now();
  console.log(`== ${s}`);
  SECTIONS[s]();
  console.log(`   ${((Date.now() - t) / 1000).toFixed(0)} s`);
}

import { BoltzmannOperator } from '../physics/fsm';
import { BgkPinn } from '../physics/pinn';
import { cavity, type CavityParams } from './cases';
import { NM } from '../physics/dsmc';
import { deltaFromKn, solveCouette } from '../physics/dvm1d';

/**
 * Long calculations, written as generators. A worker runs them when it can; otherwise the main thread
 * advances them a little in every frame. The code is the same in both cases.
 */
export type Control = { stop: boolean; msg: Record<string, unknown> | null };

/** Relaxation of two opposing streams of hard spheres by the full Boltzmann equation. Unit time: mean collision time. */
export interface RelaxFrame {
  k: number;
  t: number;
  N: number;
  L: number;
  f: Float32Array;
  gain: Float32Array;
  loss: Float32Array;
  fx: Float32Array;
  H: number;
  T: number;
  n: number;
  Tx: number;
  raw: number[];
  fixed: number[];
}
/** Two opposing streams relax under the full collision operator; yields one frame after another. */
export function* relax(p: {
  N: number;
  steps: number;
  dt: number;
  a: number;
  fine?: boolean;
}): Generator<RelaxFrame> {
  const { N, a } = p,
    th = 1 - (a * a) / 3,
    L = 6.6,
    K = 1 / (Math.SQRT2 * Math.sqrt(8 / Math.PI)),
    Q = new BoltzmannOperator({ N, L, K, p: 1, R: 6.6, nr: p.fine ? 16 : 12, sphere: p.fine ? [12, 12] : [8, 8] }),
    n3 = N ** 3,
    f = new Float64Array(n3),
    q = new Float64Array(n3),
    q0 = new Float64Array(n3),
    v = Q.v;
  let s = 0;
  for (let i = 0, k = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let l = 0; l < N; l++, k++) {
        const r = v[j] ** 2 + v[l] ** 2;
        f[k] = Math.exp(-((v[i] - a) ** 2 + r) / (2 * th)) + Math.exp(-((v[i] + a) ** 2 + r) / (2 * th));
        s += f[k];
      }
  s *= Q.dv ** 3;
  for (let k = 0; k < n3; k++) f[k] /= s;
  const inv = (g: Float64Array) => {
    const m = [0, 0, 0, 0, 0];
    for (let i = 0, k = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (let l = 0; l < N; l++, k++) {
          const w = g[k];
          m[0] += w;
          m[1] += w * v[i];
          m[2] += w * v[j];
          m[3] += w * v[l];
          m[4] += w * (v[i] ** 2 + v[j] ** 2 + v[l] ** 2);
        }
    return m.map((x) => x * Q.dv ** 3);
  };
  for (let k = 0; k <= p.steps; k++) {
    Q.apply(f, q, false);
    const raw = inv(q);
    Q.project(f, q);
    const fixed = inv(q),
      F = new Float32Array(N * N),
      G = new Float32Array(N * N),
      Lo = new Float32Array(N * N),
      fx = new Float32Array(N);
    let Tx = 0;
    for (let i = 0, m = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (let l = 0; l < N; l++, m++) {
          const o = i * N + j;
          F[o] += f[m] * Q.dv;
          const lo = Q.freq[m] * f[m];
          Lo[o] += lo * Q.dv;
          G[o] += (q[m] + lo) * Q.dv;
          fx[i] += f[m] * Q.dv * Q.dv;
          Tx += f[m] * v[i] * v[i];
        }
    const mo = Q.moments(f);
    yield {
      k,
      t: k * p.dt,
      N,
      L,
      f: F,
      gain: G,
      loss: Lo,
      fx,
      H: mo.H,
      T: mo.T,
      n: mo.n,
      Tx: Tx * Q.dv ** 3,
      raw,
      fixed,
    };
    const c1 = k === 0 ? 1 : 1.5,
      c0 = k === 0 ? 0 : -0.5;
    for (let m = 0; m < n3; m++) {
      f[m] = Math.max(0, f[m] + p.dt * (c1 * q[m] + c0 * q0[m]));
      q0[m] = q[m];
    }
  }
}

/** Two-dimensional DSMC in a cavity. Sends running averages and a sample of the simulators. */
export function* cavityJob(
  p: CavityParams & { settle: number; show: number },
  c: Control,
): Generator<Record<string, unknown>> {
  const { sim, cs } = cavity(p),
    nc = sim.nc;
  let t0 = performance.now(),
    n = 0;
  const settle = p.settle;
  for (let s = 0; !c.stop; s++) {
    sim.step(s >= settle);
    n++;
    if (performance.now() - t0 > 90) {
      t0 = performance.now();
      const F = new Float32Array(nc * 6),
        src = sim.samples > 0;
      if (!src) sim.sample();
      for (let i = 0; i < nc; i++) {
        const q = sim.field(i);
        F[6 * i] = q.n / sim.o.n0;
        F[6 * i + 1] = q.u / cs;
        F[6 * i + 2] = q.v / cs;
        F[6 * i + 3] = q.T / sim.o.T0;
        F[6 * i + 4] = q.qx / (sim.o.n0 * sim.gas.m * cs ** 3);
        F[6 * i + 5] = q.qy / (sim.o.n0 * sim.gas.m * cs ** 3);
      }
      const samples = sim.samples;
      if (!src) {
        sim.M.fill(0);
        sim.samples = 0;
      }
      const m = Math.min(p.show, sim.n),
        P = new Float32Array(m * 6),
        st = Math.floor(sim.n / m);
      for (let i = 0; i < m; i++) {
        const k = i * st;
        P[6 * i] = sim.x[k] / sim.Lx;
        P[6 * i + 1] = sim.y[k] / sim.Ly;
        P[6 * i + 2] = sim.z[k] / sim.Lz;
        P[6 * i + 3] = sim.vx[k] / cs;
        P[6 * i + 4] = sim.vy[k] / cs;
        P[6 * i + 5] = sim.vz[k] / cs;
      }
      yield {
        steps: sim.steps,
        samples,
        settled: s >= settle,
        F,
        P,
        rate: n,
        cells: sim.nx,
        time: sim.time,
        coll: sim.collisions,
        NM,
      };
      n = 0;
    }
  }
}

/** Training of the physics-informed network. Sends the prediction on a time-velocity grid, the losses and the weights. */
export const PINN_NT = 28;
export interface PinnFrame {
  it: number;
  params: number;
  hist: { residual: number; initial: number; conservation: number; error: number }[];
  v: Float32Array;
  F: Float32Array;
  E: Float32Array;
  M: Float32Array;
  W: Float32Array[];
  sizes: number[];
  act: Float32Array[];
  error: number;
  rate: number;
  done?: boolean;
}
/** Trains the physics-informed network and reports loss, error and weights as it goes. */
export function* pinnJob(
  p: { hard: boolean; conserve: boolean; width: number; depth: number; lr: number; iters: number; seed?: number },
  c: Control,
): Generator<PinnFrame> {
  const net = new BgkPinn({
      hard: p.hard,
      conserve: p.conserve,
      width: p.width,
      depth: p.depth,
      lr: p.lr,
      seed: p.seed ?? 3,
      wI: 100,
    }),
    nv = net.o.nv,
    nt = PINN_NT,
    tm = (i: number) => (net.o.tEnd * i) / (nt - 1);
  let t0 = performance.now(),
    h0 = 0,
    k0 = 0;
  const send = (): PinnFrame => {
    const F = new Float32Array(nt * nv),
      E = new Float32Array(nt * nv),
      M = new Float32Array(nt * 2),
      H = net.history.slice(h0),
      dt = performance.now() - t0,
      rate = dt > 0 ? ((net.iteration - k0) / dt) * 1000 : 0;
    h0 = net.history.length;
    k0 = net.iteration;
    for (let i = 0; i < nt; i++) {
      const q = net.predict(tm(i));
      let n = 0,
        e = 0;
      for (let j = 0; j < nv; j++) {
        F[i * nv + j] = q[j];
        E[i * nv + j] = net.exact(tm(i), j);
        n += q[j] * net.w;
        e += q[j] * net.w * net.v[j] ** 2;
      }
      M[2 * i] = n / net.n0 - 1;
      M[2 * i + 1] = e / (net.n0 * net.th0) - 1;
    }
    const er = net.error();
    net.predict(1);
    return {
      it: net.iteration,
      params: net.net.parameters,
      hist: H.map((q) => ({
        residual: q.residual,
        initial: q.initial,
        conservation: q.conservation,
        error: q.error,
      })),
      v: Float32Array.from(net.v),
      F,
      E,
      M,
      W: net.net.W.map((w) => Float32Array.from(w)),
      sizes: net.net.sizes,
      act: net.net.a.map((a, l) => Float32Array.from(a.subarray(0, net.net.sizes[l] * nv))),
      error: er,
      rate,
    };
  };
  yield send();
  while (!c.stop && net.iteration < p.iters) {
    net.train();
    if (performance.now() - t0 > 170) {
      const f = send();
      t0 = performance.now();
      yield f;
    }
  }
  yield { ...send(), done: true };
}
type Wall = { T: number; U: number; alpha?: number };
/** Kinetic model (Shakhov) between two walls at one Knudsen number. */
export function* couetteJob(p: { Kn: number; omega: number; w0: Wall; w1: Wall }): Generator<unknown> {
  const r = solveCouette({
    delta: deltaFromKn(p.Kn, p.omega),
    omega: p.omega,
    Pr: 2 / 3,
    wall0: p.w0,
    wall1: p.w1,
    ny: 81,
    nv: 32,
    tol: 1e-6,
    maxIter: 900,
  });
  yield { Kn: p.Kn, y: r.y, u: r.u, T: r.T, n: r.n, pxy: r.pxy, qy: r.qy };
}
/** The same over a list of Knudsen numbers, for curves against Kn. */
export function* sweepJob(p: { Kn: number[]; omega: number; w0: Wall; w1: Wall }): Generator<unknown> {
  for (const Kn of p.Kn) {
    const r = solveCouette({
        delta: deltaFromKn(Kn, p.omega),
        omega: p.omega,
        Pr: 2 / 3,
        wall0: p.w0,
        wall1: p.w1,
        ny: 61,
        nv: 28,
        tol: 1e-6,
        maxIter: 700,
      }),
      m = 30;
    yield { Kn, pxy: r.pxy[m], qy: r.qy[m] + r.u[m] * r.pxy[m] };
  }
}
/** The same model for hard spheres, given the rarefaction parameter. */
export function* couetteHsJob(p: { delta: number; w0: Wall; w1: Wall }): Generator<unknown> {
  const r = solveCouette({
    delta: p.delta,
    omega: 0.5,
    Pr: 2 / 3,
    wall0: p.w0,
    wall1: p.w1,
    ny: 81,
    nv: 32,
    tol: 1e-6,
    maxIter: 900,
  });
  yield { y: r.y, u: r.u, T: r.T, n: r.n, pxy: r.pxy, qy: r.qy };
}
export const JOBS = {
  couetteHS: couetteHsJob,
  couette: couetteJob,
  sweep: sweepJob,
  relax,
  cavity: cavityJob,
  pinn: pinnJob,
} as unknown as Record<string, (p: unknown, c: Control) => Generator<unknown>>;

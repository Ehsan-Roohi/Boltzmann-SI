import { Adam, Mlp } from './nn';
import { Rng } from './rng';

/**
 * Physics-informed network for the space-homogeneous BGK equation in one velocity dimension,
 *     df/dt = nu ( M[f] - f ),   f(0, v) = f0(v),
 * where the Maxwellian M is built from the moments of the network output itself. No solution data are
 * used: the loss contains only the residual of the equation, the initial state and, if chosen, the
 * conservation of mass, momentum and energy. The exact solution, f = M + (f0 - M) exp(-nu t), is known
 * and is used only to measure the error.
 */
export interface PinnOptions {
  hard?: boolean; // build the initial state into the formula
  conserve?: boolean; // add conservation of n, nu, E to the loss
  width?: number;
  depth?: number;
  nt?: number;
  nv?: number;
  lr?: number;
  seed?: number;
  tEnd?: number;
  /** weights of the initial-state and conservation terms */
  wI?: number;
  wC?: number;
  /** initial state: mixture of two Gaussians */
  f0?: (v: number) => number;
}
export interface PinnLoss {
  residual: number;
  initial: number;
  conservation: number;
  total: number;
  error: number;
}

/** Initial state: two streams, normalized to density 1, mean velocity 0 and temperature 1. */
export const bimodal = (v: number) => {
  const g = (u: number, s: number) => Math.exp((-(v - u) * (v - u)) / (2 * s * s)) / (Math.sqrt(2 * Math.PI) * s);
  return 0.5 * g(-1.4, 0.55) + 0.5 * g(1.4, 0.55);
};

/** Network, loss terms and training steps for the relaxation equation. */
export class BgkPinn {
  net: Mlp;
  opt: Adam;
  o: Required<PinnOptions>;
  v: Float64Array;
  w: number;
  t: Float64Array;
  f0v: Float64Array;
  env: Float64Array;
  /** moments and Maxwellian of the initial state; exact for all time */
  n0 = 0;
  u0 = 0;
  th0 = 0;
  M0: Float64Array;
  iteration = 0;
  history: PinnLoss[] = [];
  private rng: Rng;
  private norms: [number, number, number];

  constructor(o: PinnOptions = {}) {
    this.o = {
      hard: true,
      conserve: true,
      width: 32,
      depth: 2,
      nt: 20,
      nv: 48,
      lr: 4e-3,
      seed: 3,
      tEnd: 4,
      wI: 20,
      wC: 1,
      f0: bimodal,
      ...o,
    };
    this.rng = new Rng(this.o.seed);
    this.net = new Mlp([2, ...Array(this.o.depth).fill(this.o.width), 1], this.rng, 0.3);
    this.opt = new Adam(this.net, this.o.lr);
    const nv = this.o.nv,
      V = 5;
    this.v = new Float64Array(nv);
    this.w = (2 * V) / nv;
    for (let j = 0; j < nv; j++) this.v[j] = -V + (j + 0.5) * this.w;
    this.norms = [0, 2, 4].map((p) => 1 / this.v.reduce((q, x) => q + this.w * x ** p, 0)) as [
      number,
      number,
      number,
    ];
    this.f0v = this.v.map((x) => this.o.f0(x));
    let a = 0,
      b = 0,
      c = 0;
    for (let j = 0; j < nv; j++) {
      a += this.f0v[j];
      b += this.f0v[j] * this.v[j];
      c += this.f0v[j] * this.v[j] ** 2;
    }
    this.n0 = a * this.w;
    this.u0 = b / a;
    this.th0 = c / a - this.u0 ** 2;
    this.M0 = this.v.map((x) => this.maxwell(x, this.n0, this.u0, this.th0));
    // envelope: a broad Gaussian that makes the output decay at large |v|
    this.env = this.v.map((x) => Math.exp((-x * x) / (2 * 2.2)) * 0.5);
    this.t = new Float64Array(this.o.nt);
    this.draw();
  }
  maxwell(x: number, n: number, u: number, th: number) {
    return (n / Math.sqrt(2 * Math.PI * th)) * Math.exp((-(x - u) * (x - u)) / (2 * th));
  }
  exact(t: number, j: number) {
    const e = Math.exp(-t);
    return this.M0[j] + (this.f0v[j] - this.M0[j]) * e;
  }

  /** Collocation times: stratified random, denser at early time, and always t = 0. */
  private draw(): void {
    const n = this.o.nt;
    this.t[0] = 0;
    for (let i = 1; i < n; i++) {
      const s = (i - 1 + this.rng.next()) / (n - 1);
      this.t[i] = this.o.tEnd * s * s * 0.6 + this.o.tEnd * s * 0.4;
    }
  }

  private inputs(t: ArrayLike<number>, nt: number): { x: Float64Array; dx: Float64Array } {
    const nv = this.o.nv,
      x = new Float64Array(2 * nt * nv),
      dx = new Float64Array(2 * nt * nv),
      T = this.o.tEnd;
    for (let i = 0; i < nt; i++)
      for (let j = 0; j < nv; j++) {
        const k = 2 * (i * nv + j);
        x[k] = (2 * t[i]) / T - 1;
        x[k + 1] = this.v[j] / 2.5;
        dx[k] = 2 / T;
      }
    return { x, dx };
  }
  /** f and df/dt from the network output N: hard f = f0 + (1 - e^-t) env N, soft f = env N */
  private compose(t: number, j: number, N: number, dN: number): [number, number] {
    const g = this.env[j];
    if (!this.o.hard) return [g * N, g * dN];
    const s = 1 - Math.exp(-t);
    return [this.f0v[j] + s * g * N, g * ((1 - s) * N + s * dN)];
  }
  /** Network prediction on the velocity nodes at time t. */
  predict(t: number, out = new Float64Array(this.o.nv)): Float64Array {
    const { x } = this.inputs([t], 1),
      r = this.net.forward(x, this.o.nv);
    for (let j = 0; j < this.o.nv; j++) out[j] = this.compose(t, j, r.y[j], 0)[0];
    return out;
  }

  /** One Adam iteration. */
  train(): PinnLoss {
    if (this.iteration % 20 === 0) this.draw();
    const { nt, nv, hard, conserve } = this.o,
      P = nt * nv,
      w = this.w,
      v = this.v;
    const { x, dx } = this.inputs(this.t, nt),
      r = this.net.forward(x, P, dx),
      Y = r.y,
      D = r.dy!;
    const gy = new Float64Array(P),
      gd = new Float64Array(P);
    const cR = 1 / P,
      cI = this.o.wI / nv,
      cC = this.o.wC / nt;
    let LR = 0,
      LI = 0,
      LC = 0;
    const f = new Float64Array(nv),
      df = new Float64Array(nv),
      R = new Float64Array(nv),
      af = new Float64Array(nv),
      ad = new Float64Array(nv);
    for (let i = 0; i < nt; i++) {
      const t = this.t[i],
        o = i * nv;
      let m0 = 0,
        m1 = 0,
        m2 = 0;
      for (let j = 0; j < nv; j++) {
        const q = this.compose(t, j, Y[o + j], D[o + j]);
        f[j] = q[0];
        df[j] = q[1];
        m0 += w * f[j];
        m1 += w * f[j] * v[j];
        m2 += w * f[j] * v[j] * v[j];
      }
      const n = Math.max(0.05, m0),
        u = m1 / n,
        th = Math.max(0.05, m2 / n - u * u);
      let gn = 0,
        gu = 0,
        gt = 0;
      for (let j = 0; j < nv; j++) {
        const M = this.maxwell(v[j], n, u, th),
          c = v[j] - u;
        R[j] = df[j] - (M - f[j]);
        LR += cR * R[j] * R[j];
        const g = 2 * cR * R[j];
        ad[j] = g;
        af[j] = g; // dL/d(df), dL/df (explicit part)
        gn += -g * (M / n);
        gu += -g * M * (c / th);
        gt += -g * M * ((c * c) / (2 * th * th) - 1 / (2 * th)); // through M[f]
      }
      // chain through n, u, theta to the three moments, and from them to f
      const g0 = gn - (gu * u) / n + gt * (-m2 / (n * n) + (2 * u * u) / n),
        g1 = gu / n - (2 * gt * u) / n,
        g2 = gt / n;
      let h0 = g0,
        h1 = g1,
        h2 = g2;
      if (conserve) {
        // each invariant is scaled by its norm on the velocity grid, so that the three terms and the residual are comparable
        const e0 = m0 - this.n0,
          e1 = m1 - this.n0 * this.u0,
          e2 = m2 - this.n0 * (this.th0 + this.u0 ** 2),
          [a0, a1, a2] = this.norms;
        LC += cC * (a0 * e0 * e0 + a1 * e1 * e1 + a2 * e2 * e2);
        h0 += 2 * cC * a0 * e0;
        h1 += 2 * cC * a1 * e1;
        h2 += 2 * cC * a2 * e2;
      }
      for (let j = 0; j < nv; j++) af[j] += w * (h0 + h1 * v[j] + h2 * v[j] * v[j]);
      if (i === 0 && !hard)
        for (let j = 0; j < nv; j++) {
          const e = f[j] - this.f0v[j];
          LI += cI * e * e;
          af[j] += 2 * cI * e;
        }
      const s = 1 - Math.exp(-t);
      for (let j = 0; j < nv; j++) {
        const g = this.env[j];
        if (hard) {
          gy[o + j] = g * (s * af[j] + (1 - s) * ad[j]);
          gd[o + j] = g * s * ad[j];
        } else {
          gy[o + j] = g * af[j];
          gd[o + j] = g * ad[j];
        }
      }
    }
    this.net.backward(gy, gd);
    this.opt.lr = this.o.lr * (this.iteration < 1500 ? 1 : Math.pow(0.5, (this.iteration - 1500) / 900));
    this.opt.step();
    this.iteration++;
    const L: PinnLoss = { residual: LR, initial: LI, conservation: LC, total: LR + LI + LC, error: NaN };
    if (this.iteration % 10 === 1) {
      L.error = this.error();
      this.history.push(L);
    }
    return L;
  }
  /** Relative L2 error against the exact solution over a fixed set of times. */
  error(): number {
    let a = 0,
      b = 0;
    for (const t of [0.15, 0.4, 0.8, 1.4, 2.2, 3.2, 4]) {
      const p = this.predict(t);
      for (let j = 0; j < this.o.nv; j++) {
        const e = this.exact(t, j);
        a += (p[j] - e) ** 2;
        b += e * e;
      }
    }
    return Math.sqrt(a / b);
  }
}

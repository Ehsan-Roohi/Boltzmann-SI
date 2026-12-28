import { Mlp } from './nn';
import { IsotropicBoltzmann } from './isotropic';

/**
 * A learned collision operator for the isotropic hard-sphere gas on an energy grid, compared with the exact
 * discrete operator and with the BGK relaxation model.
 *
 * State: s_i = (g_i - gM_i) / sqrt(gM_i), with g_i the share of molecules in energy bin i and gM the Maxwellian.
 * The network returns a correction to BGK in the same scaling: ds/dt = -nu0 s + N(s). A projection may then
 * remove what the network adds to the number of molecules and to their energy.
 */
export const OP = { N: 48, eMax: 12, nu0: 0.67 };
/** unit time: mean collision time in equilibrium at n = 1, kT/m = 1 */
export const D_UNIT = Math.sqrt(1 / (Math.SQRT2 * Math.PI * Math.sqrt(8 / Math.PI)));
export interface OperatorFile {
  net: { sizes: number[]; W: number[][]; b: number[][] };
  parameters: number;
  samples: number;
  states: number;
  testError: number;
  bgkError: number;
}

/** Relaxation of one initial state with the exact operator, the learned one and BGK, side by side. */
export class OperatorLab {
  readonly N = OP.N;
  readonly gM: Float64Array;
  readonly r: Float64Array;
  readonly e: Float64Array;
  readonly ex: IsotropicBoltzmann;
  private q: Float64Array;
  private fr: Float64Array;
  constructor(readonly net: Mlp | null) {
    this.ex = new IsotropicBoltzmann({ N: OP.N, eMax: OP.eMax, d: D_UNIT });
    this.q = new Float64Array(OP.N);
    this.fr = new Float64Array(OP.N);
    const b = this.ex;
    b.setFrom((v) => Math.exp((-v * v) / 2), 1, 1.5);
    this.gM = Float64Array.from(b.f, (f, i) => f * b.weight(i));
    this.r = this.gM.map(Math.sqrt);
    this.e = Float64Array.from({ length: OP.N }, (_, i) => (i + 0.5) * b.h);
  }
  /** shares per bin from a function of speed, normalised to n = 1 and mean energy 3/2 */
  state(fn: (v: number) => number): Float64Array {
    let c = 1;
    for (let k = 0; k < 14; k++) {
      this.ex.setFrom((v) => fn(v * c), 1);
      c *= Math.sqrt(this.ex.energy() / 1.5);
    }
    this.ex.setFrom((v) => fn(v * c), 1, 1.5);
    return Float64Array.from(this.ex.f, (f, i) => f * this.ex.weight(i));
  }
  exact(g: Float64Array, out: Float64Array): void {
    for (let i = 0; i < this.N; i++) this.fr[i] = g[i] / this.ex.weight(i);
    this.ex.operator(this.fr, this.q);
    for (let i = 0; i < this.N; i++) out[i] = this.q[i] * this.ex.weight(i);
  }
  bgk(g: Float64Array, out: Float64Array): void {
    for (let i = 0; i < this.N; i++) out[i] = -OP.nu0 * (g[i] - this.gM[i]);
  }
  learned(g: Float64Array, out: Float64Array, project: boolean): void {
    const N = this.N,
      s = new Float64Array(N);
    for (let i = 0; i < N; i++) s[i] = (g[i] - this.gM[i]) / this.r[i];
    const y = this.net!.forward(s, 1).y;
    for (let i = 0; i < N; i++) out[i] = (-OP.nu0 * s[i] + y[i]) * this.r[i];
    if (project) this.project(out);
  }
  /** Remove the number and the energy that an operator adds, along the Maxwellian. */
  project(q: Float64Array): void {
    let a = 0,
      b = 0,
      A = 0,
      B = 0,
      C = 0;
    for (let i = 0; i < this.N; i++) {
      const w = this.gM[i],
        e = this.e[i];
      a += q[i];
      b += q[i] * e;
      A += w;
      B += w * e;
      C += w * e * e;
    }
    const d = A * C - B * B,
      x = (a * C - b * B) / d,
      y = (b * A - a * B) / d;
    for (let i = 0; i < this.N; i++) q[i] -= this.gM[i] * (x + y * this.e[i]);
  }
  step(g: Float64Array, dt: number, how: 'exact' | 'bgk' | 'raw' | 'projected'): void {
    const N = this.N,
      F = (x: Float64Array, o: Float64Array) =>
        how === 'exact' ? this.exact(x, o) : how === 'bgk' ? this.bgk(x, o) : this.learned(x, o, how === 'projected'),
      a = new Float64Array(N),
      b = new Float64Array(N),
      t = new Float64Array(N);
    F(g, a);
    for (let i = 0; i < N; i++) t[i] = g[i] + 0.5 * dt * a[i];
    F(t, b);
    for (let i = 0; i < N; i++) {
      const x = g[i] + dt * b[i];
      g[i] = Math.max(0, x);
      // what cutting off at zero adds
      a[i] = g[i] - x;
    }
    if (how !== 'projected') return;
    // the projection takes that away as well, so that number and energy hold to round-off
    for (let i = 0; i < N; i++) t[i] = a[i];
    this.project(t);
    for (let i = 0; i < N; i++) g[i] += t[i] - a[i];
  }
  moments(g: Float64Array): { n: number; e: number; H: number } {
    let n = 0,
      e = 0,
      H = 0;
    for (let i = 0; i < this.N; i++) {
      n += g[i];
      e += g[i] * this.e[i];
      if (g[i] > 0) H += g[i] * Math.log(g[i] / this.gM[i]);
    }
    return { n, e, H };
  }
}
/** Random start states: one to three shells of random speed, width and weight, or two temperatures. */
export function randomState(rnd: () => number): (v: number) => number {
  const k = 1 + Math.floor(rnd() * 3),
    P = Array.from({ length: k }, () => [0.3 + 2.9 * rnd(), 0.22 + 0.75 * rnd(), 0.1 + rnd()]),
    hot = rnd() < 0.3,
    T1 = 0.25 + 0.6 * rnd(),
    T2 = 1.2 + 1.2 * rnd(),
    m = rnd();
  return hot
    ? (v) => (m * Math.exp((-v * v) / 2 / T1)) / T1 ** 1.5 + ((1 - m) * Math.exp((-v * v) / 2 / T2)) / T2 ** 1.5
    : (v) => P.reduce((s, [c, w, a]) => s + (a * Math.exp(-((v - c) ** 2) / 2 / w / w)) / (c * c + w * w) / w, 1e-12);
}

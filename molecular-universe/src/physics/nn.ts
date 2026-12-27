import { Rng } from './rng';

/**
 * A small fully connected tanh network with hand-written automatic differentiation.
 *
 * forward() carries, next to every value, its derivative with respect to one input (forward mode).
 * backward() returns the gradient of a scalar loss with respect to every weight (reverse mode), given
 * the adjoints of the outputs and of their input derivative. That is all a physics-informed network needs.
 */
export class Mlp {
  readonly sizes: number[];
  W: Float64Array[];
  b: Float64Array[];
  gW: Float64Array[];
  gb: Float64Array[];
  // activations kept for the backward pass and for display
  a: Float64Array[] = [];
  da: Float64Array[] = [];
  private P = 0;
  private withD = false;

  constructor(sizes: number[], rng = new Rng(1), outScale = 1) {
    this.sizes = sizes;
    this.W = [];
    this.b = [];
    for (let l = 0; l + 1 < sizes.length; l++) {
      const m = sizes[l],
        n = sizes[l + 1],
        s = Math.sqrt(2 / (m + n)) * (l + 2 === sizes.length ? outScale : 1);
      const w = new Float64Array(m * n);
      for (let k = 0; k < w.length; k++) w[k] = s * rng.normal();
      this.W.push(w);
      this.b.push(new Float64Array(n));
    }
    this.gW = this.W.map((w) => new Float64Array(w.length));
    this.gb = this.b.map((w) => new Float64Array(w.length));
  }
  get parameters(): number {
    return this.W.reduce((s, w) => s + w.length, 0) + this.b.reduce((s, w) => s + w.length, 0);
  }

  /** x: P rows of sizes[0]. dx (optional): derivative of the inputs with respect to the chosen variable. */
  forward(x: Float64Array, P: number, dx?: Float64Array): { y: Float64Array; dy: Float64Array | null } {
    const L = this.sizes.length;
    if (this.P !== P || this.a.length !== L) {
      this.a = this.sizes.map((n) => new Float64Array(n * P));
      this.da = this.sizes.map((n) => new Float64Array(n * P));
      this.P = P;
    }
    this.a[0].set(x);
    this.withD = !!dx;
    if (dx) this.da[0].set(dx);
    for (let l = 0; l + 1 < L; l++) {
      const m = this.sizes[l],
        n = this.sizes[l + 1],
        W = this.W[l],
        b = this.b[l],
        A = this.a[l],
        B = this.a[l + 1],
        dA = this.da[l],
        dB = this.da[l + 1],
        last = l + 2 === L;
      for (let p = 0; p < P; p++)
        for (let j = 0; j < n; j++) {
          let s = b[j],
            d = 0;
          const o = p * m,
            w = j * m;
          for (let i = 0; i < m; i++) s += W[w + i] * A[o + i];
          if (dx) for (let i = 0; i < m; i++) d += W[w + i] * dA[o + i];
          if (last) {
            B[p * n + j] = s;
            dB[p * n + j] = d;
          } else {
            const t = Math.tanh(s);
            B[p * n + j] = t;
            dB[p * n + j] = (1 - t * t) * d;
          }
        }
    }
    return { y: this.a[L - 1], dy: dx ? this.da[L - 1] : null };
  }

  /** Accumulate dLoss/dW given adjoints of y and (optionally) of dy. */
  backward(gy: Float64Array, gdy?: Float64Array | null): void {
    const L = this.sizes.length,
      P = this.P;
    for (const g of this.gW) g.fill(0);
    for (const g of this.gb) g.fill(0);
    let U = gy,
      V: Float64Array | null = this.withD && gdy ? gdy : null; // adjoints of activation and of its tangent
    for (let l = L - 2; l >= 0; l--) {
      const m = this.sizes[l],
        n = this.sizes[l + 1],
        W = this.W[l],
        G = this.gW[l],
        g = this.gb[l],
        A = this.a[l],
        B = this.a[l + 1],
        dA = this.da[l],
        dB = this.da[l + 1],
        last = l + 2 === L;
      const nU = new Float64Array(m * P),
        nV = V ? new Float64Array(m * P) : null;
      for (let p = 0; p < P; p++)
        for (let j = 0; j < n; j++) {
          const k = p * n + j;
          let us = U[k],
            vs = V ? V[k] : 0;
          if (!last) {
            // t = tanh(s), dt = (1 - t^2) d. Adjoint of s: ut (1-t^2) + vdt (-2 t (1-t^2) d) = ... ; adjoint of d: vdt (1 - t^2)
            const t = B[k],
              q = 1 - t * t;
            us = us * q - (V ? 2 * t * dB[k] * vs : 0);
            vs = vs * q;
          }
          g[j] += us;
          const o = p * m,
            w = j * m;
          for (let i = 0; i < m; i++) {
            G[w + i] += us * A[o + i];
            nU[o + i] += us * W[w + i];
          }
          if (V)
            for (let i = 0; i < m; i++) {
              G[w + i] += vs * dA[o + i];
              nV![o + i] += vs * W[w + i];
            }
        }
      U = nU;
      V = nV;
    }
  }
  toJSON() {
    return { sizes: this.sizes, W: this.W.map((w) => Array.from(w)), b: this.b.map((w) => Array.from(w)) };
  }
  static fromJSON(o: { sizes: number[]; W: number[][]; b: number[][] }): Mlp {
    const n = new Mlp(o.sizes);
    o.W.forEach((w, l) => n.W[l].set(w));
    o.b.forEach((w, l) => n.b[l].set(w));
    return n;
  }
}

/** The Adam optimizer (Kingma and Ba) for the weights of an MLP. */
export class Adam {
  t = 0;
  private m: Float64Array[];
  private v: Float64Array[];
  constructor(
    private net: Mlp,
    public lr = 1e-3,
    private b1 = 0.9,
    private b2 = 0.999,
  ) {
    const p = [...net.W, ...net.b];
    this.m = p.map((w) => new Float64Array(w.length));
    this.v = p.map((w) => new Float64Array(w.length));
  }
  step(): void {
    this.t++;
    const c1 = 1 - Math.pow(this.b1, this.t),
      c2 = 1 - Math.pow(this.b2, this.t);
    const p = [...this.net.W, ...this.net.b],
      g = [...this.net.gW, ...this.net.gb];
    for (let l = 0; l < p.length; l++) {
      const w = p[l],
        q = g[l],
        m = this.m[l],
        v = this.v[l];
      for (let k = 0; k < w.length; k++) {
        m[k] = this.b1 * m[k] + (1 - this.b1) * q[k];
        v[k] = this.b2 * v[k] + (1 - this.b2) * q[k] * q[k];
        w[k] -= (this.lr * (m[k] / c1)) / (Math.sqrt(v[k] / c2) + 1e-10);
      }
    }
  }
}

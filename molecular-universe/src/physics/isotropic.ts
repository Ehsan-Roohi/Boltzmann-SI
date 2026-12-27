/**
 * Deterministic Boltzmann equation for a uniform gas of hard spheres whose velocity distribution is
 * isotropic, f(v, t) = f(|v|, t).
 *
 * The five angular integrals of the collision operator can be done in closed form. With e = v^2/2,
 *
 *   Q(e1) = (8 pi^2 d^2 / v1) int int min(v1, v2, v3, v4) [ f(e3) f(e4) - f(e1) f(e2) ] de3 de4,
 *   e2 = e3 + e4 - e1.
 *
 * On a uniform energy grid e_i = (i + 1/2) h every collision maps grid points to grid points, so the
 * discrete operator conserves number and energy to round-off and has a discrete H-theorem.
 *
 * Units: the caller chooses them. n is the number density, d the diameter, velocities in any unit.
 */
export class IsotropicBoltzmann {
  readonly N: number;
  readonly h: number;
  /** speed at each node */
  readonly v: Float64Array;
  /** distribution function at the nodes */
  f: Float64Array;
  time = 0;
  /** collisions per molecule so far */
  collisionsPerMolecule = 0;
  private q: Float64Array;
  private c: number;
  private tmp: Float64Array[];
  loss: Float64Array;

  constructor(o: { N?: number; eMax: number; d: number }) {
    this.N = o.N ?? 96;
    this.h = o.eMax / this.N;
    this.v = new Float64Array(this.N);
    this.f = new Float64Array(this.N);
    this.q = new Float64Array(this.N);
    this.loss = new Float64Array(this.N);
    for (let i = 0; i < this.N; i++) this.v[i] = Math.sqrt(2 * (i + 0.5) * this.h);
    this.c = 8 * Math.PI * Math.PI * o.d * o.d;
    this.tmp = Array.from({ length: 4 }, () => new Float64Array(this.N));
  }
  /** number of molecules per unit volume in bin i */
  weight(i: number): number {
    return 4 * Math.PI * this.v[i] * this.h;
  }
  density(): number {
    let s = 0;
    for (let i = 0; i < this.N; i++) s += this.weight(i) * this.f[i];
    return s;
  }
  /** mean of e per molecule; equals 3/2 kT/m */
  energy(): number {
    let s = 0;
    for (let i = 0; i < this.N; i++) s += this.weight(i) * this.f[i] * (i + 0.5) * this.h;
    return s / this.density();
  }
  H(): number {
    let s = 0;
    for (let i = 0; i < this.N; i++) if (this.f[i] > 0) s += this.weight(i) * this.f[i] * Math.log(this.f[i]);
    return s;
  }
  /** fraction of molecules slower than c, for comparison with samples */
  cdf(c: number): number {
    const e = (c * c) / 2 / this.h;
    let s = 0;
    for (let i = 0; i < this.N; i++) {
      if (i + 1 <= e) s += this.weight(i) * this.f[i];
      else {
        s += Math.max(0, e - i) * this.weight(i) * this.f[i];
        break;
      }
    }
    return s / this.density();
  }

  /** Q(f,f) at the nodes. */
  operator(f: Float64Array, q: Float64Array): void {
    const N = this.N,
      v = this.v,
      c = this.c * this.h * this.h,
      L = this.loss;
    q.fill(0);
    L.fill(0);
    // loop over unordered pairs (3,4) and all partners 1; each quadruple is visited once per ordered role
    for (let a = 0; a < N; a++) {
      const fa = f[a],
        va = v[a];
      for (let b = a; b < N; b++) {
        const sum = a + b,
          w = a === b ? 1 : 2,
          gain = fa * f[b];
        // e1 + e2 = e3 + e4 with all four on the grid
        const lo = Math.max(0, sum - N + 1),
          hi = Math.min(N - 1, sum);
        for (let i = lo; i <= hi; i++) {
          const j = sum - i,
            m = Math.min(va, i < j ? v[i] : v[j]); // va <= vb
          q[i] += (w * m * (gain - f[i] * f[j]) * c) / v[i];
          L[i] += (w * m * f[j] * c) / v[i];
        }
      }
    }
  }

  /** Advance with fourth-order Runge-Kutta. */
  step(dt: number): void {
    const { N, f, tmp } = this,
      [k1, k2, k3, k4] = tmp,
      s = this.q;
    this.operator(f, k1);
    let nu = 0,
      n = 0;
    for (let i = 0; i < N; i++) {
      const w = this.weight(i) * f[i];
      nu += w * this.loss[i];
      n += w;
    }
    this.collisionsPerMolecule += (nu / n) * dt;
    for (let i = 0; i < N; i++) s[i] = f[i] + 0.5 * dt * k1[i];
    this.operator(s, k2);
    for (let i = 0; i < N; i++) s[i] = f[i] + 0.5 * dt * k2[i];
    this.operator(s, k3);
    for (let i = 0; i < N; i++) s[i] = f[i] + dt * k3[i];
    this.operator(s, k4);
    for (let i = 0; i < N; i++) f[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
    this.time += dt;
  }

  /** Fill from a function of speed, then set density n and mean energy e exactly by a two-parameter correction. */
  setFrom(fn: (v: number) => number, n: number, e?: number): void {
    for (let i = 0; i < this.N; i++) this.f[i] = fn(this.v[i]);
    this.normalise(n, e);
    this.time = 0;
    this.collisionsPerMolecule = 0;
  }
  /** All molecules at one speed c. */
  setMono(c: number, n: number): void {
    this.f.fill(0);
    const x = (c * c) / 2 / this.h - 0.5,
      i = Math.floor(x),
      t = x - i;
    this.f[i] = ((1 - t) * n) / this.weight(i);
    this.f[i + 1] = (t * n) / this.weight(i + 1); // exact in number and energy
    this.time = 0;
    this.collisionsPerMolecule = 0;
  }
  normalise(n: number, e?: number): void {
    let s = n / this.density();
    for (let i = 0; i < this.N; i++) this.f[i] *= s;
    if (e !== undefined) {
      const N = this.N;
      let A = 0,
        B = 0,
        C = 0;
      for (let i = 0; i < N; i++) {
        const w = this.weight(i) * this.f[i],
          x = (i + 0.5) * this.h;
        A += w;
        B += w * x;
        C += w * x * x;
      }
      const det = A * C - B * B,
        b = (A * e * n - B * n) / det,
        a = (n - b * B) / A;
      for (let i = 0; i < N; i++) this.f[i] *= a + b * (i + 0.5) * this.h;
    }
    s = 1;
  }
  /** Speed density F(c) at node i, normalised to one molecule. */
  speedPdf(i: number, n: number): number {
    return (4 * Math.PI * this.v[i] * this.v[i] * this.f[i]) / n;
  }
}

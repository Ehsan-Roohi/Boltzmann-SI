/**
 * Fast spectral evaluation of the FULL Boltzmann collision operator Q(f,f) for isotropic scattering
 * with sigma_T c_r = K c_r^p (hard spheres p = 1, VHS 0 < p < 1, Maxwell molecules p = 0).
 *
 * f is a trigonometric polynomial on [-Lv, Lv)^3. Writing the gain term in the relative-velocity frame,
 *   Q+(v) = int_0^R rho^2 (K rho^p / 4 pi) int_S2 int_S2 f(v - rho (g - s)/2) f(v - rho (g + s)/2) ds dg drho,
 * the integral over g becomes a sinc filter in Fourier space and only the radial and one spherical
 * integral are done by quadrature (Mouhot & Pareschi 2006; Gamba, Haack, Hauck & Hu 2017).
 * Cost: one complex FFT per (rho, s) pair, since both shifted copies of f are real.
 */

/** In-place complex FFT of size N^3 (N a power of two), split arrays. */
export class Fft3 {
  readonly N: number;
  private cos: Float64Array;
  private sin: Float64Array;
  private rev: Int32Array;
  private tr: Float64Array;
  private ti: Float64Array;
  constructor(N: number) {
    this.N = N;
    const L = Math.log2(N);
    if (!Number.isInteger(L)) throw new Error('Fft3: size must be a power of two');
    this.cos = new Float64Array(N / 2);
    this.sin = new Float64Array(N / 2);
    this.rev = new Int32Array(N);
    for (let k = 0; k < N / 2; k++) {
      this.cos[k] = Math.cos((2 * Math.PI * k) / N);
      this.sin[k] = Math.sin((2 * Math.PI * k) / N);
    }
    for (let i = 0; i < N; i++) {
      let r = 0;
      for (let b = 0; b < L; b++) if (i & (1 << b)) r |= 1 << (L - 1 - b);
      this.rev[i] = r;
    }
    this.tr = new Float64Array(N);
    this.ti = new Float64Array(N);
  }
  private line(re: Float64Array, im: Float64Array, o: number, st: number, inv: boolean): void {
    const { N, rev, tr, ti, cos, sin } = this;
    for (let i = 0; i < N; i++) {
      const k = o + rev[i] * st;
      tr[i] = re[k];
      ti[i] = im[k];
    }
    for (let h = 1, step = N / 2; h < N; h *= 2, step >>= 1) {
      for (let a = 0; a < N; a += 2 * h) {
        for (let k = 0, q = 0; k < h; k++, q += step) {
          const c = cos[q],
            s = inv ? sin[q] : -sin[q],
            i = a + k,
            j = i + h;
          const xr = tr[j] * c - ti[j] * s,
            xi = tr[j] * s + ti[j] * c;
          tr[j] = tr[i] - xr;
          ti[j] = ti[i] - xi;
          tr[i] += xr;
          ti[i] += xi;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const k = o + i * st;
      re[k] = tr[i];
      im[k] = ti[i];
    }
  }
  /** Forward transform is unnormalised; the inverse is unnormalised as well. */
  run(re: Float64Array, im: Float64Array, inv: boolean): void {
    const N = this.N,
      N2 = N * N;
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) this.line(re, im, (a * N + b) * N, 1, inv);
    for (let a = 0; a < N; a++) for (let c = 0; c < N; c++) this.line(re, im, a * N2 + c, N, inv);
    for (let b = 0; b < N; b++) for (let c = 0; c < N; c++) this.line(re, im, b * N + c, N2, inv);
  }
}

/** Lebedev points on the unit sphere, one of each antipodal pair; weights sum to one. */
export function lebedevHalf(order: 26 | 38 | 50): { p: number[][]; w: number[] } {
  const p: number[][] = [],
    w: number[] = [];
  const push = (v: number[], wt: number) => {
    // keep a single representative of +-v
    const s = v[0] !== 0 ? Math.sign(v[0]) : v[1] !== 0 ? Math.sign(v[1]) : Math.sign(v[2]);
    if (s > 0) {
      p.push(v);
      w.push(2 * wt);
    }
  };
  const S = [1, -1],
    q = Math.SQRT1_2,
    t = 1 / Math.sqrt(3);
  const oct = (a: number) => {
    for (const s of S) {
      push([s, 0, 0], a);
      push([0, s, 0], a);
      push([0, 0, s], a);
    }
  };
  const edge = (a: number) => {
    for (const s of S)
      for (const r of S) {
        push([s * q, r * q, 0], a);
        push([s * q, 0, r * q], a);
        push([0, s * q, r * q], a);
      }
  };
  const corner = (a: number) => {
    for (const s of S) for (const r of S) for (const u of S) push([s * t, r * t, u * t], a);
  };
  if (order === 26) {
    oct(1 / 21);
    edge(4 / 105);
    corner(9 / 280);
  } else if (order === 38) {
    oct(1 / 105);
    corner(9 / 280);
    const a = 0.4597008433809831,
      b = 0.8880738339771153,
      c = 1 / 35;
    for (const s of S)
      for (const r of S) {
        push([s * a, r * b, 0], c);
        push([s * b, r * a, 0], c);
        push([s * a, 0, r * b], c);
        push([s * b, 0, r * a], c);
        push([0, s * a, r * b], c);
        push([0, s * b, r * a], c);
      }
  } else {
    oct(4 / 315);
    edge(64 / 2835);
    corner(27 / 1280);
    const l = 0.3015113445777636,
      m = 0.9045340337332909,
      c = 14641 / 725760;
    for (const s of S)
      for (const r of S)
        for (const u of S) {
          push([s * l, r * l, u * m], c);
          push([s * l, r * m, u * l], c);
          push([s * m, r * l, u * l], c);
        }
  }
  return { p, w };
}

import { gaussLegendre } from './special';

/** Product rule on the half sphere: Gauss-Legendre in cos(theta) about the x axis, equal steps in azimuth. nt must be even. */
export function productHalf(nt: number, np: number): { p: number[][]; w: number[] } {
  const g = gaussLegendre(nt, -1, 1),
    p: number[][] = [],
    w: number[] = [];
  for (let i = nt / 2; i < nt; i++)
    for (let j = 0; j < np; j++) {
      const c = g.x[i],
        s = Math.sqrt(1 - c * c),
        a = (2 * Math.PI * (j + 0.25)) / np;
      p.push([c, s * Math.cos(a), s * Math.sin(a)]);
      w.push(g.w[i] / np);
    }
  return { p, w };
}

/** Collision operator on a fixed velocity grid, with its loss frequency and a projection that restores the invariants. */
export class BoltzmannOperator {
  readonly N: number;
  readonly L: number;
  readonly R: number;
  readonly dv: number;
  readonly v: Float64Array; // one-dimensional node positions
  private fft: Fft3;
  private kx: Float64Array;
  private lossG: Float64Array;
  private gainG: Float64Array[];
  private rho: Float64Array;
  private sph: { p: number[][]; w: number[] };
  private fr: Float64Array;
  private fi: Float64Array;
  private ar: Float64Array;
  private ai: Float64Array;
  private pr: Float64Array;
  private pi: Float64Array;
  private qr: Float64Array;
  private qi: Float64Array;
  /** last evaluated parts, for display */
  gain: Float64Array;
  freq: Float64Array;

  /** N per axis, half-width L of the velocity cube, K and p of sigma_T c_r = K c_r^p. */
  constructor(o: {
    N: number;
    L: number;
    K: number;
    p: number;
    R?: number;
    nr?: number;
    sphere?: 26 | 38 | 50 | [number, number];
  }) {
    const N = (this.N = o.N),
      n3 = N * N * N;
    this.L = o.L;
    this.dv = (2 * o.L) / N;
    this.R = o.R ?? (4 / (3 + Math.SQRT2)) * o.L; // support radius S = 2L/(3+sqrt2), R = 2S
    this.fft = new Fft3(N);
    this.sph = Array.isArray(o.sphere) ? productHalf(o.sphere[0], o.sphere[1]) : lebedevHalf(o.sphere ?? 38);
    this.v = new Float64Array(N);
    this.kx = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      this.v[i] = -o.L + (i + 0.5) * this.dv;
      this.kx[i] = i < N / 2 ? i : i - N;
    }
    const nr = o.nr ?? Math.max(8, N >> 1),
      gl = gaussLegendre(nr, 0, this.R);
    this.rho = gl.x;
    const sinc = (x: number) => (Math.abs(x) < 1e-8 ? 1 : Math.sin(x) / x);
    this.lossG = new Float64Array(n3);
    this.gainG = Array.from({ length: nr }, () => new Float64Array(n3));
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          const q = Math.sqrt(this.kx[a] ** 2 + this.kx[b] ** 2 + this.kx[c] ** 2);
          let s = 0;
          for (let r = 0; r < nr; r++) {
            const x = gl.x[r],
              w = gl.w[r] * o.K * Math.pow(x, o.p) * x * x * 4 * Math.PI;
            s += w * sinc((Math.PI * x * q) / o.L);
            this.gainG[r][k] = w * sinc((Math.PI * x * q) / (2 * o.L));
          }
          this.lossG[k] = s;
        }
    const A = () => new Float64Array(n3);
    this.fr = A();
    this.fi = A();
    this.ar = A();
    this.ai = A();
    this.pr = A();
    this.pi = A();
    this.qr = A();
    this.qi = A();
    this.gain = A();
    this.freq = A();
  }

  /** Q(f,f). When conserve is true the five collision invariants are restored by projection. */
  apply(f: Float64Array, out: Float64Array, conserve = true): void {
    const { N, fft, fr, fi, ar, ai, pr, pi, qr, qi, kx } = this,
      n3 = N * N * N,
      inv = 1 / n3;
    fr.set(f);
    fi.fill(0);
    fft.run(fr, fi, false);
    for (let k = 0; k < n3; k++) {
      fr[k] *= inv;
      fi[k] *= inv;
    }
    // loss frequency nu(v) = int sigma_T c_r f(v*) dv*
    for (let k = 0; k < n3; k++) {
      ar[k] = fr[k] * this.lossG[k];
      ai[k] = fi[k] * this.lossG[k];
    }
    fft.run(ar, ai, true);
    this.freq.set(ar);
    qr.fill(0);
    qi.fill(0);
    const S = this.sph,
      half = N / 2;
    const cx = new Float64Array(N),
      sx = new Float64Array(N),
      cy = new Float64Array(N),
      sy = new Float64Array(N),
      cz = new Float64Array(N),
      sz = new Float64Array(N);
    for (let r = 0; r < this.rho.length; r++) {
      pr.fill(0);
      const h = (Math.PI * this.rho[r]) / (2 * this.L);
      for (let q = 0; q < S.p.length; q++) {
        const [u, v, w] = S.p[q];
        for (let i = 0; i < N; i++) {
          // the unmatched Nyquist mode is shifted by zero so that shifted copies stay real
          const m = i === half ? 0 : kx[i];
          cx[i] = Math.cos(h * m * u);
          sx[i] = Math.sin(h * m * u);
          cy[i] = Math.cos(h * m * v);
          sy[i] = Math.sin(h * m * v);
          cz[i] = Math.cos(h * m * w);
          sz[i] = Math.sin(h * m * w);
        }
        for (let a = 0, k = 0; a < N; a++)
          for (let b = 0; b < N; b++) {
            const c1 = cx[a] * cy[b] - sx[a] * sy[b],
              s1 = sx[a] * cy[b] + cx[a] * sy[b];
            for (let c = 0; c < N; c++, k++) {
              const C = c1 * cz[c] - s1 * sz[c],
                D = s1 * cz[c] + c1 * sz[c];
              // e^{it} + i e^{-it} = (1 + i)(cos t + sin t): the real part of the inverse transform is
              // f(v + rho s/2) and the imaginary part is f(v - rho s/2)
              const e = C + D,
                x = fr[k],
                y = fi[k];
              ar[k] = (x - y) * e;
              ai[k] = (x + y) * e;
            }
          }
        fft.run(ar, ai, true);
        const wt = S.w[q];
        for (let k = 0; k < n3; k++) pr[k] += wt * ar[k] * ai[k];
      }
      pi.fill(0);
      fft.run(pr, pi, false);
      const G = this.gainG[r];
      for (let k = 0; k < n3; k++) {
        qr[k] += pr[k] * G[k];
        qi[k] += pi[k] * G[k];
      }
    }
    fft.run(qr, qi, true);
    for (let k = 0; k < n3; k++) {
      this.gain[k] = qr[k] * inv;
      out[k] = this.gain[k] - this.freq[k] * f[k];
    }
    if (conserve) this.project(f, out);
  }

  /** Subtract f (a + b.v + c v^2) so that mass, momentum and energy of Q vanish to round-off. */
  project(f: Float64Array, q: Float64Array): void {
    const { N, v } = this;
    const A = Array.from({ length: 5 }, () => new Float64Array(6));
    const phi = [1, 0, 0, 0, 0];
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          phi[1] = v[a];
          phi[2] = v[b];
          phi[3] = v[c];
          phi[4] = v[a] * v[a] + v[b] * v[b] + v[c] * v[c];
          const w = Math.abs(f[k]);
          for (let i = 0; i < 5; i++) {
            for (let j = i; j < 5; j++) A[i][j] += w * phi[i] * phi[j];
            A[i][5] += q[k] * phi[i];
          }
        }
    for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    const x = solve5(A);
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          q[k] -=
            Math.abs(f[k]) *
            (x[0] + x[1] * v[a] + x[2] * v[b] + x[3] * v[c] + x[4] * (v[a] * v[a] + v[b] * v[b] + v[c] * v[c]));
        }
  }

  moments(f: Float64Array): { n: number; u: number[]; T: number; H: number; m4: number } {
    const { N, v } = this,
      d3 = this.dv ** 3;
    let n = 0,
      x = 0,
      y = 0,
      z = 0,
      e = 0,
      H = 0;
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          const g = f[k];
          n += g;
          x += g * v[a];
          y += g * v[b];
          z += g * v[c];
          e += g * (v[a] ** 2 + v[b] ** 2 + v[c] ** 2);
          if (g > 0) H += g * Math.log(g);
        }
    const u = [x / n, y / n, z / n];
    let m4 = 0;
    for (let a = 0, k = 0; a < N; a++)
      for (let b = 0; b < N; b++)
        for (let c = 0; c < N; c++, k++) {
          const q = (v[a] - u[0]) ** 2 + (v[b] - u[1]) ** 2 + (v[c] - u[2]) ** 2;
          m4 += f[k] * q * q;
        }
    return { n: n * d3, u, T: (e / n - u[0] ** 2 - u[1] ** 2 - u[2] ** 2) / 3, H: H * d3, m4: m4 / n };
  }
}

function solve5(A: Float64Array[]): number[] {
  const m = 5;
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = c + 1; r < m; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= m; k++) A[r][k] -= f * A[c][k];
    }
  }
  const x = [0, 0, 0, 0, 0];
  for (let r = m - 1; r >= 0; r--) {
    let s = A[r][m];
    for (let k = r + 1; k < m; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

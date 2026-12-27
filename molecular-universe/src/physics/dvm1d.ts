import { gaussLegendre } from './special';

/**
 * Deterministic discrete-velocity solution of a kinetic MODEL equation (BGK or Shakhov) for steady
 * plane Couette flow with heat transfer between two parallel walls. It is not the full Boltzmann
 * collision operator, and the interface says so wherever the curve is drawn.
 *
 * Dimensionless: length L (gap), velocity v0 = sqrt(2 R T0), density n0 (mean), temperature T0,
 * stress rho0 v0^2, heat flux rho0 v0^3. The rarefaction parameter is delta = p0 L/(mu0 v0).
 *
 * The velocity components x and z are integrated out analytically. The five remaining unknowns are
 *   g = int f,  h = int vx f,  a = int vx^2 f,  b = int vz^2 f,  k = int vx (vx^2 + vz^2) f   over (vx, vz)
 * as functions of y and vy. Each is transported along characteristics with a source that varies
 * linearly across a cell, and the macroscopic fields are iterated with Anderson acceleration.
 */
export interface Dvm1dOptions {
  delta: number;
  omega?: number; // viscosity index
  Pr?: number; // 1 = BGK, 2/3 = Shakhov
  wall0: { T: number; U: number; alpha?: number };
  wall1: { T: number; U: number; alpha?: number };
  ny?: number;
  nv?: number;
  tol?: number;
  maxIter?: number;
}
export interface Dvm1dResult {
  y: Float64Array;
  n: Float64Array;
  u: Float64Array;
  T: Float64Array;
  pxy: Float64Array;
  qy: Float64Array;
  qx: Float64Array;
  pyy: Float64Array;
  iterations: number;
  residual: number;
  vy: Float64Array;
  wv: Float64Array;
  g: Float64Array; // reduced distribution g[j*nv2 + i]
  h: Float64Array;
}

/** (7-2w)(5-2w) / (15 sqrt(pi) Kn): rarefaction parameter for the VHS mean free path at the reference state. */
export const deltaFromKn = (Kn: number, omega: number) =>
  ((7 - 2 * omega) * (5 - 2 * omega)) / (15 * Math.sqrt(Math.PI) * Kn);
/** Inverse of deltaFromKn. */
export const knFromDelta = (delta: number, omega: number) =>
  ((7 - 2 * omega) * (5 - 2 * omega)) / (15 * Math.sqrt(Math.PI) * delta);

const NF = 5;

/** Steady flow between two plates (Couette, heat transfer or both) for the BGK or Shakhov model. */
export function solveCouette(o: Dvm1dOptions): Dvm1dResult {
  const ny = o.ny ?? 101,
    nh = o.nv ?? 36,
    nv = 2 * nh;
  const om = o.omega ?? 0.5,
    Pr = o.Pr ?? 2 / 3;
  const Tm = Math.max(o.wall0.T, o.wall1.T),
    tol = o.tol ?? 1e-8,
    maxIter = o.maxIter ?? 4000;
  // wall-normal velocity: Gauss nodes in s, v = vmax s^2, which clusters points at small |v|
  const vmax = 5 * Math.sqrt(Tm + (0.35 * (o.wall0.U - o.wall1.U) ** 2) / 4);
  const gl = gaussLegendre(nh, 0, 1);
  const vy = new Float64Array(nv),
    wv = new Float64Array(nv);
  for (let i = 0; i < nh; i++) {
    const s = gl.x[i],
      v = vmax * s * s,
      w = gl.w[i] * 2 * vmax * s;
    vy[nh + i] = v;
    wv[nh + i] = w;
    vy[nh - 1 - i] = -v;
    wv[nh - 1 - i] = w;
  }
  // nodes clustered at the walls, where the Knudsen layers are
  const y = new Float64Array(ny);
  for (let j = 0; j < ny; j++) {
    const s = j / (ny - 1);
    y[j] = s - (0.75 * Math.sin(2 * Math.PI * s)) / (2 * Math.PI);
  }

  const F = Array.from({ length: NF }, () => new Float64Array(ny * nv));
  const S = Array.from({ length: NF }, () => new Float64Array(ny * nv));
  const n = new Float64Array(ny).fill(1),
    u = new Float64Array(ny),
    T = new Float64Array(ny),
    qx = new Float64Array(ny),
    qy = new Float64Array(ny);
  const pxy = new Float64Array(ny),
    pyy = new Float64Array(ny);
  for (let j = 0; j < ny; j++) {
    const s = 0.5 + (y[j] - 0.5) * Math.min(1, o.delta / (o.delta + 2));
    u[j] = o.wall0.U + (o.wall1.U - o.wall0.U) * s;
    T[j] = o.wall0.T + (o.wall1.T - o.wall0.T) * s;
    n[j] = 1 / T[j];
  }

  const src = () => {
    for (let j = 0; j < ny; j++) {
      const nn = n[j],
        U = u[j],
        TT = T[j],
        A = ((8 / 5) * (1 - Pr)) / (nn * TT * TT),
        c0 = nn / Math.sqrt(Math.PI * TT);
      for (let i = 0; i < nv; i++) {
        const v = vy[i],
          w = (v * v) / TT,
          G = c0 * Math.exp(-w),
          k = j * nv + i;
        const ay = A * qy[j] * v;
        const Sg = G * (1 + ay * (w - 1.5));
        const C1 = G * A * qx[j] * 0.5 * TT * (w - 0.5);
        const R2 = G * TT * (1 + ay * (w - 0.5));
        const C3 = G * A * qx[j] * TT * TT * (w + 0.5);
        S[0][k] = Sg;
        S[1][k] = U * Sg + C1;
        S[2][k] = U * U * Sg + 2 * U * C1 + 0.5 * R2;
        S[3][k] = 0.5 * R2;
        S[4][k] = U * U * U * Sg + 3 * U * U * C1 + 2 * U * R2 + C3;
      }
    }
  };
  const wallValue = (f: number, v: number, w: { T: number; U: number }) => {
    const e = Math.exp((-v * v) / w.T) / Math.sqrt(Math.PI * w.T);
    return f === 0
      ? e
      : f === 1
        ? w.U * e
        : f === 2
          ? (w.U * w.U + 0.5 * w.T) * e
          : f === 3
            ? 0.5 * w.T * e
            : (w.U ** 3 + 2 * w.U * w.T) * e;
  };
  const nuAt = (j: number) => o.delta * n[j] * Math.pow(T[j], 1 - om);

  const sweep = () => {
    src();
    const e0 = o.wall0.alpha ?? 1,
      e1 = o.wall1.alpha ?? 1;
    // incoming at the lower wall from the previous outgoing values
    let out0 = 0,
      out1 = 0;
    const last = (ny - 1) * nv;
    let in0 = 0,
      in1 = 0;
    for (let i = 0; i < nh; i++) {
      out0 -= wv[i] * vy[i] * F[0][i];
      in0 += wv[nh + i] * vy[nh + i] * wallValue(0, vy[nh + i], o.wall0);
    }
    for (let i = 0; i < nh; i++) {
      out1 += wv[nh + i] * vy[nh + i] * F[0][last + nh + i];
      in1 -= wv[i] * vy[i] * wallValue(0, vy[i], o.wall1);
    }
    const n0 = out0 / in0,
      n1 = out1 / in1;
    for (let f = 0; f < NF; f++) {
      const X = F[f];
      for (let i = 0; i < nh; i++) {
        X[nh + i] = e0 * n0 * wallValue(f, vy[nh + i], o.wall0) + (1 - e0) * X[nh - 1 - i];
        X[last + i] = e1 * n1 * wallValue(f, vy[i], o.wall1) + (1 - e1) * X[last + nv - 1 - i];
      }
    }
    for (let j = 0; j < ny - 1; j++) {
      const nb = 0.5 * (nuAt(j) + nuAt(j + 1)) * (y[j + 1] - y[j]);
      for (let i = nh; i < nv; i++) {
        const t = nb / vy[i],
          e = Math.exp(-t),
          q = t > 1e-4 ? (1 - e) / t : 1 - t / 2 + (t * t) / 6,
          a = q - e,
          b = 1 - q,
          k = j * nv + i;
        for (let f = 0; f < NF; f++) F[f][k + nv] = F[f][k] * e + S[f][k] * a + S[f][k + nv] * b;
      }
    }
    for (let j = ny - 1; j > 0; j--) {
      const nb = 0.5 * (nuAt(j) + nuAt(j - 1)) * (y[j] - y[j - 1]);
      for (let i = 0; i < nh; i++) {
        const t = -nb / vy[i],
          e = Math.exp(-t),
          q = t > 1e-4 ? (1 - e) / t : 1 - t / 2 + (t * t) / 6,
          a = q - e,
          b = 1 - q,
          k = j * nv + i;
        for (let f = 0; f < NF; f++) F[f][k - nv] = F[f][k] * e + S[f][k] * a + S[f][k - nv] * b;
      }
    }
  };
  // state vector for the acceleration: n, u, T, qx, qy at every node
  const N = 5 * ny;
  const pack = () => {
    const z = new Float64Array(N);
    z.set(n, 0);
    z.set(u, ny);
    z.set(T, 2 * ny);
    z.set(qx, 3 * ny);
    z.set(qy, 4 * ny);
    return z;
  };
  const unpack = (z: Float64Array) => {
    for (let j = 0; j < ny; j++) {
      n[j] = z[j];
      u[j] = z[ny + j];
      T[j] = z[2 * ny + j];
      qx[j] = z[3 * ny + j];
      qy[j] = z[4 * ny + j];
    }
  };
  const moments = () => {
    let mass = 0;
    for (let j = 0; j < ny; j++) {
      let m0 = 0,
        m1 = 0,
        en = 0,
        sxy = 0,
        syy = 0,
        q1 = 0,
        q2 = 0;
      const o0 = j * nv;
      for (let i = 0; i < nv; i++) {
        const k = o0 + i,
          v = vy[i],
          w = wv[i],
          g = F[0][k],
          h = F[1][k],
          r = F[2][k] + F[3][k];
        m0 += w * g;
        m1 += w * h;
        en += w * (v * v * g + r);
        sxy += w * v * h;
        syy += w * v * v * g;
      }
      const U = m1 / m0;
      n[j] = m0;
      u[j] = U;
      T[j] = (2 / 3) * (en / m0 - U * U);
      for (let i = 0; i < nv; i++) {
        const k = o0 + i,
          v = vy[i],
          w = wv[i],
          g = F[0][k],
          h = F[1][k],
          a = F[2][k],
          b = F[3][k],
          c = F[4][k];
        const cx = h - U * g; // int c_x f
        const cxx = a - 2 * U * h + U * U * g; // int c_x^2 f
        q2 += w * v * (v * v * g + cxx + b);
        // int c_x (c_x^2 + v_z^2) f = k - U(vx^2+vz^2) - 2U c_x vx ... expanded about U
        q1 += w * (v * v * cx + (c - U * (a + b) - 2 * U * cxx - U * U * cx));
      }
      pxy[j] = sxy;
      pyy[j] = syy;
      qx[j] = 0.5 * q1;
      qy[j] = 0.5 * q2;
      if (j > 0) mass += 0.5 * (n[j] + n[j - 1]) * (y[j] - y[j - 1]);
    }
    return mass;
  };
  const scale = (f: number) => {
    for (const X of F) for (let k = 0; k < X.length; k++) X[k] *= f;
  };

  // initial distribution: local Maxwellian
  src();
  for (let f = 0; f < NF; f++) F[f].set(S[f]);
  scale(1 / moments());
  moments();

  const M = 6;
  const dX: Float64Array[] = [],
    dG: Float64Array[] = [];
  let x0 = pack(),
    xPrev: Float64Array | null = null,
    gPrev: Float64Array | null = null,
    it = 0,
    res = 1;
  for (; it < maxIter; it++) {
    sweep();
    scale(1 / moments());
    moments();
    const gx = pack(); // G(x)
    const r = new Float64Array(N);
    let rn = 0;
    for (let k = 0; k < N; k++) {
      r[k] = gx[k] - x0[k];
      rn = Math.max(rn, Math.abs(r[k]));
    }
    res = rn;
    if (rn < tol) break;
    let next = gx;
    if (xPrev && gPrev) {
      const a = new Float64Array(N),
        b = new Float64Array(N);
      for (let k = 0; k < N; k++) {
        b[k] = gx[k] - gPrev[k];
        a[k] = b[k] - (x0[k] - xPrev[k]);
      }
      dX.push(a);
      dG.push(b);
      if (dX.length > M) {
        dX.shift();
        dG.shift();
      }
      const m = dX.length,
        H = Array.from({ length: m }, () => new Float64Array(m + 1));
      for (let p = 0; p < m; p++) {
        for (let q = 0; q < m; q++) {
          let s = 0;
          for (let k = 0; k < N; k++) s += dX[p][k] * dX[q][k];
          H[p][q] = s;
        }
        let s = 0;
        for (let k = 0; k < N; k++) s += dX[p][k] * r[k];
        H[p][m] = s;
        H[p][p] *= 1 + 1e-10;
      }
      const c = solveDense(H, m);
      if (c) {
        next = gx.slice();
        for (let p = 0; p < m; p++) for (let k = 0; k < N; k++) next[k] -= c[p] * dG[p][k];
      }
      let ok = true;
      for (let j = 0; j < ny; j++) if (!(next[j] > 0.02 && next[2 * ny + j] > 0.02)) ok = false;
      if (!ok) {
        next = gx;
        dX.length = 0;
        dG.length = 0;
      }
    }
    xPrev = x0;
    gPrev = gx;
    x0 = next;
    unpack(next);
  }
  return { y, n, u, T, pxy, qy, qx, pyy, iterations: it, residual: res, vy, wv, g: F[0], h: F[1] };
}

/** Gaussian elimination with partial pivoting on an m x (m+1) system. */
export function solveDense(H: Float64Array[], m: number): Float64Array | null {
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(H[r][c]) > Math.abs(H[p][c])) p = r;
    if (Math.abs(H[p][c]) < 1e-300) return null;
    [H[c], H[p]] = [H[p], H[c]];
    for (let r = c + 1; r < m; r++) {
      const f = H[r][c] / H[c][c];
      for (let k = c; k <= m; k++) H[r][k] -= f * H[c][k];
    }
  }
  const x = new Float64Array(m);
  for (let r = m - 1; r >= 0; r--) {
    let s = H[r][m];
    for (let k = r + 1; k < m; k++) s -= H[r][k] * x[k];
    x[r] = s / H[r][r];
  }
  return x;
}

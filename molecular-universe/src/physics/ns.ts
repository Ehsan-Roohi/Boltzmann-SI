/**
 * Navier-Stokes solutions used for comparison, for a monatomic gas with mu ~ T^omega and Pr = 2/3.
 * Units as in dvm1d.ts: length L, velocity v0 = sqrt(2 R T0), density n0, temperature T0, stress rho0 v0^2.
 */
export type SlipModel = 'none' | 'maxwell' | 'kinetic';
/** Slip and jump coefficients in units of mu v_th / p for full accommodation. */
export const SLIP = {
  none: { u: 0, T: 0 },
  /** Maxwell (1879) and Smoluchowski (1898), monatomic gas: sqrt(pi)/2 and 1.875 sqrt(pi)/2 */
  maxwell: { u: Math.sqrt(Math.PI) / 2, T: (1.875 * Math.sqrt(Math.PI)) / 2 },
  /** Linearised Boltzmann equation, hard spheres: k0 = -1.2540, d1 = 2.4001, gamma1 = 1.270042 (Sone 2007) */
  kinetic: { u: 1.254 / 1.270042, T: 2.4001 / 1.270042 },
};

export interface NsCouette {
  y: Float64Array;
  u: Float64Array;
  T: Float64Array;
  n: Float64Array;
  pxy: number;
  qy: Float64Array;
  p: number;
  /** gas values at the walls: slip velocity and jump temperature */
  us: [number, number];
  Ts: [number, number];
}

/** Compressible plane Couette flow with heat transfer: an exact quadratic in eta = int dy / T^omega. */
export function nsCouette(
  delta: number,
  omega: number,
  w0: { T: number; U: number; alpha?: number },
  w1: { T: number; U: number; alpha?: number },
  slip: SlipModel = 'maxwell',
  m = 121,
): NsCouette {
  const c = SLIP[slip];
  const f0 = (2 - (w0.alpha ?? 1)) / (w0.alpha ?? 1),
    f1 = (2 - (w1.alpha ?? 1)) / (w1.alpha ?? 1);
  let u0 = w0.U,
    u1 = w1.U,
    T0 = w0.T,
    T1 = w1.T,
    H = 1,
    C1 = 0,
    b = 0,
    q = 0,
    p = 1;
  const K = 200;
  const temp = (e: number) => T0 + b * e - q * e * e;
  // slip and jump lengths in eta; the boundary relations are solved exactly for given lengths, so the
  // iteration stays stable at any Knudsen number, including those where the equations no longer apply
  let a0 = 0,
    a1 = 0,
    t0 = 0,
    t1 = 0;
  for (let it = 0; it < 400; it++) {
    for (let k = 0; k < 6; k++) {
      C1 = (w1.U - w0.U) / (H + a0 + a1);
      q = (4 / 15) * C1 * C1;
      b = (w1.T - w0.T + 2 * t1 * q * H + q * H * H) / (H + t0 + t1);
      T0 = w0.T + t0 * b;
      let s = 0;
      for (let i = 0; i < K; i++) s += Math.pow(Math.max(0.05, temp(((i + 0.5) / K) * H)), omega);
      H /= (s * H) / K; // scale so that the gap is one
    }
    u0 = w0.U + a0 * C1;
    u1 = w1.U - a1 * C1;
    T1 = w1.T - t1 * (b - 2 * q * H);
    let inv = 0;
    for (let i = 0; i < K; i++) {
      const t = Math.max(0.05, temp(((i + 0.5) / K) * H));
      inv += Math.pow(t, omega - 1);
    }
    p = 1 / ((inv * H) / K);
    const l = (T: number) => Math.sqrt(Math.max(0.05, T)) / (p * delta); // mu v_th/p in units of L, divided by T^omega: length in eta
    const n = [c.u * f0 * l(T0), c.u * f1 * l(T1), c.T * f0 * l(T0), c.T * f1 * l(T1)],
      e = Math.abs(n[0] - a0) + Math.abs(n[1] - a1) + Math.abs(n[2] - t0) + Math.abs(n[3] - t1);
    a0 += 0.6 * (n[0] - a0);
    a1 += 0.6 * (n[1] - a1);
    t0 += 0.6 * (n[2] - t0);
    t1 += 0.6 * (n[3] - t1);
    if (e < 1e-11 * (1 + a0 + t0)) break;
  }
  const y = new Float64Array(m),
    u = new Float64Array(m),
    T = new Float64Array(m),
    n = new Float64Array(m),
    qy = new Float64Array(m);
  let acc = 0;
  const sub = 8;
  for (let i = 0; i < m; i++) {
    const e = (i / (m - 1)) * H;
    if (i > 0)
      for (let k = 0; k < sub; k++)
        acc += (Math.pow(temp(((i - 1 + (k + 0.5) / sub) / (m - 1)) * H), omega) * H) / (m - 1) / sub;
    y[i] = acc;
    u[i] = u0 + C1 * e;
    T[i] = temp(e);
    n[i] = p / T[i];
    qy[i] = -(15 / (16 * delta)) * (b - 2 * q * e);
  }
  return { y, u, T, n, pxy: -C1 / (2 * delta), qy, p, us: [u0, u1], Ts: [T0, T1] };
}

/** Free-molecular plane Couette flow between fully diffuse walls. */
export function freeMolecularCouette(w0: { T: number; U: number }, w1: { T: number; U: number }) {
  // each half-range carries the Maxwellian of the wall it left; equal fluxes fix the two densities
  const s0 = Math.sqrt(w0.T),
    s1 = Math.sqrt(w1.T); // n0 s0 = n1 s1, n0/2 + n1/2 = 1
  const n0 = (2 * s1) / (s0 + s1),
    n1 = (2 * s0) / (s0 + s1);
  const a = n0 / 2,
    b = n1 / 2;
  const u = a * w0.U + b * w1.U;
  const T = a * w0.T + b * w1.T + (2 / 3) * a * b * (w0.U - w1.U) ** 2;
  const flux = (n0 * s0) / (2 * Math.sqrt(Math.PI)); // molecules per unit area and time, either way
  return { n0, n1, u, T, pxy: flux * (w0.U - w1.U), qPlusWork: flux * (w0.T - w1.T + 0.5 * (w0.U ** 2 - w1.U ** 2)) };
}

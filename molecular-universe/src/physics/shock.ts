/** Plane normal shock in a monatomic gas. Units: upstream density, v0 = sqrt(2 R T1), T1, upstream mean free path. */

export interface ShockStates {
  M: number;
  u1: number;
  u2: number;
  r2: number;
  T2: number;
  M2: number;
}

/** States on both sides of a normal shock from the conservation of mass, momentum and energy. */
export function rankineHugoniot(M: number, gam = 5 / 3): ShockStates {
  const M2s = ((gam - 1) * M * M + 2) / (2 * gam * M * M - (gam - 1));
  const r2 = ((gam + 1) * M * M) / ((gam - 1) * M * M + 2);
  const T2 = ((2 * gam * M * M - (gam - 1)) * ((gam - 1) * M * M + 2)) / ((gam + 1) ** 2 * M * M);
  const u1 = M * Math.sqrt(gam / 2);
  return { M, u1, u2: u1 / r2, r2, T2, M2: Math.sqrt(M2s) };
}

export interface ShockProfile {
  x: Float64Array;
  rho: Float64Array;
  u: Float64Array;
  T: Float64Array;
  sigma: Float64Array;
  q: Float64Array;
}

/**
 * Navier-Stokes-Fourier shock structure. The trajectory is integrated backwards from the downstream
 * saddle point to the upstream node with fourth-order Runge-Kutta.
 * mu1 is the upstream viscosity in units of rho1 v0 lambda1.
 */
export function nsShock(M: number, omega = 0.5, mu1 = muPerLambda(omega), dx = 0.01): ShockProfile {
  const s = rankineHugoniot(M),
    m = s.u1; // rho1 = 1
  const P = m * s.u1 + 0.5,
    E = m * (5 / 4 + (s.u1 * s.u1) / 2);
  const rhs = (u: number, T: number): [number, number] => {
    const mu = mu1 * Math.pow(Math.max(T, 1e-3), omega);
    const tau = m * u + (m * T) / (2 * u) - P; // (4/3) mu u'
    const kT = m * (0.75 * T - 0.5 * u * u) + P * u - E; // k T'
    return [tau / ((4 / 3) * mu), kT / ((15 / 8) * mu)];
  };
  // stable direction at the downstream point, from a numerical Jacobian
  const h = 1e-6,
    a = s.u2,
    b = s.T2;
  const f1 = rhs(a + h, b),
    f2 = rhs(a - h, b),
    f3 = rhs(a, b + h),
    f4 = rhs(a, b - h);
  const J = [
    (f1[0] - f2[0]) / (2 * h),
    (f3[0] - f4[0]) / (2 * h),
    (f1[1] - f2[1]) / (2 * h),
    (f3[1] - f4[1]) / (2 * h),
  ];
  const tr = J[0] + J[3],
    det = J[0] * J[3] - J[1] * J[2],
    lam = 0.5 * (tr - Math.sqrt(tr * tr - 4 * det));
  let e = [J[1], lam - J[0]];
  const l = Math.hypot(e[0], e[1]);
  e = [e[0] / l, e[1] / l];
  if (e[0] < 0) e = [-e[0], -e[1]];
  let u = a + 1e-5 * e[0],
    T = b + 1e-5 * e[1],
    x = 0;
  const X: number[] = [],
    U: number[] = [],
    TT: number[] = [];
  for (let k = 0; k < 400000; k++) {
    X.push(x);
    U.push(u);
    TT.push(T);
    if (Math.abs(u - s.u1) < 1e-6 * s.u1) break;
    const k1 = rhs(u, T),
      k2 = rhs(u - 0.5 * dx * k1[0], T - 0.5 * dx * k1[1]),
      k3 = rhs(u - 0.5 * dx * k2[0], T - 0.5 * dx * k2[1]),
      k4 = rhs(u - dx * k3[0], T - dx * k3[1]);
    u -= (dx / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    T -= (dx / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    x -= dx;
  }
  const n = X.length;
  const out: ShockProfile = {
    x: new Float64Array(n),
    rho: new Float64Array(n),
    u: new Float64Array(n),
    T: new Float64Array(n),
    sigma: new Float64Array(n),
    q: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    const k = n - 1 - i,
      d = rhs(U[k], TT[k]),
      mu = mu1 * Math.pow(TT[k], omega);
    out.x[i] = X[k];
    out.u[i] = U[k];
    out.T[i] = TT[k];
    out.rho[i] = m / U[k];
    out.sigma[i] = -(4 / 3) * mu * d[0];
    out.q[i] = -(15 / 8) * mu * d[1];
  }
  // x = 0 where the density is midway between its end values
  const mid = 0.5 * (1 + s.r2);
  let c = 0;
  for (let i = 1; i < n; i++)
    if (out.rho[i] >= mid && out.rho[i - 1] < mid) {
      const t = (mid - out.rho[i - 1]) / (out.rho[i] - out.rho[i - 1]);
      c = out.x[i - 1] + t * (out.x[i] - out.x[i - 1]);
      break;
    }
  for (let i = 0; i < n; i++) out.x[i] -= c;
  return out;
}

/** Viscosity in units of rho v0 lambda for a VHS gas, first Chapman-Enskog approximation. */
export const muPerLambda = (omega: number) => (15 * Math.sqrt(Math.PI)) / (2 * (7 - 2 * omega) * (5 - 2 * omega));

/** Shock thickness from the maximum density slope, in the units of x. */
export function densityThickness(x: ArrayLike<number>, rho: ArrayLike<number>): number {
  let g = 0;
  const n = x.length,
    d = rho[n - 1] - rho[0];
  for (let i = 1; i < n - 1; i++) g = Math.max(g, (rho[i + 1] - rho[i - 1]) / (x[i + 1] - x[i - 1]));
  return d / g;
}

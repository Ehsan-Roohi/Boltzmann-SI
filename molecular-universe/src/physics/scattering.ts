import { KB } from './constants';
import { gamma } from './special';
import { TREF, dHS, dVHS, dVSS, type Gas } from './gases';
import type { Rng } from './rng';

/** Binary elastic collisions: phenomenological models (HS, VHS, VSS) and a true potential trajectory. */

export type Vec3 = [number, number, number];
export type CollisionModel = 'HS' | 'VHS' | 'VSS';

/** Vector algebra on plain triples. */
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const norm = (a: Vec3) => Math.sqrt(dot(a, a));
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * Collision diameter at relative speed cr. HS: constant. VHS/VSS: Bird (1994) eq. 4.63,
 * d = dref { [2 k Tref / (mr cr^2)]^(omega-1/2) / Gamma(5/2 - omega) }^(1/2).
 */
export function diameterAt(model: CollisionModel, g: Gas, cr: number, T = 293.15, mr = g.m / 2): number {
  if (model === 'HS') return dHS(g, T);
  const d0 = model === 'VHS' ? dVHS(g) : dVSS(g);
  return d0 * Math.sqrt(Math.pow((2 * KB * TREF) / (mr * cr * cr), g.omega - 0.5) / gamma(2.5 - g.omega));
}

/** Deflection angle for impact parameter b and diameter d. alpha = 1 for HS and VHS. */
export function deflection(b: number, d: number, alpha = 1): number {
  if (b >= d) return 0;
  return 2 * Math.acos(Math.pow(b / d, 1 / alpha));
}
/** Inverse: impact parameter that gives deflection chi. */
export const impactFor = (chi: number, d: number, alpha = 1) => d * Math.pow(Math.cos(chi / 2), alpha);

/** Probability density of chi for uniformly distributed impact area: alpha cos^(2a-1)(chi/2) sin(chi/2). */
export const chiPdf = (chi: number, alpha = 1) =>
  alpha * Math.pow(Math.cos(chi / 2), 2 * alpha - 1) * Math.sin(chi / 2);

/** Random cos(chi) for the model. */
export const sampleCosChi = (rng: Rng, alpha: number) =>
  alpha === 1 ? 2 * rng.next() - 1 : 2 * Math.pow(rng.next(), 1 / alpha) - 1;

/** Rotate relative velocity g through angle chi with azimuth eps (Bird 1994, eq. 2.22). */
export function rotateRelative(g: Vec3, cosChi: number, eps: number): Vec3 {
  const c = norm(g);
  if (c === 0) return [0, 0, 0];
  const s = Math.sqrt(Math.max(0, 1 - cosChi * cosChi));
  const ce = Math.cos(eps),
    se = Math.sin(eps);
  const d = Math.sqrt(g[1] * g[1] + g[2] * g[2]);
  if (d < 1e-12 * c) return [g[0] * cosChi, c * s * ce * Math.sign(g[0] || 1), c * s * se];
  return [
    cosChi * g[0] + s * se * d,
    cosChi * g[1] + (s * (c * g[2] * ce - g[0] * g[1] * se)) / d,
    cosChi * g[2] - (s * (c * g[1] * ce + g[0] * g[2] * se)) / d,
  ];
}

export interface CollisionResult {
  v1: Vec3;
  v2: Vec3; // after
  g: Vec3;
  gp: Vec3; // relative velocity before and after (molecule 1 minus molecule 2)
  cm: Vec3; // centre-of-mass velocity
  chi: number;
  /** relative conservation errors, round-off only */
  dP: number;
  dE: number;
}

/** Elastic collision with prescribed deflection. */
export function collide(v1: Vec3, v2: Vec3, m1: number, m2: number, cosChi: number, eps: number): CollisionResult {
  const M = m1 + m2;
  const cm: Vec3 = [(m1 * v1[0] + m2 * v2[0]) / M, (m1 * v1[1] + m2 * v2[1]) / M, (m1 * v1[2] + m2 * v2[2]) / M];
  const g = sub(v1, v2),
    gp = rotateRelative(g, cosChi, eps);
  const a = add(cm, mul(gp, m2 / M)),
    b = sub(cm, mul(gp, m1 / M));
  return {
    v1: a,
    v2: b,
    g,
    gp,
    cm,
    chi: Math.acos(Math.max(-1, Math.min(1, cosChi))),
    ...conservationErrors(v1, v2, a, b, m1, m2),
  };
}

/** Relative change of momentum and energy in a collision, for the table in chapter 4. */
export function conservationErrors(v1: Vec3, v2: Vec3, a: Vec3, b: Vec3, m1: number, m2: number) {
  let dp = 0,
    ps = 0;
  for (let k = 0; k < 3; k++) {
    dp += (m1 * (a[k] - v1[k]) + m2 * (b[k] - v2[k])) ** 2;
    ps += (m1 * Math.abs(v1[k]) + m2 * Math.abs(v2[k])) ** 2;
  }
  const e0 = m1 * dot(v1, v1) + m2 * dot(v2, v2),
    e1 = m1 * dot(a, a) + m2 * dot(b, b);
  return { dP: Math.sqrt(dp / (ps || 1)), dE: (e1 - e0) / (e0 || 1) };
}

/**
 * Planar encounter in the centre-of-mass frame, for drawing.
 * The relative velocity points along +x and the impact parameter along +y. Returns the unit vector from
 * molecule 2 to molecule 1 at closest approach (the apse line) for a model with deflection chi.
 */
export const apse = (chi: number): [number, number] => [-Math.sin(chi / 2), Math.cos(chi / 2)];

/**
 * Classical trajectory in a Lennard-Jones 12-6 potential, integrated in reduced units
 * (lengths in sigma, energy in epsilon, mass = reduced mass). e = (mr cr^2/2)/epsilon, b = impact/sigma.
 * Velocity Verlet with a step tied to the local acceleration. Returns the relative path and deflection.
 */
export function ljTrajectory(
  b: number,
  e: number,
  rStart = 6,
): { path: Float64Array; t: Float64Array; chi: number; dE: number; rmin: number; tMin: number } {
  const v0 = Math.sqrt(2 * e);
  let x = -Math.sqrt(Math.max(0, rStart * rStart - b * b)),
    y = b;
  const V = (r2: number) => {
    const i6 = 1 / (r2 * r2 * r2);
    return 4 * (i6 * i6 - i6);
  };
  let vx = Math.sqrt(Math.max(1e-12, 2 * (e - V(x * x + y * y)))),
    vy = 0;
  // start on the exact asymptote energy; angular momentum b v0 fixes the direction
  const sp = vx;
  const r0 = Math.sqrt(x * x + y * y);
  // choose the velocity direction so that x vy - y vx = -b v0
  // v = sp (cos a, sin a): solve x sin a - y cos a = -b v0 / sp
  {
    const c = (-b * v0) / sp,
      R = r0,
      phi = Math.atan2(-y, x); // x sin a - y cos a = R sin(a + phi)
    const s = Math.max(-1, Math.min(1, c / R));
    let a = Math.asin(s) - phi;
    if (Math.cos(a) < 0) a = Math.PI - Math.asin(s) - phi;
    vx = sp * Math.cos(a);
    vy = sp * Math.sin(a);
  }
  const F = (px: number, py: number): [number, number] => {
    const r2 = px * px + py * py,
      i2 = 1 / r2,
      i6 = i2 * i2 * i2;
    const f = 24 * i2 * i6 * (2 * i6 - 1);
    return [f * px, f * py];
  };
  const out: number[] = [x, y],
    ts: number[] = [0];
  let time = 0,
    tMin = 0;
  let [ax, ay] = F(x, y),
    rmin = r0;
  const E0 = 0.5 * (vx * vx + vy * vy) + V(x * x + y * y);
  for (let k = 0; k < 400000; k++) {
    const am = Math.sqrt(ax * ax + ay * ay),
      vm = Math.sqrt(vx * vx + vy * vy);
    const dt = Math.min(0.01 / vm, 0.004 * Math.sqrt(1 / (am + 1e-9)));
    vx += 0.5 * dt * ax;
    vy += 0.5 * dt * ay;
    x += dt * vx;
    y += dt * vy;
    [ax, ay] = F(x, y);
    vx += 0.5 * dt * ax;
    vy += 0.5 * dt * ay;
    const r2 = x * x + y * y;
    time += dt;
    if (r2 < rmin * rmin) {
      rmin = Math.sqrt(r2);
      tMin = time;
    }
    if (k % 4 === 0) {
      out.push(x, y);
      ts.push(time);
    }
    if (r2 > rStart * rStart && x * vx + y * vy > 0) break;
  }
  const E1 = 0.5 * (vx * vx + vy * vy) + V(x * x + y * y);
  // deflection from the outgoing asymptote: use conserved angular momentum to extrapolate from rStart
  const chi = Math.atan2(vy, vx);
  return { path: Float64Array.from(out), t: Float64Array.from(ts), chi, dE: (E1 - E0) / Math.abs(E0), rmin, tMin };
}

/** Lennard-Jones parameters fitted to viscosity: Hirschfelder, Curtiss & Bird (1954), table I-A. */
export const LJ: Record<string, { sigma: number; eps: number }> = {
  Ar: { sigma: 3.405e-10, eps: 119.8 }, // eps in K
  N2: { sigma: 3.698e-10, eps: 95.05 },
  O2: { sigma: 3.58e-10, eps: 117.5 },
  He: { sigma: 2.556e-10, eps: 10.22 },
  Ne: { sigma: 2.749e-10, eps: 35.6 },
  Kr: { sigma: 3.6e-10, eps: 171 },
  Xe: { sigma: 4.1e-10, eps: 221 },
};

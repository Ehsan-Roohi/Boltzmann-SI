import { erf } from './special';
import type { Rng } from './rng';

/** Maxwell-Boltzmann formulas in terms of beta-scaled quantities. s2 = kT/m (variance of one component). */

/** Speed distribution F(c) = 4 pi c^2 (2 pi s2)^(-3/2) exp(-c^2 / 2 s2). */
export const speedPdf = (c: number, s2: number) =>
  c < 0 ? 0 : Math.sqrt(2 / Math.PI) * ((c * c) / Math.pow(s2, 1.5)) * Math.exp((-c * c) / (2 * s2));

/** Cumulative speed distribution. */
export const speedCdf = (c: number, s2: number) => {
  if (c <= 0) return 0;
  const x = c / Math.sqrt(2 * s2);
  return erf(x) - (2 / Math.sqrt(Math.PI)) * x * Math.exp(-x * x);
};

/** One Cartesian component. */
export const componentPdf = (v: number, s2: number) => Math.exp((-v * v) / (2 * s2)) / Math.sqrt(2 * Math.PI * s2);

/** Distribution of energy e = m c^2/2 in units of kT. */
export const energyPdf = (e: number) => (e < 0 ? 0 : (2 / Math.sqrt(Math.PI)) * Math.sqrt(e) * Math.exp(-e));

/**
 * Speed normal to a surface for molecules crossing it from a gas at rest: density ~ v exp(-v^2/2s2).
 * Sampled exactly by inversion.
 */
export const sampleFluxNormal = (rng: Rng, s: number) => s * Math.sqrt(-2 * Math.log(rng.open()));

/** Number flux across a unit area, one way, from a gas at rest: n cbar / 4 = n s / sqrt(2 pi). */
export const oneWayFlux = (n: number, s: number) => (n * s) / Math.sqrt(2 * Math.PI);

/**
 * Inflow velocity component normal to a boundary when the gas drifts at speed u into the domain:
 * density ~ v exp(-(v-u)^2 / 2 s^2), v > 0. Acceptance-rejection after Bird (1994, section 12.1).
 */
export function sampleInflowNormal(rng: Rng, u: number, s: number): number {
  const b = Math.SQRT2 * s,
    S = u / b; // speed ratio
  if (Math.abs(S) < 1e-12) return sampleFluxNormal(rng, s);
  const ym = 0.5 * (Math.sqrt(S * S + 2) - S); // location of the maximum of (y + S) exp(-y^2)
  const pm = (ym + S) * Math.exp(-ym * ym);
  const lo = Math.max(-S, -3),
    hi = Math.max(3, lo + 3);
  for (;;) {
    const y = lo + rng.next() * (hi - lo);
    if ((y + S) * Math.exp(-y * y) > pm * rng.next()) return (y + S) * b;
  }
}

/** One-way number flux into the domain from a drifting equilibrium gas (Bird 1994, eq. 4.22). */
export function inflowFlux(n: number, u: number, s: number): number {
  const S = u / (Math.SQRT2 * s);
  return (
    ((n * Math.SQRT2 * s) / (2 * Math.sqrt(Math.PI))) * (Math.exp(-S * S) + Math.sqrt(Math.PI) * S * (1 + erf(S)))
  );
}

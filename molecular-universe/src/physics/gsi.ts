import type { Rng } from './rng';
import { i0e } from './special';
import { sampleFluxNormal } from './maxwell';

/**
 * Gas-surface interaction models. The wall normal is the local +n axis and the gas is on the n > 0 side.
 * Velocities are given relative to the wall; s = sqrt(k Tw / m) is the wall thermal speed.
 */
export type GsiKind = 'specular' | 'diffuse' | 'maxwell' | 'cll';
export interface GsiModel {
  kind: GsiKind;
  /** Maxwell: fraction of molecules reflected diffusely */
  alpha?: number;
  /** CLL: accommodation of normal kinetic energy and of tangential momentum */
  alphaN?: number;
  sigmaT?: number;
}

/** Reflect (n, t1, t2) in place. Incident n must be negative; the reflected n is positive. */
export function reflect(model: GsiModel, rng: Rng, v: Float64Array | number[], s: number): void {
  switch (model.kind) {
    case 'specular':
      v[0] = -v[0];
      return;
    case 'maxwell':
      if (rng.next() >= (model.alpha ?? 1)) {
        v[0] = -v[0];
        return;
      }
    // falls through
    case 'diffuse':
      v[0] = sampleFluxNormal(rng, s);
      v[1] = s * rng.normal();
      v[2] = s * rng.normal();
      return;
    case 'cll':
      cll(rng, v, s, model.alphaN ?? 1, model.sigmaT ?? 1);
  }
}

/** Cercignani-Lampis kernel sampled exactly by Lord's algorithm (Phys. Fluids A 3, 706, 1991). */
export function cll(rng: Rng, v: Float64Array | number[], s: number, an: number, st: number): void {
  const b = Math.SQRT2 * s; // sqrt(2 k Tw / m)
  // normal component
  const ui = -v[0] / b;
  const r1 = Math.sqrt(-an * Math.log(rng.open())),
    th1 = 2 * Math.PI * rng.next();
  const um = ui * Math.sqrt(Math.max(0, 1 - an));
  v[0] = b * Math.sqrt(r1 * r1 + um * um + 2 * r1 * um * Math.cos(th1));
  // tangential components, the same rule independently for the two axes
  const at = st * (2 - st);
  const r2 = Math.sqrt(-Math.max(0, at) * Math.log(rng.open())),
    th2 = 2 * Math.PI * rng.next();
  v[1] = b * ((1 - st) * (v[1] / b) + r2 * Math.cos(th2));
  v[2] = b * ((1 - st) * (v[2] / b) + r2 * Math.sin(th2));
}

/** CLL density of the reflected normal speed ur given incident ui, both in units of sqrt(2 k Tw/m). */
export function cllNormalPdf(ui: number, ur: number, an: number): number {
  if (ur < 0 || an <= 0) return 0;
  const m = Math.sqrt(1 - an) * ui;
  const x = (2 * m * ur) / an;
  // I0(x) exp(-(ur^2 + m^2)/an) written with the scaled Bessel function to avoid overflow
  return ((2 * ur) / an) * i0e(x) * Math.exp(-((ur - m) * (ur - m)) / an);
}
/** CLL density of a reflected tangential component. */
export function cllTangentPdf(vi: number, vr: number, st: number): number {
  const at = st * (2 - st);
  if (at <= 0) return 0;
  return Math.exp(-((vr - (1 - st) * vi) ** 2) / at) / Math.sqrt(Math.PI * at);
}

/**
 * Knudsen-minimum style accommodation coefficients measured from reflected samples.
 * sigma = (tau_i - tau_r)/(tau_i - tau_w), alphaE = (E_i - E_r)/(E_i - E_w), with E_w = 2 k Tw per molecule.
 */
export const accommodation = (inc: number, ref: number, wall: number) => (inc - ref) / (inc - wall);

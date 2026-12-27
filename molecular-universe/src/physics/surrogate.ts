import { Mlp } from './nn';

/**
 * A learned solution operator for the flow between two plates: from the Knudsen number and the position
 * to velocity, temperature, density and flux. It is trained outside the browser on solutions of the
 * full Boltzmann equation; the file states at which Knudsen numbers.
 */
export interface SurrogateFile {
  kind: 'couette' | 'fourier';
  net: { sizes: number[]; W: number[][]; b: number[][] };
  parameters: number;
  trained: number[];
  tested: { Kn: number; u: number; T: number; flux: number }[];
  scale: number[];
}
const cache = new WeakMap<SurrogateFile, Mlp>();
/** coordinates that resolve the Knudsen layers: position measured from the nearer wall in mean free paths, saturating */
export const features = (Kn: number, y: number): [number, number, number, number] => {
  const k = Math.log10(Kn),
    a = Math.min(1, y / Kn),
    b = Math.min(1, (1 - y) / Kn);
  return [k, 2 * y - 1, Math.sqrt(a), Math.sqrt(b)];
};
/** Evaluate a trained network at one Knudsen number and a list of positions. */
export function surrogate(
  f: SurrogateFile,
  Kn: number,
  m = 41,
): { y: Float64Array; u: Float64Array; T: Float64Array; n: Float64Array; flux: number } {
  let net = cache.get(f);
  if (!net) {
    net = Mlp.fromJSON(f.net);
    cache.set(f, net);
  }
  const y = new Float64Array(m),
    X = new Float64Array(m * 4);
  for (let i = 0; i < m; i++) {
    y[i] = i / (m - 1);
    X.set(features(Kn, y[i]), 4 * i);
  }
  const Y = net.forward(X, m).y,
    S = f.scale,
    u = new Float64Array(m),
    T = new Float64Array(m),
    n = new Float64Array(m);
  let flux = 0;
  for (let i = 0; i < m; i++) {
    u[i] = Y[4 * i] * S[0];
    T[i] = 1 + Y[4 * i + 1] * S[1];
    n[i] = 1 + Y[4 * i + 2] * S[2];
    flux += (Y[4 * i + 3] * S[3]) / m;
  }
  return { y, u, T, n, flux };
}

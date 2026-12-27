/** Special functions used by the kinetic formulas. */

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** Gamma function (Lanczos). */
export function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < 8; i++) x += LANCZOS[i] / (z + i + 1);
  const t = z + 7.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

/** Regularised lower incomplete gamma P(a, x), by series or continued fraction. */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const lg = Math.log(gamma(a));
  if (x < a + 1) {
    let ap = a,
      sum = 1 / a,
      del = sum;
    for (let n = 0; n < 500; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-16) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lg);
  }
  let b = x + 1 - a,
    c = 1e300,
    d = 1 / b,
    h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lg) * h;
}

/** Error function. */
export const erf = (x: number) => (x < 0 ? -gammaP(0.5, x * x) : gammaP(0.5, x * x));
/** Complementary error function. */
export const erfc = (x: number) => 1 - erf(x);

/** exp(-|x|) I0(x), the exponentially scaled modified Bessel function of order zero. */
export function i0e(x: number): number {
  const ax = Math.abs(x);
  if (ax < 25) {
    // power series, converges quickly in this range
    const q = (ax * ax) / 4;
    let term = 1,
      sum = 1;
    for (let k = 1; k < 200; k++) {
      term *= q / (k * k);
      sum += term;
      if (term < sum * 1e-17) break;
    }
    return sum * Math.exp(-ax);
  }
  let term = 1,
    sum = 1;
  for (let k = 1; k < 30; k++) {
    const f = ((2 * k - 1) * (2 * k - 1)) / (8 * ax * k);
    if (f > 1) break;
    term *= f;
    sum += term;
    if (term < 1e-17) break;
  }
  return sum / Math.sqrt(2 * Math.PI * ax);
}

/** Gauss-Legendre nodes and weights on [a, b]. */
export function gaussLegendre(n: number, a = -1, b = 1): { x: Float64Array; w: Float64Array } {
  const x = new Float64Array(n),
    w = new Float64Array(n);
  const m = (n + 1) >> 1,
    xm = 0.5 * (b + a),
    xl = 0.5 * (b - a);
  for (let i = 0; i < m; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)),
      pp = 1;
    for (let it = 0; it < 100; it++) {
      let p1 = 1,
        p2 = 0;
      for (let j = 0; j < n; j++) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1);
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const z1 = z;
      z = z1 - p1 / pp;
      if (Math.abs(z - z1) < 1e-15) break;
    }
    x[i] = xm - xl * z;
    x[n - 1 - i] = xm + xl * z;
    w[i] = (2 * xl) / ((1 - z * z) * pp * pp);
    w[n - 1 - i] = w[i];
  }
  return { x, w };
}

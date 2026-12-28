/**
 * Colour belongs to the physics. One diverging scale carries speed and temperature through the whole
 * project: slow or cold is blue to cyan, the thermal mean is white, fast or hot is amber to ember.
 */
export type RGB = [number, number, number];
/** A colour such as #38a8d8 as three numbers from 0 to 1. */
export const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16) / 255,
  parseInt(s.slice(3, 5), 16) / 255,
  parseInt(s.slice(5, 7), 16) / 255,
];
/** The same three numbers as a CSS colour. */
export const css = (c: RGB, a = 1) =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

export const C = {
  abyss: '#071226',
  navy: '#0c1d3a',
  ink: '#eef4fa',
  dim: '#a7bbd0',
  faint: '#7089a4',
  deep: '#2f5fc9',
  cold: '#45bfe6',
  mean: '#f4f1e8',
  hot: '#ffb23e',
  ember: '#f0602a',
  // what collisions bring to a velocity and what they take away
  gain: '#5ad1a8',
  loss: '#f2607f',
  N2: '#9db8f2',
  O2: '#f2868b',
  Ar: '#8fe0b0',
  He: '#e8d9a0',
  Ne: '#f0a8c8',
  Kr: '#b0a5ee',
  Xe: '#7fd0d8',
  H2: '#e6ecf5',
  CO2: '#c9a27e',
  // methods, in fixed order; checked for colour-vision deficiency on the navy surface
  md: '#eef4fa',
  dsmc: '#38a8d8',
  boltz: '#e2941c',
  ns: '#a97bf0',
  ai: '#2fae78',
};

// OKLab interpolation, so that steps look even
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toS = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055);
const lab = (c: RGB): RGB => {
  const r = toLin(c[0]),
    g = toLin(c[1]),
    b = toLin(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const unlab = (c: RGB): RGB => {
  const l = (c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2]) ** 3,
    m = (c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2]) ** 3,
    s = (c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2]) ** 3;
  const q: RGB = [
    toS(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toS(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toS(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
  return q.map((v) => Math.min(1, Math.max(0, v))) as RGB;
};

/** A colour scale: evenly spaced colours, read by position, also as a texture and as a CSS gradient. */
export class Ramp {
  readonly table: Float32Array;
  readonly n = 256;
  constructor(readonly stops: [number, string][]) {
    this.table = new Float32Array(this.n * 3);
    const L = stops.map((s) => lab(hex(s[1])));
    const a = stops[0][0],
      b = stops[stops.length - 1][0];
    for (let i = 0; i < this.n; i++) {
      const x = a + ((b - a) * i) / (this.n - 1);
      let k = 0;
      while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
      const t = Math.min(1, Math.max(0, (x - stops[k][0]) / (stops[k + 1][0] - stops[k][0])));
      const c = unlab([0, 1, 2].map((j) => L[k][j] + (L[k + 1][j] - L[k][j]) * t) as RGB);
      this.table.set(c, i * 3);
    }
  }
  get lo() {
    return this.stops[0][0];
  }
  get hi() {
    return this.stops[this.stops.length - 1][0];
  }
  /** write the colour of x into out at offset o */
  put(x: number, out: Float32Array, o: number): void {
    const t = (x - this.lo) / (this.hi - this.lo);
    const i = 3 * (t <= 0 ? 0 : t >= 1 ? this.n - 1 : (t * (this.n - 1)) | 0);
    out[o] = this.table[i];
    out[o + 1] = this.table[i + 1];
    out[o + 2] = this.table[i + 2];
  }
  at(x: number): RGB {
    const o = new Float32Array(3);
    this.put(x, o, 0);
    return [o[0], o[1], o[2]];
  }
  css(x: number, a = 1): string {
    return css(this.at(x), a);
  }
  gradient(dir = '90deg'): string {
    const s: string[] = [];
    for (let i = 0; i <= 16; i++)
      s.push(`${this.css(this.lo + ((this.hi - this.lo) * i) / 16)} ${((i / 16) * 100).toFixed(1)}%`);
    return `linear-gradient(${dir}, ${s.join(', ')})`;
  }
}

/** Argument: speed divided by the mean thermal speed. */
export const SPEED = new Ramp([
  [0, C.deep],
  [0.5, C.cold],
  [1, C.mean],
  [1.6, C.hot],
  [2.4, C.ember],
]);
/** Argument: 0 cold, 0.5 neutral, 1 hot. */
export const THERMAL = new Ramp([
  [0, C.deep],
  [0.25, C.cold],
  [0.5, C.mean],
  [0.75, C.hot],
  [1, C.ember],
]);
/** Magnitude from the background upwards: density of molecules or of f. */
export const DENSITY = new Ramp([
  [0, '#0b1c3b'],
  [0.25, '#14508a'],
  [0.6, '#45bfe6'],
  [1, '#f4f8fb'],
]);
/** Signed quantity: loss (cyan) to gain (amber) through the background navy. */
export const SIGNED = new Ramp([
  [-1, '#7fe0ff'],
  [-0.35, '#2b86ba'],
  [0, '#12294c'],
  [0.35, '#bb7a2a'],
  [1, '#ffd08a'],
]);
/** Collision term: loss (red) to gain (green) through the background navy. */
export const GAINLOSS = new Ramp([
  [-1, '#ff9db0'],
  [-0.4, '#c23f62'],
  [0, '#17305a'],
  [0.4, '#2c9c78'],
  [1, '#a4f0d2'],
]);
/** Colour of a chemical species. */
export const speciesRGB = (id: string): RGB => hex((C as Record<string, string>)[id] ?? C.ink);

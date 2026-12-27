/**
 * Seedable pseudo-random generator (sfc32, period about 2^128).
 * Every simulation in the project draws from an explicit instance, so any run can be repeated
 * exactly from its seed.
 */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private spare = 0;
  private hasSpare = false;

  constructor(seed = 1) {
    // splitmix-style expansion of one 32-bit seed to the 128-bit state
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
      z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
      return (z ^ (z >>> 15)) >>> 0;
    };
    this.a = next();
    this.b = next();
    this.c = next();
    this.d = next();
    for (let i = 0; i < 12; i++) this.u32();
  }

  u32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Uniform on [0, 1). */
  next(): number {
    return this.u32() * 2.3283064365386963e-10;
  }
  /** Uniform on (0, 1], safe inside a logarithm. */
  open(): number {
    return (this.u32() + 1) * 2.3283064365386963e-10;
  }
  /** Uniform integer in [0, n). */
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  /** Standard normal deviate (Marsaglia polar method). */
  normal(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }
    let u = 0,
      v = 0,
      s = 0;
    do {
      u = 2 * this.next() - 1;
      v = 2 * this.next() - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const f = Math.sqrt((-2 * Math.log(s)) / s);
    this.spare = v * f;
    this.hasSpare = true;
    return u * f;
  }

  /** Exponential deviate with unit mean. */
  exp(): number {
    return -Math.log(this.open());
  }

  /** Uniform direction on the unit sphere, written to out[o..o+2]. */
  direction(out: { [i: number]: number }, o = 0): void {
    const c = 2 * this.next() - 1;
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    const phi = 2 * Math.PI * this.next();
    out[o] = c;
    out[o + 1] = s * Math.cos(phi);
    out[o + 2] = s * Math.sin(phi);
  }

  getState(): number[] {
    return [this.a, this.b, this.c, this.d, this.spare, this.hasSpare ? 1 : 0];
  }
  setState(s: number[]): void {
    this.a = s[0];
    this.b = s[1];
    this.c = s[2];
    this.d = s[3];
    this.spare = s[4];
    this.hasSpare = !!s[5];
  }
}

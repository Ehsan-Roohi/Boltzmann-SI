import { Edmd, type EdmdWall } from '../physics/edmd';
import { KB } from '../physics/constants';
import { cMean, dHS, GASES, mixtureCollisionRate, type Gas } from '../physics/gases';
import { SPEED, speciesRGB, type RGB } from '../engine/colors';
import type { World } from './world';

export interface Component {
  gas: Gas;
  x: number;
}
export interface GasBoxOptions {
  comps: Component[];
  T: number;
  n: number;
  N: number;
  seed?: number;
  size?: number;
  aspect?: [number, number, number];
  walls?: [[EdmdWall, EdmdWall], [EdmdWall, EdmdWall], [EdmdWall, EdmdWall]];
  place?: (md: Edmd) => void;
  velocities?: (md: Edmd) => void;
}

/** Event-driven molecular dynamics of a real gas sample, at its true number density, mapped to the scene. */
export class GasBox {
  md: Edmd;
  comps: Component[];
  T: number;
  n: number;
  N: number;
  /** scene units per nanometre */
  S: number;
  L: [number, number, number];
  d: number[];
  private rgb: RGB[];
  cbar: number[];
  /** true when the last frame could not keep up with the requested rate */
  lag = false;

  constructor(o: GasBoxOptions) {
    this.comps = o.comps;
    this.T = o.T;
    this.n = o.n;
    this.N = o.N;
    const a = o.aspect ?? [1, 1, 1];
    const V = o.N / (o.n * 1e-27);
    const u = Math.cbrt(V / (a[0] * a[1] * a[2]));
    this.L = [a[0] * u, a[1] * u, a[2] * u];
    this.S = (o.size ?? 10) / Math.max(...this.L);
    this.d = o.comps.map((c) => dHS(c.gas, o.T) * 1e9);
    this.rgb = o.comps.map((c) => speciesRGB(c.gas.id));
    this.cbar = o.comps.map((c) => cMean(c.gas.m, o.T) * 1e-3);
    const md = (this.md = new Edmd({ n: o.N, L: this.L, walls: o.walls, seed: o.seed ?? 7 }));
    let k = 0; // exact composition, largest remainder last
    o.comps.forEach((c, s) => {
      const m = s === o.comps.length - 1 ? o.N - k : Math.round(c.x * o.N);
      for (let i = 0; i < m && k < o.N; i++, k++) {
        md.sp[k] = s;
        md.m[k] = c.gas.m * 1e27;
        md.r[k] = this.d[s] / 2;
      }
    });
    if (o.place) o.place(md);
    else md.placeRandom();
    if (o.velocities) o.velocities(md);
    else md.thermalise(KB * o.T * 1e21);
    md.start();
  }
  static air(T: number, p: number, N: number, seed = 7): GasBox {
    return new GasBox({
      comps: [
        { gas: GASES.N2, x: 0.78084 },
        { gas: GASES.O2, x: 0.209476 },
        { gas: GASES.Ar, x: 0.00934 },
      ],
      T,
      n: p / (KB * T),
      N,
      seed,
    });
  }
  /** Equilibrium collision rate of species s from kinetic theory, per picosecond. */
  rate(s: number): number {
    return (
      mixtureCollisionRate(
        s,
        this.comps.map((c, i) => ({ m: c.gas.m, d: this.d[i] * 1e-9, n: this.n * c.x })),
        this.T,
      ) * 1e-12
    );
  }
  /** Mean free path of species s, nm. */
  mfp(s: number): number {
    return this.cbar[s] / this.rate(s);
  }
  /** Advance by at most dt picoseconds within a time budget in milliseconds. */
  advance(dt: number, budget = 9): void {
    const md = this.md,
      end = md.time + dt,
      t0 = performance.now();
    this.lag = false;
    let guard = 0;
    while (md.time < end) {
      const b = md.time;
      md.advance(end, 1500);
      if (performance.now() - t0 > budget) {
        this.lag = md.time < end;
        break;
      }
      if (md.time === b && ++guard > 50) break;
    }
  }
  speed(i: number): number {
    const m = this.md;
    return Math.sqrt(m.vx[i] ** 2 + m.vy[i] ** 2 + m.vz[i] ** 2);
  }
  /** Write positions (centred box) and colours. mag enlarges the drawn radius only. */
  write(w: World, mode: 'speed' | 'species', mag = 1, offset: [number, number, number] = [0, 0, 0]): void {
    const md = this.md,
      S = this.S,
      [Lx, Ly, Lz] = this.L,
      t = md.time,
      tp = w.tp,
      tc = w.tc,
      x = md.x,
      y = md.y,
      z = md.z,
      vx = md.vx,
      vy = md.vy,
      vz = md.vz,
      tl = md.tl;
    for (let i = 0, k = 0; i < this.N; i++, k += 4) {
      const dt = t - tl[i];
      tp[k] = (x[i] + vx[i] * dt - Lx / 2) * S + offset[0];
      tp[k + 1] = (y[i] + vy[i] * dt - Ly / 2) * S + offset[1];
      tp[k + 2] = (z[i] + vz[i] * dt - Lz / 2) * S + offset[2];
      tp[k + 3] = md.r[i] * S * mag;
      const s = md.sp[i];
      if (mode === 'speed') SPEED.put(Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i]) / this.cbar[s], tc, k);
      else {
        const c = this.rgb[s];
        tc[k] = c[0];
        tc[k + 1] = c[1];
        tc[k + 2] = c[2];
      }
      tc[k + 3] = 1;
    }
  }
  frameLines(w: World, a = 0.5): void {
    const S = this.S / 2,
      [x, y, z] = this.L;
    w.lines.box(-x * S, -y * S, -z * S, x * S, y * S, z * S, [0.66, 0.75, 0.85], a, 1);
  }
}

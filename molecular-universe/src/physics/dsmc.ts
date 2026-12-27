import { KB } from './constants';
import { gamma } from './special';
import { Rng } from './rng';
import { TREF, dHS, dVHS, dVSS, type Gas } from './gases';
import { inflowFlux, sampleInflowNormal } from './maxwell';
import { reflect, type GsiModel } from './gsi';
import type { CollisionModel } from './scattering';

/**
 * Direct simulation Monte Carlo on a uniform Cartesian mesh in one or two space dimensions, with three
 * velocity components. Each particle is a SIMULATOR that stands for Fnum real molecules. Movement is
 * deterministic; collisions inside a cell are drawn at random with the rate that the Boltzmann equation
 * prescribes. Nothing here follows a real molecule. SI units throughout.
 */

export type Scheme = 'NTC' | 'MFS' | 'SBT';
export type SideKind = 'periodic' | 'specular' | 'wall' | 'vacuum' | 'reservoir';
export interface Side {
  kind: SideKind;
  T?: number;
  /** wall or reservoir velocity */
  u?: [number, number, number];
  gsi?: GsiModel;
  /** reservoir number density */
  n?: number;
  /** wall speed factor along the side (0..1 coordinate), for example the sin^2 lid */
  profile?: (s: number) => number;
}
/** Thin vertical plate at x, from y0 to y1, with separate faces. */
export interface Plate {
  x: number;
  y0: number;
  y1: number;
  left: { T: number; gsi?: GsiModel };
  right: { T: number; gsi?: GsiModel };
}

export interface DsmcOptions {
  gas: Gas;
  model?: CollisionModel;
  scheme?: Scheme;
  L: [number, number]; // domain size, m
  depth?: number; // extent in z, m
  cells: [number, number];
  particles: number; // simulators at start
  n0: number; // reference number density, sets Fnum
  T0: number;
  dt: number;
  sides?: { x0?: Side; x1?: Side; y0?: Side; y1?: Side };
  plates?: Plate[];
  seed?: number;
  capacity?: number;
  /** temperature at which the hard-sphere diameter is matched to viscosity */
  Ths?: number;
  /** override the collision diameter (m); HS only */
  d?: number;
  /** velocity initialiser; the default is a Maxwellian at T0 */
  init?: (rng: Rng, x: number, y: number, v: Float64Array) => boolean | void;
}

export const NM = 14; // sampled moments per cell

export interface PairTrace {
  cell: number;
  i: number;
  j: number;
  p: number;
  hit: boolean;
  before?: Float64Array;
}

/** One simulation: particles, cells, walls and sampled moments. step() moves, sorts, collides and samples. */
export class Dsmc {
  readonly o: DsmcOptions;
  readonly gas: Gas;
  model: CollisionModel;
  scheme: Scheme;
  Lx: number;
  Ly: number;
  Lz: number;
  nx: number;
  ny: number;
  nc: number;
  dx: number;
  dy: number;
  Vc: number;
  dt: number;
  Fnum: number;
  n: number;
  cap: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  vz: Float64Array;
  cell: Int32Array;
  start: Int32Array;
  order: Int32Array;
  scrMax: Float64Array; // per cell majorant of sigma_T c_r
  private rem: Float64Array; // NTC fractional remainder
  rng: Rng;
  sides: { x0: Side; x1: Side; y0: Side; y1: Side };
  plates: Plate[];
  // sampling
  M: Float64Array;
  samples = 0;
  private early = false;
  steps = 0;
  time = 0;
  candidates = 0;
  collisions = 0;
  wallHits = 0;
  /** collisions per cell since reset */
  colCell: Float64Array;
  /** surface sums per side (x0, x1, y0, y1) and bin: count, px, py, pz, energy; incident minus reflected */
  surf: Float64Array[];
  surfTime = 0;
  /** plate sums: [momentum x on left face, on right face, energy left, energy right] */
  plateSum: Float64Array;
  /** when set, collide() records every candidate pair of the listed cells */
  trace: PairTrace[] | null = null;
  /** step at which each simulator last hit a wall or collided, for display */
  lastWall: Int32Array;
  lastHit: Int32Array;
  // cross-section law sigma_T c_r = K c_r^p
  K = 0;
  p = 1;
  alpha = 1;
  d = 0;
  private v3 = new Float64Array(3);
  private w3 = new Float64Array(3);
  private inflowRem = new Float64Array(4);

  constructor(o: DsmcOptions) {
    this.o = o;
    this.gas = o.gas;
    this.model = o.model ?? 'VHS';
    this.scheme = o.scheme ?? 'NTC';
    [this.Lx, this.Ly] = o.L;
    this.Lz = o.depth ?? Math.min(o.L[0], o.L[1]);
    [this.nx, this.ny] = o.cells;
    this.nc = this.nx * this.ny;
    this.dx = this.Lx / this.nx;
    this.dy = this.Ly / this.ny;
    this.Vc = this.dx * this.dy * this.Lz;
    this.dt = o.dt;
    this.rng = new Rng(o.seed ?? 1);
    const P: Side = { kind: 'periodic' };
    this.sides = { x0: P, x1: P, y0: P, y1: P, ...o.sides };
    this.plates = o.plates ?? [];
    this.cap = o.capacity ?? Math.ceil(o.particles * 1.6) + 1000;
    this.Fnum = (o.n0 * this.Lx * this.Ly * this.Lz) / o.particles;
    const c = this.cap;
    this.x = new Float64Array(c);
    this.y = new Float64Array(c);
    this.z = new Float64Array(c);
    this.vx = new Float64Array(c);
    this.vy = new Float64Array(c);
    this.vz = new Float64Array(c);
    this.cell = new Int32Array(c);
    this.order = new Int32Array(c);
    this.start = new Int32Array(this.nc + 1);
    this.lastWall = new Int32Array(c).fill(-1000);
    this.lastHit = new Int32Array(c).fill(-1000);
    this.scrMax = new Float64Array(this.nc);
    this.rem = new Float64Array(this.nc);
    this.M = new Float64Array(this.nc * NM);
    this.colCell = new Float64Array(this.nc);
    this.surf = [this.ny, this.ny, this.nx, this.nx].map((k) => new Float64Array(k * 5));
    this.plateSum = new Float64Array(this.plates.length * 4);
    this.setModel(this.model);
    this.n = 0;
    this.populate();
    this.index();
  }

  setModel(m: CollisionModel): void {
    this.model = m;
    const g = this.gas,
      mr = g.m / 2;
    if (m === 'HS') {
      this.d = this.o.d ?? dHS(g, this.o.Ths ?? this.o.T0);
      this.K = Math.PI * this.d * this.d;
      this.p = 1;
      this.alpha = 1;
    } else {
      this.d = m === 'VHS' ? dVHS(g) : dVSS(g);
      this.K = (Math.PI * this.d * this.d * Math.pow((2 * KB * TREF) / mr, g.omega - 0.5)) / gamma(2.5 - g.omega);
      this.p = 2 - 2 * g.omega;
      this.alpha = m === 'VSS' ? g.alpha : 1;
    }
    const c0 = 3 * Math.sqrt((2 * KB * this.o.T0) / g.m);
    this.scrMax.fill(this.K * Math.pow(c0, this.p));
  }

  /** sigma_T c_r for this gas and model */
  scr(cr: number): number {
    return this.K * Math.pow(cr, this.p);
  }

  private populate(): void {
    const { rng, o } = this,
      s = Math.sqrt((KB * o.T0) / this.gas.m),
      v = this.v3;
    for (let k = 0; k < o.particles; k++) {
      const i = this.n;
      this.x[i] = rng.next() * this.Lx;
      this.y[i] = rng.next() * this.Ly;
      this.z[i] = rng.next() * this.Lz;
      v[0] = s * rng.normal();
      v[1] = s * rng.normal();
      v[2] = s * rng.normal();
      if (o.init && o.init(rng, this.x[i], this.y[i], v) === false) continue; // rejected: leaves vacuum there
      this.vx[i] = v[0];
      this.vy[i] = v[1];
      this.vz[i] = v[2];
      this.n++;
    }
  }

  /** One complete DSMC time step. */
  /**
   * One time step. Samples are taken alternately before and after the collisions: stress and heat flux build up
   * in free flight and relax in the collisions, so a sample that is always taken after them is too low by a term
   * of first order in the time step. A function in place of `true` replaces the standard sampling.
   */
  step(sample: boolean | (() => void) = true): void {
    const take = () => (typeof sample === 'function' ? sample() : this.sample()),
      first = !!sample && (this.early = !this.early);
    this.move();
    this.inject();
    this.index();
    if (first) take();
    this.collide();
    if (sample && !first) take();
    this.steps++;
    this.time += this.dt;
  }

  // 1. free flight and boundary interactions ------------------------------------------------------
  move(): void {
    const { x, y, z, vx, vy, vz, Lx, Ly, Lz, dt } = this;
    const plates = this.plates.length > 0;
    for (let i = 0; i < this.n; i++) {
      const X = x[i] + vx[i] * dt,
        Y = y[i] + vy[i] * dt;
      let Z = z[i] + vz[i] * dt;
      Z -= Lz * Math.floor(Z / Lz);
      z[i] = Z;
      if (X >= 0 && X < Lx && Y >= 0 && Y < Ly && !plates) {
        x[i] = X;
        y[i] = Y;
      } else if (!this.carefulMove(i, dt)) {
        this.kill(i);
        i--;
      }
    }
    this.surfTime += dt;
  }

  /** Movement with collisions against sides and plates. Returns false if the simulator left the domain. */
  private carefulMove(i: number, dt: number): boolean {
    const { x, y, vx, vy, Lx, Ly } = this;
    let left = dt;
    for (let guard = 0; guard < 60; guard++) {
      const X = x[i] + vx[i] * left,
        Y = y[i] + vy[i] * left;
      let tb = left,
        hit = -1;
      if (X < 0) {
        const t = -x[i] / vx[i];
        if (t < tb) {
          tb = t;
          hit = 0;
        }
      } else if (X >= Lx) {
        const t = (Lx - x[i]) / vx[i];
        if (t <= tb) {
          tb = t;
          hit = 1;
        }
      }
      if (Y < 0) {
        const t = -y[i] / vy[i];
        if (t < tb) {
          tb = t;
          hit = 2;
        }
      } else if (Y >= Ly) {
        const t = (Ly - y[i]) / vy[i];
        if (t <= tb) {
          tb = t;
          hit = 3;
        }
      }
      for (let k = 0; k < this.plates.length; k++) {
        const P = this.plates[k],
          a = x[i] - P.x,
          b = X - P.x;
        if ((a < 0 && b >= 0) || (a > 0 && b <= 0)) {
          const t = -a / vx[i],
            yc = y[i] + vy[i] * t;
          if (yc >= P.y0 && yc <= P.y1 && t < tb) {
            tb = t;
            hit = 4 + k;
          }
        }
      }
      if (hit < 0) {
        x[i] = X;
        y[i] = Y;
        return true;
      }
      tb = Math.max(0, tb);
      x[i] += vx[i] * tb;
      y[i] += vy[i] * tb;
      left -= tb;
      if (hit >= 4) {
        this.hitPlate(i, hit - 4);
        continue;
      }
      const side = hit === 0 ? this.sides.x0 : hit === 1 ? this.sides.x1 : hit === 2 ? this.sides.y0 : this.sides.y1;
      if (side.kind === 'periodic') {
        if (hit === 0) x[i] = Lx * (1 - 1e-15);
        else if (hit === 1) x[i] = 0;
        else if (hit === 2) y[i] = Ly * (1 - 1e-15);
        else y[i] = 0;
        continue;
      }
      if (side.kind === 'vacuum' || side.kind === 'reservoir') return false;
      this.hitSide(i, hit, side);
      if (hit === 0) x[i] = 0;
      else if (hit === 1) x[i] = Lx * (1 - 1e-15);
      else if (hit === 2) y[i] = 0;
      else y[i] = Ly * (1 - 1e-15);
      if (left <= 0) return true;
    }
    x[i] = Math.min(Math.max(x[i], 0), Lx * (1 - 1e-12));
    y[i] = Math.min(Math.max(y[i], 0), Ly * (1 - 1e-12));
    return true;
  }

  private hitSide(i: number, hit: number, side: Side): void {
    const { vx, vy, vz } = this,
      w = this.w3,
      m = this.gas.m;
    this.wallHits++;
    this.lastWall[i] = this.steps;
    const ax = hit < 2 ? 0 : 1,
      sgn = hit % 2 === 0 ? 1 : -1;
    const s = ax === 0 ? this.y[i] / this.Ly : this.x[i] / this.Lx;
    const u = side.u ?? ZERO,
      f = side.profile ? side.profile(s) : 1;
    const ux = u[0] * f,
      uy = u[1] * f,
      uz = u[2] * f;
    const a0 = vx[i],
      a1 = vy[i],
      a2 = vz[i];
    if (side.kind === 'specular') {
      if (ax === 0) vx[i] = -a0;
      else vy[i] = -a1;
    } else {
      const sw = Math.sqrt((KB * (side.T ?? this.o.T0)) / m);
      if (ax === 0) {
        w[0] = sgn * (a0 - ux);
        w[1] = a1 - uy;
        w[2] = a2 - uz;
      } else {
        w[0] = sgn * (a1 - uy);
        w[1] = a0 - ux;
        w[2] = a2 - uz;
      }
      reflect(side.gsi ?? DIFFUSE, this.rng, w, sw);
      if (ax === 0) {
        vx[i] = sgn * w[0] + ux;
        vy[i] = w[1] + uy;
        vz[i] = w[2] + uz;
      } else {
        vy[i] = sgn * w[0] + uy;
        vx[i] = w[1] + ux;
        vz[i] = w[2] + uz;
      }
    }
    const S = this.surf[hit],
      nb = S.length / 5,
      b = Math.min(nb - 1, Math.floor(s * nb)) * 5;
    S[b]++;
    S[b + 1] += m * (a0 - vx[i]);
    S[b + 2] += m * (a1 - vy[i]);
    S[b + 3] += m * (a2 - vz[i]);
    S[b + 4] += 0.5 * m * (a0 * a0 + a1 * a1 + a2 * a2 - vx[i] ** 2 - vy[i] ** 2 - vz[i] ** 2);
  }

  private hitPlate(i: number, k: number): void {
    const P = this.plates[k],
      { vx, vy, vz } = this,
      w = this.w3,
      m = this.gas.m;
    this.wallHits++;
    this.lastWall[i] = this.steps;
    const fromLeft = vx[i] > 0,
      face = fromLeft ? P.left : P.right,
      sgn = fromLeft ? -1 : 1;
    const a0 = vx[i],
      e0 = a0 * a0 + vy[i] ** 2 + vz[i] ** 2;
    w[0] = sgn * a0;
    w[1] = vy[i];
    w[2] = vz[i];
    reflect(face.gsi ?? DIFFUSE, this.rng, w, Math.sqrt((KB * face.T) / m));
    vx[i] = sgn * w[0];
    vy[i] = w[1];
    vz[i] = w[2];
    this.x[i] = P.x + sgn * 1e-12 * this.Lx;
    const e1 = vx[i] ** 2 + vy[i] ** 2 + vz[i] ** 2;
    this.plateSum[k * 4 + (fromLeft ? 0 : 1)] += m * (a0 - vx[i]);
    this.plateSum[k * 4 + (fromLeft ? 2 : 3)] += 0.5 * m * (e0 - e1);
  }

  private kill(i: number): void {
    const l = --this.n;
    if (i !== l) {
      this.x[i] = this.x[l];
      this.y[i] = this.y[l];
      this.z[i] = this.z[l];
      this.vx[i] = this.vx[l];
      this.vy[i] = this.vy[l];
      this.vz[i] = this.vz[l];
      this.lastWall[i] = this.lastWall[l];
      this.lastHit[i] = this.lastHit[l];
    }
  }

  /** Molecules entering from reservoirs during the step, each with a random fraction of the step to fly. */
  inject(): void {
    const S = [this.sides.x0, this.sides.x1, this.sides.y0, this.sides.y1];
    for (let k = 0; k < 4; k++) {
      const q = S[k];
      if (q.kind !== 'reservoir') continue;
      const ax = k < 2 ? 0 : 1,
        sgn = k % 2 === 0 ? 1 : -1;
      const s = Math.sqrt((KB * (q.T ?? this.o.T0)) / this.gas.m),
        u = q.u ?? ZERO;
      const area = (ax === 0 ? this.Ly : this.Lx) * this.Lz;
      const un = sgn * u[ax];
      const want = (inflowFlux(q.n ?? this.o.n0, un, s) * area * this.dt) / this.Fnum + this.inflowRem[k];
      let add = Math.floor(want);
      this.inflowRem[k] = want - add;
      while (add-- > 0 && this.n < this.cap) {
        const i = this.n++;
        const vn = sampleInflowNormal(this.rng, un, s),
          f = this.rng.next() * this.dt;
        const t = this.rng.next();
        this.vz[i] = u[2] + s * this.rng.normal();
        this.z[i] = this.rng.next() * this.Lz;
        this.lastWall[i] = this.lastHit[i] = -1000;
        if (ax === 0) {
          this.vx[i] = sgn * vn;
          this.vy[i] = u[1] + s * this.rng.normal();
          this.x[i] = k === 0 ? 0 : this.Lx * (1 - 1e-15);
          this.y[i] = t * this.Ly;
        } else {
          this.vy[i] = sgn * vn;
          this.vx[i] = u[0] + s * this.rng.normal();
          this.y[i] = k === 2 ? 0 : this.Ly * (1 - 1e-15);
          this.x[i] = t * this.Lx;
        }
        if (!this.carefulMove(i, f)) this.n--;
      }
    }
  }

  // 2. indexing -------------------------------------------------------------------------------------
  index(): void {
    const { x, y, cell, start, order, nx, ny } = this,
      n = this.n;
    const fx = nx / this.Lx,
      fy = ny / this.Ly;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      let a = (x[i] * fx) | 0,
        b = (y[i] * fy) | 0;
      if (a >= nx) a = nx - 1;
      if (b >= ny) b = ny - 1;
      const c = b * nx + a;
      cell[i] = c;
      start[c + 1]++;
    }
    for (let c = 0; c < this.nc; c++) start[c + 1] += start[c];
    const fill = this.fill ?? (this.fill = new Int32Array(this.nc));
    fill.set(start.subarray(0, this.nc));
    for (let i = 0; i < n; i++) order[fill[cell[i]]++] = i;
  }
  private fill: Int32Array | null = null;

  // 3. collisions -----------------------------------------------------------------------------------
  collide(): void {
    if (this.scheme === 'SBT') {
      for (let c = 0; c < this.nc; c++) this.sbtCell(c);
      return;
    }
    const { start, rng, scrMax } = this,
      f = (this.Fnum * this.dt) / this.Vc;
    for (let c = 0; c < this.nc; c++) {
      const N = start[c + 1] - start[c];
      if (N < 2) continue;
      const nu = 0.5 * N * (N - 1) * f * scrMax[c]; // expected candidates in this step
      if (this.scheme === 'NTC') {
        const w = nu + this.rem[c];
        let k = Math.floor(w);
        this.rem[c] = w - k;
        while (k-- > 0) this.candidate(c, N);
      } else {
        // majorant frequency scheme: exponential waiting times, so the number of trials is Poisson
        let t = -Math.log(rng.open()) / nu;
        while (t < 1) {
          this.candidate(c, N);
          t -= Math.log(rng.open()) / nu;
        }
      }
    }
  }

  private candidate(c: number, N: number): void {
    const { start, order, rng } = this,
      s = start[c];
    const a = (rng.next() * N) | 0;
    let b = (rng.next() * (N - 1)) | 0;
    if (b >= a) b++;
    const i = order[s + a],
      j = order[s + b];
    const gx = this.vx[i] - this.vx[j],
      gy = this.vy[i] - this.vy[j],
      gz = this.vz[i] - this.vz[j];
    const cr = Math.sqrt(gx * gx + gy * gy + gz * gz);
    const q = this.p === 1 ? this.K * cr : this.K * Math.pow(cr, this.p);
    this.candidates++;
    const pr = q / this.scrMax[c];
    const hit = rng.next() < pr;
    if (this.trace) this.trace.push({ cell: c, i, j, p: Math.min(1, pr), hit });
    if (q > this.scrMax[c]) this.scrMax[c] = q;
    if (hit) this.scatter(i, j, gx, gy, gz, cr, c);
  }

  private sbtCell(c: number): void {
    const { start, order, rng } = this,
      s = start[c],
      N = start[c + 1] - s,
      f = (this.Fnum * this.dt) / this.Vc;
    // the list order must be random, because pairs are formed with later members of the list
    for (let a = N - 1; a > 0; a--) {
      const b = (rng.next() * (a + 1)) | 0;
      const t = order[s + a];
      order[s + a] = order[s + b];
      order[s + b] = t;
    }
    for (let a = 0; a < N - 1; a++) {
      const k = N - 1 - a,
        i = order[s + a],
        j = order[s + a + 1 + ((rng.next() * k) | 0)];
      const gx = this.vx[i] - this.vx[j],
        gy = this.vy[i] - this.vy[j],
        gz = this.vz[i] - this.vz[j];
      const cr = Math.sqrt(gx * gx + gy * gy + gz * gz),
        W = k * f * this.scr(cr);
      this.candidates++;
      const hit = rng.next() < W;
      if (this.trace) this.trace.push({ cell: c, i, j, p: Math.min(1, W), hit });
      if (hit) this.scatter(i, j, gx, gy, gz, cr, c);
    }
  }

  private scatter(i: number, j: number, gx: number, gy: number, gz: number, cr: number, c: number): void {
    const { vx, vy, vz, rng } = this;
    const mx = 0.5 * (vx[i] + vx[j]),
      my = 0.5 * (vy[i] + vy[j]),
      mz = 0.5 * (vz[i] + vz[j]);
    const e = 2 * Math.PI * rng.next();
    let hx: number, hy: number, hz: number;
    if (this.alpha === 1) {
      const cc = 2 * rng.next() - 1,
        ss = Math.sqrt(1 - cc * cc);
      hx = cr * cc;
      hy = cr * ss * Math.cos(e);
      hz = cr * ss * Math.sin(e);
    } else {
      const cc = 2 * Math.pow(rng.next(), 1 / this.alpha) - 1,
        ss = Math.sqrt(Math.max(0, 1 - cc * cc));
      const d = Math.sqrt(gy * gy + gz * gz),
        ce = Math.cos(e),
        se = Math.sin(e);
      if (d > 1e-9 * cr) {
        hx = cc * gx + ss * se * d;
        hy = cc * gy + (ss * (cr * gz * ce - gx * gy * se)) / d;
        hz = cc * gz - (ss * (cr * gy * ce + gx * gz * se)) / d;
      } else {
        hx = cc * gx;
        hy = cr * ss * ce;
        hz = cr * ss * se;
      }
    }
    vx[i] = mx + 0.5 * hx;
    vy[i] = my + 0.5 * hy;
    vz[i] = mz + 0.5 * hz;
    vx[j] = mx - 0.5 * hx;
    vy[j] = my - 0.5 * hy;
    vz[j] = mz - 0.5 * hz;
    this.collisions++;
    this.colCell[c]++;
    this.lastHit[i] = this.lastHit[j] = this.steps;
  }

  // 4. sampling -------------------------------------------------------------------------------------
  sample(): void {
    const { cell, vx, vy, vz, M } = this;
    for (let i = 0; i < this.n; i++) {
      const k = cell[i] * NM,
        a = vx[i],
        b = vy[i],
        c = vz[i],
        q = a * a + b * b + c * c;
      M[k]++;
      M[k + 1] += a;
      M[k + 2] += b;
      M[k + 3] += c;
      M[k + 4] += a * a;
      M[k + 5] += b * b;
      M[k + 6] += c * c;
      M[k + 7] += a * b;
      M[k + 8] += a * c;
      M[k + 9] += b * c;
      M[k + 10] += q * a;
      M[k + 11] += q * b;
      M[k + 12] += q * c;
      M[k + 13] += q * q;
    }
    this.samples++;
  }
  resetSampling(): void {
    this.M.fill(0);
    this.samples = 0;
    this.colCell.fill(0);
    this.candidates = 0;
    this.collisions = 0;
    this.wallHits = 0;
    for (const s of this.surf) s.fill(0);
    this.plateSum.fill(0);
    this.surfTime = 0;
  }

  /** Macroscopic state of one cell from the accumulated moments. */
  field(c: number): CellState {
    return cellState(this.M, c * NM, this.samples, this.Fnum / this.Vc, this.gas.m);
  }

  /** Conserved totals of the simulators. */
  totals(): { n: number; px: number; py: number; pz: number; e: number } {
    let px = 0,
      py = 0,
      pz = 0,
      e = 0;
    const m = this.gas.m;
    for (let i = 0; i < this.n; i++) {
      px += this.vx[i];
      py += this.vy[i];
      pz += this.vz[i];
      e += this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2;
    }
    return { n: this.n, px: px * m, py: py * m, pz: pz * m, e: 0.5 * m * e };
  }
}

const ZERO: [number, number, number] = [0, 0, 0];
const DIFFUSE: GsiModel = { kind: 'diffuse' };

export interface CellState {
  n: number;
  u: number;
  v: number;
  w: number;
  T: number;
  p: number;
  sxx: number;
  syy: number;
  szz: number;
  sxy: number;
  sxz: number;
  syz: number; // viscous stress P_ij - p delta_ij
  qx: number;
  qy: number;
  qz: number;
}
/** Moments to macroscopic quantities. w = Fnum/Vc converts particles per sample to number density. */
export function cellState(M: ArrayLike<number>, k: number, samples: number, w: number, m: number): CellState {
  const N = M[k];
  if (N < 1 || samples < 1)
    return {
      n: 0,
      u: 0,
      v: 0,
      w: 0,
      T: 0,
      p: 0,
      sxx: 0,
      syy: 0,
      szz: 0,
      sxy: 0,
      sxz: 0,
      syz: 0,
      qx: 0,
      qy: 0,
      qz: 0,
    };
  const n = (N / samples) * w,
    u = M[k + 1] / N,
    v = M[k + 2] / N,
    z = M[k + 3] / N;
  const cxx = M[k + 4] / N - u * u,
    cyy = M[k + 5] / N - v * v,
    czz = M[k + 6] / N - z * z;
  const cxy = M[k + 7] / N - u * v,
    cxz = M[k + 8] / N - u * z,
    cyz = M[k + 9] / N - v * z;
  const th = (cxx + cyy + czz) / 3,
    rho = n * m,
    u2 = u * u + v * v + z * z;
  const e2 = (M[k + 4] + M[k + 5] + M[k + 6]) / N; // mean v^2
  // <c^2 c_i> = <v^2 v_i> - u_i <v^2> - 2 u_j <v_i v_j> + 2 u_i u^2   (after expanding c = v - u)
  const q = (raw: number, ui: number, sum: number) => 0.5 * rho * (raw / N - ui * e2 - 2 * sum + 2 * ui * u2);
  const vxx = M[k + 4] / N,
    vyy = M[k + 5] / N,
    vzz = M[k + 6] / N,
    vxy = M[k + 7] / N,
    vxz = M[k + 8] / N,
    vyz = M[k + 9] / N;
  return {
    n,
    u,
    v,
    w: z,
    T: (m * th) / KB,
    p: rho * th,
    sxx: rho * (cxx - th),
    syy: rho * (cyy - th),
    szz: rho * (czz - th),
    sxy: rho * cxy,
    sxz: rho * cxz,
    syz: rho * cyz,
    qx: q(M[k + 10], u, u * vxx + v * vxy + z * vxz),
    qy: q(M[k + 11], v, u * vxy + v * vyy + z * vyz),
    qz: q(M[k + 12], z, u * vxz + v * vyz + z * vzz),
  };
}

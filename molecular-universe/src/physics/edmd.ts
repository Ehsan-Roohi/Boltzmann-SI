import { Rng } from './rng';
import { sampleFluxNormal } from './maxwell';

/**
 * Event-driven molecular dynamics of hard spheres.
 *
 * Each sphere is ONE PHYSICAL MOLECULE. Between collisions a molecule moves in a straight line, so
 * nothing is integrated: the time of the next event is solved exactly from a quadratic equation, the
 * molecule is carried to that instant, and the collision is evaluated once. Energy and momentum are
 * conserved to round-off and there is no time step.
 *
 * Algorithm: asynchronous particles with local clocks, a cell list, one scheduled event per particle
 * and an indexed binary heap (Rapaport 1980; Lubachevsky 1991).
 *
 * Units: nanometre, picosecond, and mass in units of 1e-27 kg. Velocity is nm/ps = km/s.
 * Energy (1e-27 kg)(nm/ps)^2 = 1e-21 J.
 */

export type WallKind = 'periodic' | 'specular' | 'diffuse';
export interface EdmdWall {
  kind: WallKind;
  s?: number;
  u?: [number, number, number];
} // s = sqrt(kT_w) scale: velocity std for unit mass

export interface CollisionRecord {
  t: number;
  i: number;
  j: number; // j < 0 for wall hits
  /** unwrapped position of molecule i at the event */
  x: number;
  y: number;
  z: number;
  /** velocities of i before and after */
  b: [number, number, number];
  a: [number, number, number];
  /** velocities of j before and after */
  jb?: [number, number, number];
  ja?: [number, number, number];
  /** unit vector from i to j at contact */
  k?: [number, number, number];
}

const NONE = -100;
const HUGE = 1e300;

export interface EdmdOptions {
  n: number;
  L: [number, number, number]; // nm
  /** periodic flag or wall description for each axis: [low, high] */
  walls?: [[EdmdWall, EdmdWall], [EdmdWall, EdmdWall], [EdmdWall, EdmdWall]];
  seed?: number;
  cellSize?: number;
}

/** Hard spheres in a box. advance() moves the gas to a given time from collision to collision. */
export class Edmd {
  readonly n: number;
  L: [number, number, number];
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  vz: Float64Array;
  /** local time of each molecule */
  tl: Float64Array;
  /** periodic image counters, to unwrap trajectories */
  ix: Int32Array;
  iy: Int32Array;
  iz: Int32Array;
  r: Float64Array;
  m: Float64Array;
  sp: Uint8Array;
  /** molecule-molecule collisions suffered by each molecule */
  nc: Uint32Array;
  time = 0;
  collisions = 0;
  wallHits = 0;
  /** sum over molecules of |v| dt, for the measured mean free path */
  pathSum = 0;
  rng: Rng;
  walls: [[EdmdWall, EdmdWall], [EdmdWall, EdmdWall], [EdmdWall, EdmdWall]];
  /** optional specular partition at x = partition */
  partition: number | null = null;
  /** molecule whose collisions are reported */
  watch = -1;
  onWatch: ((c: CollisionRecord) => void) | null = null;
  onCollision: ((i: number, j: number, t: number) => void) | null = null;
  /** momentum (1e-27 kg nm/ps) and energy (1e-21 J) delivered to each wall, indexed axis*2+side */
  wallImpulse = new Float64Array(18);
  wallEnergy = new Float64Array(6);

  private nx = 1;
  private ny = 1;
  private nz = 1;
  private cx = 1;
  private cy = 1;
  private cz = 1;
  private head!: Int32Array;
  private nxt: Int32Array;
  private prv: Int32Array;
  private cell: Int32Array;
  private evT: Float64Array;
  private evP: Int32Array;
  private evC: Uint32Array; // event time, partner, partner stamp
  private colT: Float64Array;
  private colP: Int32Array;
  private colC: Uint32Array; // earliest known collision, kept across cell crossings
  private stamp: Uint32Array;
  private heap: Int32Array;
  private pos: Int32Array;
  private cellSize: number;
  private per0 = true;
  private per1 = true;
  private per2 = true;
  private tmp = new Float64Array(3);
  /** when false, spheres pass through one another (collisionless gas, for comparison) */
  collide = true;

  constructor(o: EdmdOptions) {
    const n = (this.n = o.n);
    this.L = [...o.L];
    const P: EdmdWall = { kind: 'periodic' };
    this.walls = o.walls ?? [
      [P, P],
      [P, P],
      [P, P],
    ];
    this.rng = new Rng(o.seed ?? 1);
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.z = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.vz = new Float64Array(n);
    this.tl = new Float64Array(n);
    this.ix = new Int32Array(n);
    this.iy = new Int32Array(n);
    this.iz = new Int32Array(n);
    this.r = new Float64Array(n);
    this.m = new Float64Array(n);
    this.sp = new Uint8Array(n);
    this.nc = new Uint32Array(n);
    this.nxt = new Int32Array(n);
    this.prv = new Int32Array(n);
    this.cell = new Int32Array(n);
    this.evT = new Float64Array(n);
    this.evP = new Int32Array(n);
    this.evC = new Uint32Array(n);
    this.colT = new Float64Array(n).fill(HUGE);
    this.colP = new Int32Array(n).fill(NONE);
    this.colC = new Uint32Array(n);
    this.stamp = new Uint32Array(n);
    this.heap = new Int32Array(n);
    this.pos = new Int32Array(n);
    this.cellSize = o.cellSize ?? 0;
  }

  /** Random positions without overlap, inside the box or a sub-box. */
  placeRandom(lo?: [number, number, number], hi?: [number, number, number]): void {
    const L = this.L,
      a = lo ?? [0, 0, 0],
      b = hi ?? L;
    let dmax = 0;
    for (let i = 0; i < this.n; i++) dmax = Math.max(dmax, 2 * this.r[i]);
    const g = Math.max(dmax, Math.cbrt(((b[0] - a[0]) * (b[1] - a[1]) * (b[2] - a[2])) / Math.max(1, this.n)));
    const mx = Math.max(1, Math.floor(L[0] / g)),
      my = Math.max(1, Math.floor(L[1] / g)),
      mz = Math.max(1, Math.floor(L[2] / g));
    const bins = new Map<number, number[]>();
    const per = [0, 1, 2].map((k) => this.walls[k][0].kind === 'periodic');
    const rng = this.rng;
    for (let i = 0; i < this.n; i++) {
      const ri = this.r[i];
      const pad = [0, 1, 2].map((k) => (per[k] && !lo ? 0 : ri * 1.0001));
      let ok = false,
        tries = 0;
      while (!ok) {
        if (++tries > 20000) throw new Error('Edmd: gas too dense to place at random');
        const X = a[0] + pad[0] + rng.next() * (b[0] - a[0] - 2 * pad[0]);
        const Y = a[1] + pad[1] + rng.next() * (b[1] - a[1] - 2 * pad[1]);
        const Z = a[2] + pad[2] + rng.next() * (b[2] - a[2] - 2 * pad[2]);
        const bx = Math.min(mx - 1, Math.floor((X / L[0]) * mx));
        const by = Math.min(my - 1, Math.floor((Y / L[1]) * my));
        const bz = Math.min(mz - 1, Math.floor((Z / L[2]) * mz));
        ok = true;
        for (let dx = -1; dx <= 1 && ok; dx++)
          for (let dy = -1; dy <= 1 && ok; dy++)
            for (let dz = -1; dz <= 1 && ok; dz++) {
              const k = ((bx + dx + mx) % mx) * my * mz + ((by + dy + my) % my) * mz + ((bz + dz + mz) % mz);
              const list = bins.get(k);
              if (!list) continue;
              for (const j of list) {
                let ex = X - this.x[j],
                  ey = Y - this.y[j],
                  ez = Z - this.z[j];
                if (per[0]) ex -= L[0] * Math.round(ex / L[0]);
                if (per[1]) ey -= L[1] * Math.round(ey / L[1]);
                if (per[2]) ez -= L[2] * Math.round(ez / L[2]);
                const s = ri + this.r[j];
                if (ex * ex + ey * ey + ez * ez < s * s * 1.0002) {
                  ok = false;
                  break;
                }
              }
            }
        if (ok) {
          this.x[i] = X;
          this.y[i] = Y;
          this.z[i] = Z;
          const k = bx * my * mz + by * mz + bz;
          const list = bins.get(k);
          if (list) list.push(i);
          else bins.set(k, [i]);
        }
      }
    }
  }

  /** Maxwellian velocities at kT (1e-21 J), then remove the drift and set the energy exactly if asked. */
  thermalise(kT: number, exact = true): void {
    for (let i = 0; i < this.n; i++) {
      const s = Math.sqrt(kT / this.m[i]);
      this.vx[i] = s * this.rng.normal();
      this.vy[i] = s * this.rng.normal();
      this.vz[i] = s * this.rng.normal();
    }
    if (exact) {
      this.removeDrift();
      this.rescaleTo(kT);
    }
  }
  removeDrift(): void {
    let px = 0,
      py = 0,
      pz = 0,
      M = 0;
    for (let i = 0; i < this.n; i++) {
      const m = this.m[i];
      px += m * this.vx[i];
      py += m * this.vy[i];
      pz += m * this.vz[i];
      M += m;
    }
    px /= M;
    py /= M;
    pz /= M;
    for (let i = 0; i < this.n; i++) {
      this.vx[i] -= px;
      this.vy[i] -= py;
      this.vz[i] -= pz;
    }
  }
  rescaleTo(kT: number): void {
    const f = Math.sqrt((1.5 * this.n * kT) / this.kineticEnergy());
    for (let i = 0; i < this.n; i++) {
      this.vx[i] *= f;
      this.vy[i] *= f;
      this.vz[i] *= f;
    }
  }

  /** Build cells and schedule every molecule. Call after positions, velocities or walls change. */
  start(): void {
    this.sync();
    const [Lx, Ly, Lz] = this.L;
    let dmax = 0;
    for (let i = 0; i < this.n; i++) dmax = Math.max(dmax, 2 * this.r[i]);
    const ideal = this.cellSize || Math.cbrt((Lx * Ly * Lz) / Math.max(1, this.n));
    const size = Math.max(ideal, dmax * 1.001);
    const per = this.walls.map((w) => w[0].kind === 'periodic');
    this.per0 = per[0];
    this.per1 = per[1];
    this.per2 = per[2];
    // periodic axes need at least three cells so that neighbours are distinct
    const count = (L: number, p: boolean) => Math.max(p ? 3 : 1, Math.min(256, Math.floor(L / size)));
    this.nx = count(Lx, per[0]);
    this.ny = count(Ly, per[1]);
    this.nz = count(Lz, per[2]);
    this.cx = Lx / this.nx;
    this.cy = Ly / this.ny;
    this.cz = Lz / this.nz;
    this.head = new Int32Array(this.nx * this.ny * this.nz).fill(-1);
    for (let i = 0; i < this.n; i++) {
      const a = Math.min(this.nx - 1, Math.max(0, Math.floor(this.x[i] / this.cx)));
      const b = Math.min(this.ny - 1, Math.max(0, Math.floor(this.y[i] / this.cy)));
      const c = Math.min(this.nz - 1, Math.max(0, Math.floor(this.z[i] / this.cz)));
      this.insert(i, (a * this.ny + b) * this.nz + c);
    }
    for (let i = 0; i < this.n; i++) {
      this.evT[i] = HUGE;
      this.evP[i] = NONE;
      this.colT[i] = HUGE;
      this.colP[i] = NONE;
      this.heap[i] = i;
      this.pos[i] = i;
    }
    for (let i = 0; i < this.n; i++) this.predict(i);
  }

  private insert(i: number, c: number): void {
    const h = this.head[c];
    this.cell[i] = c;
    this.prv[i] = -1;
    this.nxt[i] = h;
    if (h >= 0) this.prv[h] = i;
    this.head[c] = i;
  }
  private remove(i: number): void {
    const p = this.prv[i],
      q = this.nxt[i];
    if (p >= 0) this.nxt[p] = q;
    else this.head[this.cell[i]] = q;
    if (q >= 0) this.prv[q] = p;
  }

  // indexed heap keyed by evT
  private up(k: number): void {
    const h = this.heap,
      p = this.pos,
      t = this.evT;
    const i = h[k],
      ti = t[i];
    while (k > 0) {
      const q = (k - 1) >> 1,
        j = h[q];
      if (t[j] <= ti) break;
      h[k] = j;
      p[j] = k;
      k = q;
    }
    h[k] = i;
    p[i] = k;
  }
  private down(k: number): void {
    const h = this.heap,
      p = this.pos,
      t = this.evT,
      n = this.n;
    const i = h[k],
      ti = t[i];
    for (;;) {
      let c = 2 * k + 1;
      if (c >= n) break;
      if (c + 1 < n && t[h[c + 1]] < t[h[c]]) c++;
      const j = h[c];
      if (t[j] >= ti) break;
      h[k] = j;
      p[j] = k;
      k = c;
    }
    h[k] = i;
    p[i] = k;
  }
  private schedule(i: number, t: number, partner: number, stamp: number): void {
    const old = this.evT[i];
    this.evT[i] = t;
    this.evP[i] = partner;
    this.evC[i] = stamp;
    if (t < old) this.up(this.pos[i]);
    else this.down(this.pos[i]);
  }

  /** Advance molecule i to time t. */
  private drift(i: number, t: number): void {
    const dt = t - this.tl[i];
    if (dt !== 0) {
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += this.vz[i] * dt;
      this.pathSum += Math.sqrt(this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2) * dt;
      this.tl[i] = t;
    }
  }

  /**
   * Earliest event of molecule i, which must be at its own local time.
   * face = -1 searches all 27 neighbouring cells. After a cell crossing only the nine cells that came
   * into view are searched, because the best collision found earlier is still on record.
   */
  private predict(i: number, face = -1): void {
    const t0 = this.tl[i];
    const xi = this.x[i],
      yi = this.y[i],
      zi = this.z[i];
    const ux = this.vx[i],
      uy = this.vy[i],
      uz = this.vz[i];
    const c = this.cell[i];
    const ny = this.ny,
      nz = this.nz,
      nx = this.nx;
    const a = (c / (ny * nz)) | 0,
      b = ((c / nz) | 0) % ny,
      d = c % nz;
    const L = this.L,
      ri = this.r[i],
      L0 = L[0],
      L1 = L[1],
      L2 = L[2];
    const px = this.per0,
      py = this.per1,
      pz = this.per2;
    let best = HUGE,
      who = NONE,
      dt = 0;
    if (ux > 0) {
      if (a === nx - 1 && !px) {
        dt = (L0 - ri - xi) / ux;
        who = -12;
      } else {
        dt = ((a + 1) * this.cx - xi) / ux;
        who = -2;
      }
      best = dt > 0 ? dt : 0;
    } else if (ux < 0) {
      if (a === 0 && !px) {
        dt = (ri - xi) / ux;
        who = -11;
      } else {
        dt = (a * this.cx - xi) / ux;
        who = -1;
      }
      best = dt > 0 ? dt : 0;
    }
    if (uy > 0) {
      if (b === ny - 1 && !py) {
        dt = (L1 - ri - yi) / uy;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -14;
        }
      } else {
        dt = ((b + 1) * this.cy - yi) / uy;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -4;
        }
      }
    } else if (uy < 0) {
      if (b === 0 && !py) {
        dt = (ri - yi) / uy;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -13;
        }
      } else {
        dt = (b * this.cy - yi) / uy;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -3;
        }
      }
    }
    if (uz > 0) {
      if (d === nz - 1 && !pz) {
        dt = (L2 - ri - zi) / uz;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -16;
        }
      } else {
        dt = ((d + 1) * this.cz - zi) / uz;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -6;
        }
      }
    } else if (uz < 0) {
      if (d === 0 && !pz) {
        dt = (ri - zi) / uz;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -15;
        }
      } else {
        dt = (d * this.cz - zi) / uz;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -5;
        }
      }
    }
    if (this.partition !== null) {
      const X = this.partition;
      if (ux > 0 && xi < X) {
        dt = (X - ri - xi) / ux;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -21;
        }
      } else if (ux < 0 && xi > X) {
        dt = (X + ri - xi) / ux;
        if (dt < best) {
          best = dt > 0 ? dt : 0;
          who = -21;
        }
      }
    }
    if (this.collide) {
      const x = this.x,
        y = this.y,
        z = this.z,
        vx = this.vx,
        vy = this.vy,
        vz = this.vz,
        tl = this.tl,
        r = this.r,
        nxt = this.nxt,
        head = this.head;
      let cT = HUGE,
        cP = NONE,
        cC = 0;
      let a0 = -1,
        a1 = 1,
        b0 = -1,
        b1 = 1,
        d0 = -1,
        d1 = 1;
      if (face >= 0) {
        if (this.colP[i] >= 0 && this.colC[i] !== this.stamp[this.colP[i]])
          face = -1; // stale record: search everything
        else {
          cT = this.colT[i];
          cP = this.colP[i];
          cC = this.colC[i];
          if (face === 0) a1 = -1;
          else if (face === 1) a0 = 1;
          else if (face === 2) b1 = -1;
          else if (face === 3) b0 = 1;
          else if (face === 4) d1 = -1;
          else d0 = 1;
        }
      }
      for (let da = a0; da <= a1; da++) {
        let A = a + da,
          ox = -xi;
        if (A < 0) {
          if (!px) continue;
          A += nx;
          ox -= L0;
        } else if (A >= nx) {
          if (!px) continue;
          A -= nx;
          ox += L0;
        }
        for (let db = b0; db <= b1; db++) {
          let B = b + db,
            oy = -yi;
          if (B < 0) {
            if (!py) continue;
            B += ny;
            oy -= L1;
          } else if (B >= ny) {
            if (!py) continue;
            B -= ny;
            oy += L1;
          }
          const AB = (A * ny + B) * nz;
          for (let dd = d0; dd <= d1; dd++) {
            let D = d + dd,
              oz = -zi;
            if (D < 0) {
              if (!pz) continue;
              D += nz;
              oz -= L2;
            } else if (D >= nz) {
              if (!pz) continue;
              D -= nz;
              oz += L2;
            }
            for (let j = head[AB + D]; j >= 0; j = nxt[j]) {
              if (j === i) continue;
              const dtj = t0 - tl[j];
              const qx = vx[j],
                qy = vy[j],
                qz = vz[j];
              const wx = qx - ux,
                wy = qy - uy,
                wz = qz - uz;
              const rx = x[j] + qx * dtj + ox,
                ry = y[j] + qy * dtj + oy,
                rz = z[j] + qz * dtj + oz;
              const bb = rx * wx + ry * wy + rz * wz;
              if (bb >= 0) continue; // receding
              const vv = wx * wx + wy * wy + wz * wz;
              const s = ri + r[j];
              const cc = rx * rx + ry * ry + rz * rz - s * s;
              const disc = bb * bb - vv * cc;
              if (disc <= 0) continue; // miss
              const tc = t0 + (cc <= 0 ? 0 : cc / (-bb + Math.sqrt(disc)));
              if (tc < cT) {
                cT = tc;
                cP = j;
                cC = this.stamp[j];
              }
            }
          }
        }
      }
      this.colT[i] = cT;
      this.colP[i] = cP;
      this.colC[i] = cC;
      if (cP >= 0 && cT <= t0 + best) {
        this.schedule(i, cT, cP, cC);
        if (cT < this.evT[cP]) {
          // the partner adopts an event earlier than its own
          this.colT[cP] = cT;
          this.colP[cP] = i;
          this.colC[cP] = this.stamp[i];
          this.schedule(cP, cT, i, this.stamp[i]);
        }
        return;
      }
    }
    this.schedule(i, t0 + best, who, 0);
  }

  /** Process all events up to time t. Returns the number of molecular collisions performed. */
  advance(t: number, maxEvents = Infinity, stopAtWatch = false): number {
    let done = 0,
      events = 0;
    const T = this.evT,
      H = this.heap;
    while (T[H[0]] <= t) {
      if (events++ >= maxEvents) return done;
      const i = H[0],
        te = T[i],
        p = this.evP[i];
      if (p >= 0) {
        if (this.evC[i] !== this.stamp[p]) {
          this.drift(i, te);
          this.predict(i);
          continue;
        }
        this.drift(i, te);
        this.drift(p, te);
        this.bounce(i, p, te);
        done++;
        this.evT[i] = te;
        this.evT[p] = te; // keep the heap consistent before rescheduling
        this.up(this.pos[p]);
        this.predict(i);
        this.predict(p);
        // Stop only after both particles have their next events scheduled.
        if (stopAtWatch && (i === this.watch || p === this.watch)) {
          this.time = te;
          this.collisions += done;
          return done;
        }
      } else if (p > -10) {
        this.drift(i, te);
        this.cross(i, -p - 1);
        this.predict(i, -p - 1);
      } else if (p > -20) {
        this.drift(i, te);
        this.wall(i, -p - 11, te);
        this.predict(i);
      } else if (p === -21) {
        this.drift(i, te);
        const b: [number, number, number] = [this.vx[i], this.vy[i], this.vz[i]];
        this.vx[i] = -this.vx[i];
        this.stamp[i]++;
        if (this.watch === i) this.report(i, -21, te, b);
        this.predict(i);
      } else {
        this.drift(i, te);
        this.predict(i);
        if (this.evP[i] === NONE) {
          this.schedule(i, HUGE, NONE, 0);
        }
      }
      this.time = te;
    }
    this.time = t;
    this.collisions += done;
    return done;
  }

  private bounce(i: number, j: number, t: number): void {
    const L = this.L,
      W = this.walls;
    let rx = this.x[j] - this.x[i],
      ry = this.y[j] - this.y[i],
      rz = this.z[j] - this.z[i];
    if (W[0][0].kind === 'periodic') rx -= L[0] * Math.round(rx / L[0]);
    if (W[1][0].kind === 'periodic') ry -= L[1] * Math.round(ry / L[1]);
    if (W[2][0].kind === 'periodic') rz -= L[2] * Math.round(rz / L[2]);
    const inv = 1 / Math.sqrt(rx * rx + ry * ry + rz * rz);
    const kx = rx * inv,
      ky = ry * inv,
      kz = rz * inv;
    const mi = this.m[i],
      mj = this.m[j];
    const vn = (this.vx[j] - this.vx[i]) * kx + (this.vy[j] - this.vy[i]) * ky + (this.vz[j] - this.vz[i]) * kz;
    const J = (2 * mi * mj * vn) / (mi + mj);
    const w = this.watch;
    const watched = w === i || w === j;
    let bi: [number, number, number] | null = null,
      bj: [number, number, number] | null = null;
    if (watched) {
      bi = [this.vx[i], this.vy[i], this.vz[i]];
      bj = [this.vx[j], this.vy[j], this.vz[j]];
    }
    const ai = J / mi,
      aj = J / mj;
    this.vx[i] += ai * kx;
    this.vy[i] += ai * ky;
    this.vz[i] += ai * kz;
    this.vx[j] -= aj * kx;
    this.vy[j] -= aj * ky;
    this.vz[j] -= aj * kz;
    this.nc[i]++;
    this.nc[j]++;
    this.stamp[i]++;
    this.stamp[j]++;
    if (watched && this.onWatch) {
      if (w === i)
        this.onWatch({
          t,
          i,
          j,
          ...this.unwrapped(i),
          b: bi!,
          a: [this.vx[i], this.vy[i], this.vz[i]],
          jb: bj!,
          ja: [this.vx[j], this.vy[j], this.vz[j]],
          k: [kx, ky, kz],
        });
      else
        this.onWatch({
          t,
          i: j,
          j: i,
          ...this.unwrapped(j),
          b: bj!,
          a: [this.vx[j], this.vy[j], this.vz[j]],
          jb: bi!,
          ja: [this.vx[i], this.vy[i], this.vz[i]],
          k: [-kx, -ky, -kz],
        });
    }
    if (this.onCollision) this.onCollision(i, j, t);
  }

  private unwrapped(i: number) {
    return {
      x: this.x[i] + this.ix[i] * this.L[0],
      y: this.y[i] + this.iy[i] * this.L[1],
      z: this.z[i] + this.iz[i] * this.L[2],
    };
  }
  private report(i: number, code: number, t: number, b: [number, number, number]): void {
    if (this.onWatch)
      this.onWatch({ t, i, j: code, ...this.unwrapped(i), b, a: [this.vx[i], this.vy[i], this.vz[i]] });
  }

  private cross(i: number, face: number): void {
    const c = this.cell[i],
      ny = this.ny,
      nz = this.nz,
      nx = this.nx;
    let a = (c / (ny * nz)) | 0,
      b = ((c / nz) | 0) % ny,
      d = c % nz;
    this.remove(i);
    switch (face) {
      case 0:
        a--;
        if (a < 0) {
          a = nx - 1;
          this.x[i] = this.L[0];
          this.ix[i]--;
        } else this.x[i] = (a + 1) * this.cx;
        break;
      case 1:
        a++;
        if (a === nx) {
          a = 0;
          this.x[i] = 0;
          this.ix[i]++;
        } else this.x[i] = a * this.cx;
        break;
      case 2:
        b--;
        if (b < 0) {
          b = ny - 1;
          this.y[i] = this.L[1];
          this.iy[i]--;
        } else this.y[i] = (b + 1) * this.cy;
        break;
      case 3:
        b++;
        if (b === ny) {
          b = 0;
          this.y[i] = 0;
          this.iy[i]++;
        } else this.y[i] = b * this.cy;
        break;
      case 4:
        d--;
        if (d < 0) {
          d = nz - 1;
          this.z[i] = this.L[2];
          this.iz[i]--;
        } else this.z[i] = (d + 1) * this.cz;
        break;
      case 5:
        d++;
        if (d === nz) {
          d = 0;
          this.z[i] = 0;
          this.iz[i]++;
        } else this.z[i] = d * this.cz;
        break;
    }
    this.insert(i, (a * ny + b) * nz + d);
  }

  private wall(i: number, code: number, t: number): void {
    const ax = code >> 1,
      side = code & 1;
    const w = this.walls[ax][side];
    const v = [this.vx, this.vy, this.vz];
    const b: [number, number, number] = [this.vx[i], this.vy[i], this.vz[i]];
    const n = side === 0 ? 1 : -1; // inward normal
    if (w.kind === 'specular') v[ax][i] = -v[ax][i];
    else {
      const s = (w.s ?? 1) / Math.sqrt(this.m[i]),
        u = w.u ?? [0, 0, 0];
      for (let k = 0; k < 3; k++) v[k][i] = u[k] + s * this.rng.normal();
      v[ax][i] = n * sampleFluxNormal(this.rng, s);
    }
    const m = this.m[i];
    this.tmp[0] = this.vx[i];
    this.tmp[1] = this.vy[i];
    this.tmp[2] = this.vz[i];
    let e = 0;
    for (let k = 0; k < 3; k++) {
      this.wallImpulse[code * 3 + k] += m * (b[k] - this.tmp[k]);
      e += 0.5 * m * (b[k] ** 2 - this.tmp[k] ** 2);
    }
    this.wallEnergy[code] += e;
    this.wallHits++;
    this.stamp[i]++;
    if (this.watch === i) this.report(i, -11 - code, t, b);
  }

  /** Bring every molecule to the current time and restart the local clocks. */
  sync(): void {
    const t = this.time;
    for (let i = 0; i < this.n; i++) {
      this.drift(i, t);
    }
  }

  /** Positions at the current time without touching the event schedule. stride >= 3. */
  positions(out: Float32Array, stride = 3, offset = 0): void {
    const t = this.time;
    for (let i = 0, k = offset; i < this.n; i++, k += stride) {
      const dt = t - this.tl[i];
      out[k] = this.x[i] + this.vx[i] * dt;
      out[k + 1] = this.y[i] + this.vy[i] * dt;
      out[k + 2] = this.z[i] + this.vz[i] * dt;
    }
  }
  positionOf(i: number, out: number[] = [0, 0, 0], unwrap = false): number[] {
    const dt = this.time - this.tl[i];
    out[0] = this.x[i] + this.vx[i] * dt;
    out[1] = this.y[i] + this.vy[i] * dt;
    out[2] = this.z[i] + this.vz[i] * dt;
    if (unwrap) {
      out[0] += this.ix[i] * this.L[0];
      out[1] += this.iy[i] * this.L[1];
      out[2] += this.iz[i] * this.L[2];
    }
    return out;
  }
  /** Best known upcoming collision of i. It is exact unless the partner or i is struck by a third molecule first. */
  nextCollision(i: number): { t: number; partner: number } | null {
    const j = this.colP[i];
    return j >= 0 && this.colC[i] === this.stamp[j] ? { t: this.colT[i], partner: j } : null;
  }

  /** Reverse every velocity at the current instant. */
  reverse(): void {
    this.sync();
    for (let i = 0; i < this.n; i++) {
      this.vx[i] = -this.vx[i];
      this.vy[i] = -this.vy[i];
      this.vz[i] = -this.vz[i];
      this.stamp[i]++;
    }
    this.start();
  }

  kineticEnergy(): number {
    let e = 0;
    for (let i = 0; i < this.n; i++) e += this.m[i] * (this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2);
    return 0.5 * e;
  }
  momentum(): [number, number, number] {
    let a = 0,
      b = 0,
      c = 0;
    for (let i = 0; i < this.n; i++) {
      a += this.m[i] * this.vx[i];
      b += this.m[i] * this.vy[i];
      c += this.m[i] * this.vz[i];
    }
    return [a, b, c];
  }
  /** kT in 1e-21 J. */
  kT(): number {
    return (2 * this.kineticEnergy()) / (3 * this.n);
  }

  resetCounters(): void {
    this.sync();
    this.collisions = 0;
    this.wallHits = 0;
    this.pathSum = 0;
    this.nc.fill(0);
    this.wallImpulse.fill(0);
    this.wallEnergy.fill(0);
  }

  /** Smallest gap between any two surfaces; negative means overlap. O(N^2), for tests. */
  minGap(): number {
    this.sync();
    let g = Infinity;
    const L = this.L;
    const per = this.walls.map((w) => w[0].kind === 'periodic');
    for (let i = 0; i < this.n; i++)
      for (let j = i + 1; j < this.n; j++) {
        let a = this.x[j] - this.x[i],
          b = this.y[j] - this.y[i],
          c = this.z[j] - this.z[i];
        if (per[0]) a -= L[0] * Math.round(a / L[0]);
        if (per[1]) b -= L[1] * Math.round(b / L[1]);
        if (per[2]) c -= L[2] * Math.round(c / L[2]);
        g = Math.min(g, Math.sqrt(a * a + b * b + c * c) - this.r[i] - this.r[j]);
      }
    return g;
  }

  /** Complete state for exact replay. */
  snapshot(): EdmdState {
    this.sync();
    return {
      time: this.time,
      x: this.x.slice(),
      y: this.y.slice(),
      z: this.z.slice(),
      vx: this.vx.slice(),
      vy: this.vy.slice(),
      vz: this.vz.slice(),
      ix: this.ix.slice(),
      iy: this.iy.slice(),
      iz: this.iz.slice(),
      nc: this.nc.slice(),
      collisions: this.collisions,
      pathSum: this.pathSum,
      wallHits: this.wallHits,
      rng: this.rng.getState(),
    };
  }
  restore(s: EdmdState): void {
    this.x.set(s.x);
    this.y.set(s.y);
    this.z.set(s.z);
    this.vx.set(s.vx);
    this.vy.set(s.vy);
    this.vz.set(s.vz);
    this.ix.set(s.ix);
    this.iy.set(s.iy);
    this.iz.set(s.iz);
    this.nc.set(s.nc);
    this.time = s.time;
    this.tl.fill(s.time);
    this.collisions = s.collisions;
    this.pathSum = s.pathSum;
    this.wallHits = s.wallHits;
    this.rng.setState(s.rng);
    for (let i = 0; i < this.n; i++) this.stamp[i]++;
    this.start();
  }
}

export interface EdmdState {
  time: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  vz: Float64Array;
  ix: Int32Array;
  iy: Int32Array;
  iz: Int32Array;
  nc: Uint32Array;
  collisions: number;
  pathSum: number;
  wallHits: number;
  rng: number[];
}

/** A layer of argon between two walls: from the molecules in a small volume to the distribution function and its moments. */
import * as THREE from 'three';
import { DENSITY, SPEED, C, hex } from '../../engine/colors';
import { slider, group, para, readout, button, buttons, type Control, type Readout } from '../../ui/controls';
import { Plot } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { slab, startFrom, N0, T0 } from '../../solvers/cases';
import { solveCouette, deltaFromKn, type Dvm1dResult } from '../../physics/dvm1d';
import { cMean } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { INK, LINE, type P3 } from '../../app/pen';
import type { Badge } from '../../app/chapter';
import { BACK_Y, Balance, GAIN, HOT, COLD, LOSS, LOW, Scene, TOP, ramp, sgn, type Host } from './scene';
import { VelMap } from './velmap';

const KN = 0.12,
  UW = 210,
  TL = 220,
  TH = 440,
  R = 950, // half width of the map, m/s
  GAP = TOP.y1 - TOP.y0,
  HX = 0.22 / (2 * TOP.x), // half width of the volume as a fraction of the length, the gap and the depth
  HY = 0.1,
  HZ = 0.25,
  KEEP = 4000,
  FEW = 34;
export type Moment = 'n' | 'u' | 'T' | 'P' | 'q';
/** the greatest height of the hill, in scene units: it then ends just below the gas */
const HIGHEST = 4.1;
const MOMENTS = ['n', 'u', 'T', 'P', 'q'];

export class LayerScene extends Scene {
  private S: ReturnType<typeof slab>;
  private ref: Dvm1dResult;
  private P = { x: 0, y: 0.5 };
  private map: VelMap;
  /** velocities collected in the volume, as a ring */
  private ring = new Float32Array(3 * KEEP);
  private nr = 0;
  private ir = 0;
  /** histogram of velocities at this height with slow forgetting, and its smooth version */
  private H: Float32Array;
  private Hs: Float32Array;
  private hw = 0;
  /** sums: number, vx, vy, vz, v2, vx vy, v2 vy, samples */
  private A = new Float64Array(8);
  private part = 0;
  private warm = 200;
  private shot: { p: P3; v: P3 }[] = [];
  private auto = false;
  private phase = 0;
  private cy: Control | null = null;
  private pf: Plot | null = null;
  private bal: Balance | null = null;
  private R: Record<string, Readout> = {};
  private inside = 0;
  constructor(host: Host) {
    super(host);
    this.S = slab({
      Kn: KN,
      Uw: UW,
      Tl: TL,
      Th: TH,
      N: Math.min(26000, host.app.stage.quality.simulators),
      cells: 40,
      seed: 9,
      aspect: (2 * TOP.x) / GAP,
    });
    const v0 = this.S.v0;
    this.ref = solveCouette({
      delta: deltaFromKn(KN, 0.81),
      omega: 0.81,
      Pr: 2 / 3,
      wall0: { T: TL / T0, U: -UW / v0 },
      wall1: { T: TH / T0, U: UW / v0 },
      ny: 81,
      nv: 32,
      tol: 1e-6,
      maxIter: 400,
    });
    startFrom(this.S.sim, v0, this.ref);
    this.map = new VelMap(R, LOW.r / R, 3.55 / R, LOW.y, BACK_Y);
    this.map.high = 6.8;
    host.root.add(this.map.field.mesh);
    const n = this.map.n;
    this.H = new Float32Array(n * n);
    this.Hs = new Float32Array(n * n);
  }
  open(mode: string): void {
    const was = this.mode;
    super.open(mode);
    this.map.goal = mode === 'hill' || mode === 'move' ? 1 : 0;
    this.auto = mode === 'move';
    if (mode === 'volume' || mode === 'origin') this.place(0, 0.5);
    if (MOMENTS.includes(mode) && !MOMENTS.includes(was)) this.place(0, mode === 'P' || mode === 'q' ? 0.5 : 0.75);
    if (mode === 'origin') this.catch();
  }
  leave(): void {
    super.leave();
    this.map.hide();
  }
  again(): void {
    super.again();
    if (this.mode === 'origin') this.catch();
  }
  private place(x: number, y: number): void {
    this.P.x = Math.max(-0.44, Math.min(0.44, x));
    this.P.y = Math.max(HY, Math.min(1 - HY, y));
    this.cy?.set(this.P.y, true);
    this.forget();
  }
  private forget(): void {
    this.nr = this.ir = 0;
    this.A.fill(0);
    this.H.fill(0);
    this.hw = 0;
  }
  tap(ray: THREE.Ray): void {
    if (this.mode === 'volume' || this.mode === 'origin') return;
    const p = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return;
    const x = p.x / (2 * TOP.x),
      y = (p.y - TOP.y0) / GAP;
    if (Math.abs(x) < 0.5 && y > 0 && y < 1) {
      this.auto = false;
      this.place(x, y);
    }
  }
  /** Molecules that are in the volume now: place in the enlarged volume and velocity. */
  private catch(): void {
    const s = this.S.sim,
      out: typeof this.shot = [];
    for (let i = 0; i < s.n && out.length < FEW; i++) {
      const q = this.local(i);
      if (q && Math.hypot(s.vx[i], s.vy[i]) < R * 0.98) out.push({ p: q, v: [s.vx[i], s.vy[i], s.vz[i]] });
    }
    this.shot = out;
  }
  /** Position inside the enlarged volume, or null for a molecule outside. */
  private local(i: number): P3 | null {
    const s = this.S.sim,
      t = this.part * s.dt,
      a = ((s.x[i] + s.vx[i] * t) / s.Lx - 0.5 - this.P.x) / HX,
      b = ((s.y[i] + s.vy[i] * t) / s.Ly - this.P.y) / HY,
      c = ((s.z[i] + s.vz[i] * t) / s.Lz - 0.5) / HZ;
    if (Math.abs(a) > 1 || Math.abs(b) > 1 || Math.abs(c) > 1) return null;
    return [a * LOW.r, LOW.y + b * LOW.r, c * 0.9];
  }
  private collect(): void {
    const s = this.S.sim,
      P = this.P,
      y0 = P.y * s.Ly,
      hy = HY * s.Ly,
      x0 = (P.x + 0.5) * s.Lx,
      hx = HX * s.Lx,
      zc = s.Lz / 2,
      hz = HZ * s.Lz,
      A = this.A,
      n = this.map.n,
      keep = this.mode === 'move' ? 0.86 : 0.975;
    for (let k = 0; k < 8; k++) A[k] *= this.mode === 'move' ? 0.9 : 0.998;
    for (let k = 0; k < n * n; k++) this.H[k] *= keep;
    this.hw = this.hw * keep + 1;
    for (let i = 0; i < s.n; i++) {
      if (Math.abs(s.y[i] - y0) > hy) continue;
      const a = s.vx[i],
        b = s.vy[i],
        d = s.vz[i],
        q = a * a + b * b + d * d;
      A[0]++;
      A[1] += a;
      A[2] += b;
      A[3] += d;
      A[4] += q;
      A[5] += a * b;
      A[6] += q * b;
      const gx = ((a / R + 1) / 2) * (n - 1),
        gy = ((b / R + 1) / 2) * (n - 1),
        ix = Math.floor(gx),
        iy = Math.floor(gy);
      if (ix >= 0 && iy >= 0 && ix < n - 1 && iy < n - 1) {
        const u = gx - ix,
          v = gy - iy,
          k = iy * n + ix;
        this.H[k] += (1 - u) * (1 - v);
        this.H[k + 1] += u * (1 - v);
        this.H[k + n] += (1 - u) * v;
        this.H[k + n + 1] += u * v;
      }
      if (Math.abs(s.x[i] - x0) < hx && Math.abs(s.z[i] - zc) < hz) {
        const k = this.ir;
        this.ring[3 * k] = a;
        this.ring[3 * k + 1] = b;
        this.ring[3 * k + 2] = d;
        this.ir = (k + 1) % KEEP;
        this.nr = Math.min(KEEP, this.nr + 1);
      }
    }
    A[7]++;
  }
  /** Smooth the histogram and express it as density of molecules in velocity space, divided by a fixed scale. */
  private smooth(): void {
    const n = this.map.n,
      K = [0.06, 0.24, 0.4, 0.24, 0.06],
      T = this.Hs,
      B = new Float32Array(n * n),
      s = this.S.sim,
      cell = (2 * R) / (n - 1),
      top = 1 / ((2 * Math.PI * KB * TL) / s.gas.m), // peak of a Maxwellian at the temperature of the cold wall
      f = 1 / (Math.max(1, this.hw) * s.n * 2 * HY * cell * cell * top * 1.25);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let q = 0;
        for (let k = -2; k <= 2; k++) q += K[k + 2] * this.H[j * n + Math.min(n - 1, Math.max(0, i + k))];
        B[j * n + i] = q;
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let q = 0;
        for (let k = -2; k <= 2; k++) q += K[k + 2] * B[Math.min(n - 1, Math.max(0, j + k)) * n + i];
        T[j * n + i] = q * f;
      }
  }
  private hillAt(vx: number, vy: number): number {
    const n = this.map.n,
      i = Math.max(0, Math.min(n - 1, Math.round(((vx / R + 1) / 2) * (n - 1)))),
      j = Math.max(0, Math.min(n - 1, Math.round(((vy / R + 1) / 2) * (n - 1))));
    return this.Hs[j * n + i];
  }
  private numbers(): { u: number; v: number; T: number; n: number; Pxy: number; qy: number } | null {
    const A = this.A,
      N = A[0],
      s = this.S.sim,
      m = s.gas.m;
    if (N < 60) return null;
    const u = A[1] / N,
      v = A[2] / N,
      e = A[4] / N;
    return {
      u,
      v,
      T: (m * (e - u * u - v * v)) / (3 * KB),
      n: N / A[7] / (s.n * 2 * HY),
      Pxy: A[5] / N - u * v,
      qy: 0.5 * (A[6] / N - (2 * u * A[5]) / N + 2 * u * u * v - v * e),
    };
  }

  frame(dt: number): void {
    const s = this.S.sim,
      w = this.app.world,
      pen = this.pen,
      map = this.map,
      mode = this.mode,
      slow = mode === 'volume' || mode === 'origin',
      play = this.host.playing;
    if (this.warm > 0) for (let k = 0; k < 6 && this.warm > 0; k++, this.warm--) s.step(false);
    if (play) {
      this.t += dt;
      // slow motion while single molecules are looked at
      this.part += dt * (slow ? 5 : 95) * this.host.rate;
      let guard = 0;
      while (this.part >= 1 && guard++ < 14) {
        s.step(slow ? false : () => this.collect());
        this.part -= 1;
      }
      if (this.part > 1) this.part = 0;
      if (this.auto) {
        this.phase += dt * this.host.rate;
        this.P.y = 0.5 - 0.4 * Math.sin((2 * Math.PI * this.phase) / 15);
        this.cy?.set(this.P.y, true);
      }
    }
    // in the middle of the gap the hill may be taller; other places are compared on one scale
    const tall = mode === 'hill' && Math.abs(this.P.y - 0.5) < 0.03 ? 6.8 : HIGHEST / 0.82;
    map.high += (tall - map.high) * Math.min(1, dt * 2.5);
    map.update(dt);
    pen.begin();
    // the gas between its walls
    const show = Math.min(4600, s.n),
      st = Math.max(1, Math.floor(s.n / show)),
      cb = cMean(s.gas.m, 320),
      t = this.part * s.dt,
      P = this.P,
      moments = MOMENTS.includes(mode);
    let n = 0;
    for (let k = 0; k < show; k++) {
      const i = k * st,
        X = (s.x[i] + s.vx[i] * t) / s.Lx - 0.5,
        Y = Math.min(1, Math.max(0, (s.y[i] + s.vy[i] * t) / s.Ly)),
        Z = (s.z[i] + s.vz[i] * t) / s.Lz - 0.5,
        on = Math.abs(X - P.x) < HX && Math.abs(Y - P.y) < HY && Math.abs(Z) < HZ;
      w.put(n, X * 2 * TOP.x, TOP.y0 + Y * GAP, Z * 2 * TOP.z, on ? 0.052 : 0.03);
      if (on) w.color(n, INK, 1);
      else {
        SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * n);
        w.tc[4 * n + 3] = 0.6;
      }
      n++;
    }
    pen.lines.box(-TOP.x, TOP.y0, -TOP.z, TOP.x, TOP.y1, TOP.z, LINE, 0.35, 1);
    const wall = (y: number, c: number[]) => {
      pen.line([-TOP.x, y, TOP.z], [TOP.x, y, TOP.z], c, 0.95, 3, pen.lines);
      pen.line([-TOP.x, y, -TOP.z], [TOP.x, y, -TOP.z], c, 0.6, 2, pen.lines);
    };
    wall(TOP.y1, HOT);
    wall(TOP.y0, COLD);
    const long = !this.app.narrow;
    pen.text('hot', `Hot wall, 440 K${long ? ', slides to the right' : ''}`, [-TOP.x, TOP.y1, 0], 'warm', {
      align: 'l',
      dy: -16,
    });
    pen.arrow([2.4, TOP.y1 + 0.28, 0], [4.5, TOP.y1 + 0.28, 0], HOT, 1, 2.4, 12);
    pen.text('cold', `Cold wall, 220 K${long ? ', slides to the left' : ''}`, [TOP.x, TOP.y0, 0], 'cool', {
      align: 'r',
      dy: 17,
    });
    pen.arrow([-2.4, TOP.y0 - 0.29, 0], [-4.5, TOP.y0 - 0.29, 0], COLD, 1, 2.4, 12);
    // the volume
    const px = P.x * 2 * TOP.x,
      py = TOP.y0 + P.y * GAP,
      ax = HX * 2 * TOP.x,
      ay = HY * GAP,
      az = HZ * 2 * TOP.z;
    pen.over.box(px - ax, py - ay, -az, px + ax, py + ay, az, INK, 1, -2);
    if (slow) n = this.few(n, px, py, ax, ay);
    else if (moments) n = this.weights(n);
    else n = this.hill(n, px, py - ay);
    w.commit(dt, n);
    pen.end();
  }
  /** The volume enlarged; then its velocities drawn from one point. */
  private few(n: number, px: number, py: number, ax: number, ay: number): number {
    const s = this.S.sim,
      w = this.app.world,
      pen = this.pen,
      cb = cMean(s.gas.m, 320),
      r = LOW.r,
      s0 = this.map.s0;
    const T = this.mode === 'origin' ? this.t % 9.5 : 0,
      g = this.mode === 'origin' ? ramp(T, 1.1, 3.3) : 0;
    if (this.mode === 'origin' && this.t > 9.5) {
      this.t -= 9.5;
      this.catch();
    }
    const fade = 1 - g;
    if (fade > 0.02) {
      pen.rect(-r, LOW.y - r, r, LOW.y + r, 0, INK, 0.9 * fade, 1.6);
      pen.dash([px - ax, py - ay, 0.55], [-r, LOW.y + r, 0], INK, 0.55 * fade);
      pen.dash([px + ax, py - ay, 0.55], [r, LOW.y + r, 0], INK, 0.55 * fade);
      pen.text('big', 'The same small volume, enlarged', [0, LOW.y - r, 0], '', { dy: 14 });
    }
    const put = (p: P3, v: P3, k: number) => {
      const o: P3 = [p[0] * (1 - g), LOW.y + (p[1] - LOW.y) * (1 - g), p[2] * (1 - g)],
        e: P3 = [o[0] + v[0] * s0, o[1] + v[1] * s0, o[2]],
        c = SPEED.at(Math.hypot(...v) / cb);
      pen.arrow(o, e, c, 0.95, 2, 10);
      if (fade > 0.02) {
        w.put(n, o[0], o[1], o[2], 0.11 * fade);
        w.color(n++, c, 1);
      }
      if (g > 0.98) {
        w.put(n, e[0], e[1], e[2], 0.075);
        w.color(n++, c, 1);
      }
      if (k === 0 && g > 0.98) pen.text('one', 'one molecule', e, 'sm', { dy: e[1] > LOW.y ? -13 : 13 });
    };
    if (this.mode === 'origin') {
      this.shot.forEach((q, k) => put(q.p, q.v, k));
      if (g > 0.5)
        this.map.axes(
          pen,
          { right: 'flies right', left: 'flies left', up: 'flies up', down: 'flies down' },
          { alpha: ramp(g, 0.5, 1), edge: false },
        );
      this.inside = this.shot.length;
    } else {
      let k = 0;
      for (let i = 0; i < s.n && k < FEW; i++) {
        const q = this.local(i);
        if (!q) continue;
        put(q, [s.vx[i], s.vy[i], s.vz[i]], 1);
        k++;
      }
    }
    this.map.hide();
    return n;
  }
  private hill(n: number, px: number, py: number): number {
    const w = this.app.world,
      s = this.S.sim,
      pen = this.pen,
      map = this.map,
      cb = cMean(s.gas.m, 320),
      long = !this.app.narrow;
    this.smooth();
    // as tall as the space below the gas allows, from dark at the foot to white at the top
    map.hills(
      (x, y) => this.hillAt(x, y),
      DENSITY,
      (q) => 0.1 + (0.92 * q * map.high) / HIGHEST,
    );
    map.axes(pen, { right: 'flies right', left: 'flies left', up: 'up', down: 'down' });
    // the white curve of the plot, drawn over the hill from left to right
    if (map.k > 0.3) {
      const m = map.n,
        j = (m - 1) >> 1,
        at = (i: number) => map.at(R * ((2 * i) / (m - 1) - 1), 0, this.Hs[j * m + i] * map.high * map.k + 0.035);
      for (let i = 1; i < m; i++) pen.line(at(i - 1), at(i), INK, 0.95 * map.k, 2.6, pen.lines);
    }
    // the molecules that are in the volume now, each at its velocity
    const show = Math.min(110, this.nr);
    for (let k = 0; k < show; k++) {
      const i = (this.ir - 1 - k + KEEP) % KEEP,
        a = this.ring[3 * i],
        b = this.ring[3 * i + 1];
      if (Math.abs(a) > R || Math.abs(b) > R) continue;
      const p = map.at(a, b, this.hillAt(a, b) * map.high * map.k + 0.05);
      w.put(n, p[0], p[1], p[2], 0.05);
      SPEED.put(Math.hypot(a, b, this.ring[3 * i + 2]) / cb, w.tc, 4 * n);
      w.tc[4 * n++ + 3] = 1;
    }
    const q = this.numbers();
    if (map.k > 0.7 && q) {
      const top = this.hillAt(q.u, q.v) * map.high,
        p = map.at(q.u, q.v, top + 0.12);
      pen.dash([px, py, 0], [p[0], p[1] + 0.1, p[2]], INK, 0.45);
      if (this.mode === 'hill') {
        // to the right of the top, below the name of the cold wall
        const e: P3 = [Math.max(p[0] + 1.6, 2.0), Math.min(p[1] - 0.05, long ? 0.95 : 0.55), 0];
        pen.line([p[0] + 0.12, p[1] - 0.05, p[2]], [e[0] - 0.08, e[1], e[2]], INK, 0.8, 1.2);
        pen.text('top', long ? 'High: many molecules<br>have this velocity' : 'high:<br>many have it', e, '', {
          align: 'l',
        });
        const f = map.at(R * 0.86, -R * 0.4, 0.08);
        pen.text('flat', long ? 'Flat: hardly any<br>are this fast' : 'flat: hardly any', [f[0], f[1], f[2]], 'dim', {
          dy: long ? -20 : -2,
        });
      } else
        pen.text(
          'mv',
          long
            ? `mean velocity ${sgn(q.u)} m/s<br>temperature ${q.T.toFixed(0)} K`
            : `mean ${sgn(q.u)} m/s<br>${q.T.toFixed(0)} K`,
          [Math.max(p[0] + 1.3, 1.9), Math.min(long ? 0.75 : 0.42, p[1] + 0.1), 0],
          'num',
          { align: 'l' },
        );
    }
    return n;
  }
  private psi(m: Moment, a: number, b: number, c: number, u: number): number {
    const x = a - u,
      q = x * x + b * b + c * c;
    return m === 'n' ? 1 : m === 'u' ? a : m === 'T' ? q : m === 'P' ? x * b : q * b;
  }
  /** A remark beside the map with a line to its place. */
  private note(p: P3, html: string): void {
    const x = LOW.r + 0.12,
      y = LOW.y + 1.5;
    this.pen.line([p[0] + 0.1, p[1] + 0.08, 0.1], [x, y, 0.1], INK, 0.8, 1.2);
    this.pen.text('m', html, [x, y, 0.1], 'num', { align: 'l', dx: 5 });
  }
  /** The cloud of velocities, coloured by what each molecule adds to a moment. */
  private weights(n: number): number {
    const w = this.app.world,
      pen = this.pen,
      map = this.map,
      m = this.mode as Moment,
      s0 = map.s0,
      M = Math.min(this.nr, 1500),
      G = this.ring,
      q = this.numbers(),
      u = q?.u ?? 0,
      th = q ? Math.sqrt((KB * q.T) / this.S.sim.gas.m) : 250,
      unit = m === 'n' ? 1 : m === 'u' ? 1.6 * th : m === 'T' ? 6 * th * th : m === 'P' ? 1.6 * th * th : 5 * th ** 3;
    map.hide();
    if (map.k > 0.02) return n;
    map.axes(pen, { right: 'flies right', left: 'flies left', up: 'flies up', down: 'flies down' });
    for (let k = 0; k < M; k++) {
      const a = G[3 * k],
        b = G[3 * k + 1];
      if (Math.abs(a) > R || Math.abs(b) > R) continue;
      const f = this.psi(m, a, b, G[3 * k + 2], u) / unit,
        z = Math.min(1, Math.abs(f)),
        c = m === 'n' ? INK : m === 'T' ? hex(C.hot) : f > 0 ? GAIN : LOSS,
        e = 0.25 + 0.75 * z;
      w.put(n, a * s0, LOW.y + b * s0, 0, m === 'n' ? 0.036 : 0.018 + 0.06 * Math.sqrt(z));
      w.color(n++, [0.09 + (c[0] - 0.09) * e, 0.17 + (c[1] - 0.17) * e, 0.3 + (c[2] - 0.3) * e], 1);
    }
    const mean: P3 = [u * s0, LOW.y, 0.1];
    if (m !== 'n') {
      pen.line([mean[0], mean[1] - 0.16, 0.1], [mean[0], mean[1] + 0.16, 0.1], INK, 1, 2.6);
      pen.line([mean[0] - 0.16, mean[1], 0.1], [mean[0] + 0.16, mean[1], 0.1], INK, 1, 2.6);
    }
    if (m === 'u') {
      if (Math.abs(u) * s0 > 0.08) pen.arrow([0, LOW.y, 0.12], mean, INK, 1, 4, 14);
      this.note(mean, `mean of all<br>${sgn(u)} m/s`);
    }
    if (m === 'T' && q) {
      const r = Math.sqrt(3) * th * s0;
      pen.ring([mean[0], mean[1], 0.1], r, INK, 0.95, 2);
      this.note(
        [mean[0] + r * Math.cos(0.8), mean[1] + r * Math.sin(0.8), 0.1],
        `typical distance<br>${(Math.sqrt(3) * th).toFixed(0)} m/s`,
      );
    }
    if (m === 'P') {
      const d = 1.75;
      const S = (x: number, y: number, t: string, c: string) =>
        pen.text(`s${x}${y}`, t, [mean[0] + d * x, mean[1] + d * y, 0.1], c);
      S(1, 1, '+', 'gain count');
      S(-1, -1, '+', 'gain count');
      S(-1, 1, '−', 'loss count');
      S(1, -1, '−', 'loss count');
    }
    if (m === 'q') {
      pen.text('sq1', 'energy<br>flies up: +', [LOW.r + 0.15, LOW.y + 1.5, 0.1], 'gain', { align: 'l' });
      pen.text('sq2', 'energy<br>flies down: −', [LOW.r + 0.15, LOW.y - 1.5, 0.1], 'loss', { align: 'l' });
    }
    return n;
  }

  panel(): (HTMLElement | null)[] {
    this.pf = null;
    this.bal = null;
    this.R = {};
    const m = this.mode,
      height = () =>
        (this.cy = slider({
          label: 'Height of the volume',
          min: HY,
          max: 1 - HY,
          value: this.P.y,
          step: 0.01,
          format: (v) => `${v.toFixed(2)} of the gap`,
          on: (v) => {
            this.auto = false;
            this.place(this.P.x, v);
          },
        })).el;
    this.cy = null;
    if (m === 'volume') {
      this.R.n = readout('Simulators in the volume', '', { big: true });
      const s = this.S.sim,
        N = s.o.n0 * s.Lx * 2 * HX * s.Ly * 2 * HY * s.Lz * 2 * HZ;
      return [
        group(null, this.R.n.el),
        para(`In a real gas this volume holds about ${fmt(N, 2)} molecules.`, 'hint'),
      ];
    }
    if (m === 'origin')
      return [
        group(
          null,
          buttons(button('Show it again', () => this.again(), 'main')),
          para('The arrows are not turned and not stretched. They only slide.', 'hint'),
        ),
      ];
    if (m === 'hill' || m === 'move') {
      this.pf = new Plot({
        title: 'The hill from the front',
        x: { label: 'Velocity component (m/s)', min: -1000, max: 1000 },
        y: { label: 'Probability per m/s', min: 0 },
        height: 150,
      });
      this.R = {
        n: readout('Density', '× mean', { sym: 'n' }),
        u: readout('Flow velocity', 'm/s', { sym: 'u_x' }),
        T: readout('Temperature', 'K', { sym: 'T' }),
      };
      return [
        group(null, this.host.plot(this.pf), para('The white curve also runs over the hill.', 'hint')),
        group(null, height(), para('Or tap the gas to place the volume.', 'hint')),
        group(null, this.R.n.el, this.R.u.el, this.R.T.el),
      ];
    }
    this.bal = m === 'n' || m === 'T' ? null : new Balance();
    this.R = { v: readout('Result', '', { big: true }), r: readout('Kinetic model solution at this height') };
    return [
      group(null, this.R.v.el, this.bal?.el, this.R.r.el),
      group(null, height(), para('Or tap the gas to place the volume.', 'hint')),
    ];
  }
  ui(): void {
    const m = this.mode,
      s = this.S.sim,
      q = this.numbers(),
      G = this.ring;
    if (m === 'volume') {
      let k = 0;
      for (let i = 0; i < s.n; i++) if (this.local(i)) k++;
      this.inside = k;
      this.R.n?.set(int(this.inside));
      return;
    }
    if (!q || m === 'origin') return;
    if (m === 'hill' || m === 'move') {
      this.R.n.set(fmt(q.n));
      this.R.u.set(fmt(q.u));
      this.R.T.set(fmt(q.T));
      const n = this.map.n,
        c = (2 * R) / (n - 1),
        X = Float64Array.from({ length: n }, (_, i) => -R + i * c),
        bx = new Float64Array(n),
        by = new Float64Array(n);
      let sum = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const f = this.Hs[j * n + i];
          bx[i] += f;
          by[j] += f;
          sum += f;
        }
      const s2 = (KB * q.T) / s.gas.m;
      this.pf?.set([
        { id: 'x', name: 'along the walls, vx', mark: 'line', color: C.md, x: X, y: bx.map((z) => z / sum / c) },
        { id: 'y', name: 'across the gap, vy', mark: 'line', color: C.dsmc, x: X, y: by.map((z) => z / sum / c) },
        {
          id: 'm',
          name: 'Maxwellian with the same u and T',
          mark: 'line',
          dash: [5, 4],
          color: C.boltz,
          x: X,
          y: X.map((z) => Math.exp((-(z - q.u) * (z - q.u)) / (2 * s2)) / Math.sqrt(2 * Math.PI * s2)),
        },
      ]);
      return;
    }
    const d = this.ref,
      y = this.P.y,
      v0 = this.S.v0,
      rho = N0 * s.gas.m;
    let k = 0;
    while (k < d.y.length - 2 && d.y[k + 1] < y) k++;
    const t = (y - d.y[k]) / (d.y[k + 1] - d.y[k]),
      I = (a: Float64Array) => a[k] + t * (a[k + 1] - a[k]),
      pair = (f: (a: number, b: number, c: number) => number) => {
        let up = 0,
          down = 0;
        for (let i = 0; i < this.nr; i++) {
          const z = f(G[3 * i], G[3 * i + 1], G[3 * i + 2]);
          if (z > 0) up += z;
          else down -= z;
        }
        return [up / Math.max(1, this.nr), down / Math.max(1, this.nr)];
      };
    const { v, r } = this.R;
    if (m === 'n') {
      v.set(`${fmt(q.n)} × mean`, `${int(this.nr)} points counted`);
      r.set(fmt(I(d.n)));
    } else if (m === 'u') {
      const [a, b] = pair((x) => x);
      v.set(`${fmt(q.u)} m/s`, 'positive: the gas moves to the right');
      r.set(`${fmt(I(d.u) * v0)} m/s`);
      this.bal!.set([{ name: 'right and left', up: a, down: b, text: sgn(a - b) }]);
    } else if (m === 'T') {
      v.set(`${fmt(q.T)} K`, 'mean square distance from the cross');
      r.set(`${fmt(I(d.T) * T0)} K`);
    } else if (m === 'P') {
      const [a, b] = pair((x, z) => ((x - q.u) * z) / v0 / v0),
        P = q.n * rho * q.Pxy;
      v.set(`${fmt((P / (rho * v0 * v0)) * 1, 3)} ρ₀v₀²`, 'negative: motion to the right travels down');
      r.set(`${fmt(I(d.pxy), 3)} ρ₀v₀²`);
      this.bal!.set([{ name: '+ and −', up: a, down: b, text: sgn(a - b, 3) }]);
    } else {
      const [a, b] = pair((x, z, c) => (0.5 * ((x - q.u) ** 2 + z * z + c * c) * z) / v0 ** 3),
        Q = q.n * rho * q.qy;
      v.set(`${fmt(Q / (rho * v0 ** 3), 3)} ρ₀v₀³`, 'negative: heat travels down');
      r.set(`${fmt(I(d.qy), 3)} ρ₀v₀³`);
      this.bal!.set([{ name: 'up and down', up: a, down: b, text: sgn(a - b, 3) }]);
    }
  }
  badge(): Badge {
    const s = int(this.S.sim.n);
    return {
      kind: 'simulator',
      text:
        this.mode === 'volume' || this.mode === 'origin'
          ? `**Each sphere is a simulator**, one of ${s} that stand for argon between two walls, Kn = 0.12. Slow motion.`
          : `**Each sphere is a simulator**, one of ${s} that stand for argon between two walls, Kn = 0.12. Below: the velocities found in the small volume.`,
    };
  }
  parameters(): Record<string, number | string | boolean> {
    return { Kn: KN, wall_speed_m_s: UW, T_cold_K: TL, T_hot_K: TH, height_of_volume: this.P.y };
  }
}

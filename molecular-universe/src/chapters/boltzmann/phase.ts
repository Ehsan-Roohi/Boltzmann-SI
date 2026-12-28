/** Phase space: where a molecule is and how fast it flies, in one picture. Flight, force and the balance of one cell. */
import * as THREE from 'three';
import { THERMAL, C } from '../../engine/colors';
import { slider, group, para, readout, button, buttons, toggle, colorbar, type Readout } from '../../ui/controls';
import { Plot } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { Dsmc } from '../../physics/dsmc';
import { GASES, dHS, mfpHS } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { N0, T0 } from '../../solvers/cases';
import { INK, LINE, type P3 } from '../../app/pen';
import type { Badge } from '../../app/chapter';
import { Balance, GAIN, HOT, LOSS, LOW, Scene, TOP, sgn, type Host } from './scene';

const VM = 2.55, // half height of the picture in units of v0
  SV = LOW.r / VM,
  SIG = 0.105, // width of the released cloud
  X = (x: number) => (x - 0.5) * 2 * TOP.x,
  Y = (v: number) => LOW.y + v * SV;
interface Actor {
  x: number;
  v: number;
  /** height in the box, 0 to 1 */
  y: number;
  w: number;
  c: number[];
  name?: string;
  trail: [number, number, number][];
}
const ACTORS = ['one', 'fly', 'hit', 'five', 'push1'];
/** colour of a velocity along x: blue flies left, white stands still, amber flies right */
const tone = (v: number) => THERMAL.at(0.5 + 0.28 * v);

export class PhaseScene extends Scene {
  private sim!: Dsmc;
  private L = 1;
  private v0 = 1;
  private acc = 0;
  private coll = false;
  private flight = true;
  private cell = { x: 0.72, v: 0.85, hx: 0.045, hv: 0.32 };
  private actors: Actor[] = [];
  private T = 0;
  private part = 0;
  private hist: { t: number[]; n: number[] } = { t: [], n: [] };
  private count = 0;
  /** what entered and left the cell by flight, force and collisions, as a running mean per L/v0 */
  private flow = new Float64Array(6);
  private raw = new Float64Array(6);
  private span = 0;
  private was = new Uint8Array(0);
  /** some of the collisions that throw a molecule into the cell or out of it */
  private flash: { x: number; a: number; b: number; t: number; up: boolean }[] = [];
  private wait = [0, 0];
  private pl: Plot | null = null;
  private bal: Balance | null = null;
  private R: Record<string, Readout> = {};
  private hitT = 0;
  constructor(host: Host) {
    super(host);
    this.release();
  }
  open(mode: string): void {
    super.open(mode);
    this.acc = mode === 'budget' ? 0.55 : mode === 'push' || mode === 'settle' ? 0.9 : 0;
    this.coll = mode === 'all' || mode === 'cell' || mode === 'slope' || mode === 'budget' || mode === 'settle';
    this.flight = mode !== 'push';
    if (ACTORS.includes(mode)) this.cast();
    else this.release();
    this.app.world.depart(0.9);
  }
  again(): void {
    super.again();
    if (ACTORS.includes(this.mode)) this.cast();
    else this.release();
  }
  /** A cloud of argon in the middle of a closed box. */
  private release(): void {
    const g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      L = lam / 0.1,
      v0 = Math.sqrt((2 * KB * T0) / g.m),
      wall: { kind: 'specular' } = { kind: 'specular' },
      keep = SIG * Math.sqrt(2 * Math.PI),
      N = Math.min(11000, Math.round(this.app.stage.quality.simulators * 0.35)),
      dense = this.mode === 'settle' || this.mode === 'budget' ? 9 : 4;
    this.sim = new Dsmc({
      gas: g,
      model: 'HS',
      L: [L, L / 2],
      depth: L / 2,
      cells: [100, 1],
      particles: Math.round(N / keep),
      n0: N0 * dense * keep,
      T0,
      dt: (0.004 * L) / v0,
      seed: 12,
      Ths: T0,
      sides: { x0: wall, x1: wall },
      capacity: N * 2 + 2000,
      init: (r, x) => r.next() < Math.exp(-((x / L - 0.5) ** 2) / (2 * SIG * SIG)),
    });
    this.L = L;
    this.v0 = v0;
    this.T = 0;
    this.part = 0;
    this.hist = { t: [], n: [] };
    this.flow.fill(0);
    this.raw.fill(0);
    this.span = 0;
    this.flash = [];
    this.was = new Uint8Array(this.sim.cap);
  }
  private cast(): void {
    const A = (x: number, v: number, y: number, w = 0, name?: string): Actor => ({
      x,
      v,
      y,
      w,
      c: tone(v),
      name,
      trail: [],
    });
    this.T = 0;
    this.hitT = 0;
    const m = this.mode;
    this.actors =
      m === 'one'
        ? [A(0.2, 1.15, 0.5)]
        : m === 'fly'
          ? [A(0.12, 1.9, 0.8, 0, 'fast'), A(0.2, 0.65, 0.5, 0, 'slow'), A(0.85, -1.2, 0.2, 0, 'to the left')]
          : m === 'hit'
            ? [A(0.5 - 1.55 * 0.17, 1.55, 0.36, 0.16, 'A'), A(0.5 + 0.95 * 0.17 + 0.026, -0.95, 0.62, -0.12, 'B')]
            : m === 'five'
              ? [-2, -1, 0, 1, 2].map((v, i) => A(0.5, v, 0.12 + 0.19 * i))
              : [A(0.3, -0.75, 0.5, 0)];
  }

  // ---- motion ---------------------------------------------------------------------------------------
  /** Move the few molecules of an explanation; dt in units of L/v0. */
  private act(dt: number): void {
    this.T += dt;
    const m = this.mode,
      a = m === 'push1' ? 1.05 : 0;
    for (const p of this.actors) {
      if (m === 'five' && this.T < 0.12) continue;
      p.trail.push([p.x, p.v, this.T]);
      if (p.trail.length > 400) p.trail.shift();
      p.v += a * dt;
      p.x += p.v * dt;
      p.y += p.w * dt;
      if (p.x > 0.985 || p.x < 0.015) {
        if (m === 'push1' || m === 'five' || m === 'hit') {
          p.x = Math.min(0.985, Math.max(0.015, p.x));
          if (m !== 'five') continue;
        }
        p.x = p.x > 0.5 ? 2 * 0.985 - p.x : 2 * 0.015 - p.x;
        p.v = -p.v;
        p.trail.push([NaN, 0, this.T]);
      }
      p.c = tone(p.v);
    }
    if (m === 'hit' && !this.hitT) {
      const [p, q] = this.actors;
      if (q.x - p.x < 0.036) {
        // elastic collision of equal hard spheres: the velocity along the line of centres is exchanged
        const n = [-0.72, -0.694],
          d = (p.v - q.v) * n[0] + (p.w - q.w) * n[1];
        this.hitT = this.T;
        for (const [z, s] of [
          [p, -1],
          [q, 1],
        ] as [Actor, number][]) {
          z.trail.push([z.x, z.v, this.T]);
          z.v += s * d * n[0];
          z.w += s * d * n[1] * 0.35;
          z.trail.push([z.x, z.v, -this.T]);
          z.c = tone(z.v);
        }
      }
    }
    const end = { one: 1e9, fly: 1e9, hit: 0.62, five: 0.5, push1: 1.62 }[m] ?? 1e9;
    if (this.T > end) this.cast();
  }
  private inCell(i: number): boolean {
    const s = this.sim,
      c = this.cell;
    return Math.abs(s.x[i] / this.L - c.x) < c.hx && Math.abs(s.vx[i] / this.v0 - c.v) < c.hv;
  }
  /** Count what crosses the border of the cell between two moments. */
  private cross(k: number, before: Float64Array | null): void {
    const W = this.was,
      n = this.sim.n,
      R = this.raw;
    for (let i = 0; i < n; i++) {
      const on = this.inCell(i) ? 1 : 0;
      if (on !== W[i]) {
        if (on) R[2 * k]++;
        else R[2 * k + 1]++;
        W[i] = on;
        if (before && this.wait[on] <= 0) {
          this.wait[on] = 0.4;
          this.flash.push({
            x: this.sim.x[i] / this.L,
            a: before[i] / this.v0,
            b: this.sim.vx[i] / this.v0,
            t: 0,
            up: !!on,
          });
        }
      }
    }
  }
  private advance(): void {
    const s = this.sim,
      n = s.n,
      dv = (this.acc * this.v0 * this.v0 * s.dt) / this.L,
      watch = this.mode === 'budget' || this.mode === 'cell' || this.mode === 'slope';
    if (watch) {
      let k = 0;
      for (let i = 0; i < n; i++) k += this.was[i] = this.inCell(i) ? 1 : 0;
      this.count = k;
    }
    if (dv) {
      for (let i = 0; i < n; i++) s.vx[i] += dv;
      if (watch) this.cross(1, null);
    }
    if (this.flight) {
      s.move();
      if (watch) this.cross(0, null);
    }
    if (this.coll) {
      const before = watch ? s.vx.slice(0, n) : null;
      s.index();
      s.collide();
      if (before) this.cross(2, before);
    }
    s.steps++;
    s.time += s.dt;
    const d = (s.dt * this.v0) / this.L;
    this.T += d;
    this.span += d;
    if (this.span > 0.05) {
      const f = this.mode === 'budget' ? 0.18 : 0.5;
      for (let k = 0; k < 6; k++) this.flow[k] += (this.raw[k] / this.span - this.flow[k]) * f;
      this.raw.fill(0);
      this.span = 0;
    }
    if (watch && s.steps % 3 === 0) {
      this.hist.t.push(this.T);
      this.hist.n.push(this.count);
    }
    const end =
      this.mode === 'shear'
        ? 2.1
        : this.mode === 'push'
          ? this.flight
            ? 2.4
            : 1.9
          : this.mode === 'slope'
            ? 3
            : 1e9;
    if (this.T > end) this.release();
  }

  frame(dt: number): void {
    const w = this.app.world,
      pen = this.pen,
      few = ACTORS.includes(this.mode);
    if (this.host.playing && !w.travelling) {
      this.t += dt;
      if (few) {
        const slow = { one: 0.1, fly: 0.14, hit: 0.11, five: 0.12, push1: 0.17 }[this.mode] ?? 0.12;
        this.act(dt * slow * this.host.rate);
      } else {
        this.part += dt * this.host.rate * (this.mode === 'settle' || this.mode === 'budget' ? 100 : 50);
        let g = 0;
        while (this.part >= 1 && g++ < 5) {
          this.advance();
          this.part -= 1;
        }
        if (this.part > 1) this.part = 0;
      }
    }
    pen.begin();
    this.axes();
    const n = few ? this.drawFew() : this.drawAll(dt);
    w.commit(dt, n);
    pen.end();
  }
  /** The two pictures and their axes. Both have the same horizontal axis. */
  private axes(): void {
    const pen = this.pen,
      l = X(0),
      r = X(1),
      b = Y(-VM),
      t = Y(VM);
    pen.lines.box(l, TOP.y0, -TOP.z, r, TOP.y1, TOP.z, LINE, 0.45, 1);
    pen.text('space', '<b>In space</b>', [l, TOP.y1, 0], '', { align: 'l', dy: -14 });
    pen.rect(l, b, r, t, 0, LINE, 0.4, 1, pen.lines);
    pen.arrow([l, Y(0), 0], [r + 0.25, Y(0), 0], INK, 0.75, 1.5, 9, pen.lines);
    pen.arrow([l, b, 0], [l, t + 0.3, 0], INK, 0.75, 1.5, 9, pen.lines);
    pen.text('ph', '<b>In phase space</b>', [r, t, 0], '', { align: 'r', dy: -14 });
    pen.text('x', '<b>position x</b>', [r, Y(0), 0], '', { align: 'r', dy: 13 });
    pen.text('up', 'flies right, fast', [l, Y(2.05), 0], 'ax warm', { align: 'l', dx: 8 });
    pen.text('mid', 'stands still', [l, Y(0), 0], 'ax', { align: 'l', dx: 8, dy: -9 });
    pen.text('down', 'flies left, fast', [l, Y(-2.05), 0], 'ax cool', { align: 'l', dx: 8 });
    pen.text('vx', '<b>velocity v<sub>x</sub></b>', [l, t, 0], '', { align: 'l', dx: 12, dy: -14 });
  }
  private drawFew(): number {
    const w = this.app.world,
      pen = this.pen,
      m = this.mode;
    let n = 0;
    const big = 0.17;
    for (const [k, p] of this.actors.entries()) {
      const x = X(p.x),
        yb = TOP.y0 + p.y * (TOP.y1 - TOP.y0),
        y = Y(p.v);
      w.put(n, x, yb, 0, m === 'hit' ? 0.23 : big);
      w.color(n++, p.c, 1);
      w.put(n, x, y, 0, 0.13);
      w.color(n++, p.c, 1);
      // its velocity as an arrow in space
      const L = 0.62;
      if (Math.abs(p.v) > 0.05) pen.arrow([x, yb, 0], [x + p.v * L, yb + p.w * L * 2.4, 0], p.c, 1, 3, 13);
      // the same molecule in both pictures
      pen.dash([x, yb - big, 0], [x, y, 0], INK, m === 'five' ? 0.3 : 0.55);
      if (m === 'one' || m === 'push1') pen.dash([X(0), y, 0], [x, y, 0], INK, 0.55);
      // where the point has been
      for (let i = 1; i < p.trail.length; i++) {
        const a = p.trail[i - 1],
          b = p.trail[i];
        if (!Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
        const jump = b[2] < 0,
          age = m === 'fly' || m === 'one' ? Math.max(0, 1 - (this.T - Math.abs(b[2])) / 0.35) : 0.8;
        if (age <= 0) continue;
        if (jump) pen.arrow([X(a[0]), Y(a[1]), 0], [X(b[0]), Y(b[1]), 0], INK, 1, 2.6, 12);
        else pen.line([X(a[0]), Y(a[1]), 0], [X(b[0]), Y(b[1]), 0], p.c, 0.75 * age, 2.4);
      }
      if (p.name) pen.text(`n${k}`, p.name, [x, y, 0], 'sm', { dy: y > LOW.y ? -17 : 17 });
      if (p.name && m === 'hit') pen.text(`s${k}`, p.name, [x, yb, 0], 'sm dark');
      if (m === 'one') {
        pen.text('px', `x = ${p.x.toFixed(2)} L`, [x, Y(-VM), 0], 'num', { dy: -12, dx: x > 0 ? -40 : 40 });
        pen.dash([x, y, 0], [x, Y(-VM), 0], INK, 0.55);
        pen.text('pv', `v<sub>x</sub> = ${sgn(p.v * this.v0)} m/s`, [x, y, 0], 'num', {
          align: x > 1 ? 'r' : 'l',
          dx: x > 1 ? -14 : 14,
          dy: p.v > 0 ? -16 : 16,
        });
      }
    }
    if (m === 'hit' && this.hitT)
      pen.text('jump', 'The position stays,<br>the velocity jumps', [X(0.5), Y(-1.9), 0], '', {});
    if (m === 'five') {
      const p = this.actors;
      for (let i = 1; i < 5; i++)
        pen.line([X(p[i - 1].x), Y(p[i - 1].v), 0], [X(p[i].x), Y(p[i].v), 0], INK, 0.45, 1.4);
      if (this.T < 0.12) pen.text('five', 'all at one place', [X(0.5), TOP.y1, 0], '', { dy: -14 });
    }
    if (m === 'push1') {
      pen.arrow([0.9, TOP.y1 + 0.3, 0], [3.4, TOP.y1 + 0.3, 0], HOT, 1, 3.2, 14);
      pen.text('force', 'force to the right', [0.75, TOP.y1 + 0.3, 0], 'warm', { align: 'r' });
    }
    return n;
  }
  private drawAll(dt: number): number {
    const s = this.sim,
      w = this.app.world,
      pen = this.pen,
      m = this.mode,
      show = Math.min(s.n, 6500),
      t = this.flight ? this.part * s.dt : 0,
      watch = m === 'cell' || m === 'slope' || m === 'budget',
      row = m === 'row',
      c = this.cell;
    let n = 0;
    const base = [0.07, 0.15, 0.29],
      col = new Float32Array(3);
    for (let i = 0; i < show; i++) {
      const x = Math.min(1, Math.max(0, (s.x[i] + s.vx[i] * t) / this.L)),
        v = s.vx[i] / this.v0,
        on = watch ? this.inCell(i) : row ? Math.abs(v - 1) < 0.2 : true,
        z = s.z[i] / s.Lz - 0.5;
      THERMAL.put(0.5 + 0.28 * v, col, 0);
      const k = on ? 1 : watch || row ? 0.42 : 0.9,
        q: [number, number, number] =
          on && watch
            ? [0.97, 0.98, 1]
            : [base[0] + (col[0] - base[0]) * k, base[1] + (col[1] - base[1]) * k, base[2] + (col[2] - base[2]) * k],
        r = on && (watch || row) ? 0.05 : 0.03;
      w.put(n, X(x), TOP.y0 + (s.y[i] / s.Ly) * (TOP.y1 - TOP.y0), z * 2 * TOP.z, r);
      w.color(n++, q, 1);
      if (Math.abs(v) > VM) continue;
      w.put(n, X(x), Y(v), 0, r);
      w.color(n++, q, 1);
    }
    if (watch) {
      const x0 = X(c.x - c.hx),
        x1 = X(c.x + c.hx),
        y0 = Y(c.v - c.hv),
        y1 = Y(c.v + c.hv);
      pen.rect(x0, y0, x1, y1, 0, INK, 1, 2.6);
      pen.over.box(x0, TOP.y0, -TOP.z, x1, TOP.y1, TOP.z, INK, 0.75, -1.3);
      pen.dash([x0, TOP.y0, 0], [x0, y1, 0], INK, 0.5);
      pen.dash([x1, TOP.y0, 0], [x1, y1, 0], INK, 0.5);
      pen.text('cnt', `${this.count}`, [x1, y1, 0], 'count', { align: 'l', dx: 9, dy: m === 'budget' ? -12 : 11 });
      if (m === 'cell')
        pen.text('cl', 'here, and with<br>this velocity', [x1, y1, 0], '', { align: 'l', dx: 9, dy: 42 });
      if (m === 'budget') {
        const ym = (y0 + y1) / 2,
          xm = (x0 + x1) / 2,
          A = 0.75;
        pen.arrow([x0 - A, ym, 0], [x0 - 0.06, ym, 0], GAIN, 1, 4, 14);
        pen.arrow([x1 + 0.06, ym, 0], [x1 + A, ym, 0], LOSS, 1, 4, 14);
        pen.arrow([xm, y0 - A, 0], [xm, y0 - 0.06, 0], GAIN, 1, 4, 14);
        pen.arrow([xm, y1 + 0.06, 0], [xm, y1 + A, 0], LOSS, 1, 4, 14);
        pen.text('b1', 'streaming', [x0 - A, ym, 0], 'b', { align: 'r', dx: -5 });
        pen.text('b2', 'force', [xm, y0 - A * 0.75, 0], 'b', { align: 'r', dx: -10 });
        const one = this.flash[this.flash.length - 1];
        if (one)
          pen.text('b3', 'collision', [X(one.x), Y(Math.max(-VM, Math.min(VM, one.up ? one.a : one.b))), 0], 'b', {
            align: 'l',
            dx: 9,
          });
      }
      this.wait = this.wait.map((q) => q - (this.host.playing ? dt : 0));
      for (const f of this.flash) f.t += this.host.playing ? dt : 0;
      this.flash = this.flash.filter((f) => f.t < 1.1);
      if (m === 'budget')
        for (const f of this.flash) {
          // a collision moves the point up or down at the same place
          const z = (v: number) => Y(Math.max(-VM, Math.min(VM, v))),
            e = Math.min(1, f.t / 0.3);
          pen.arrow(
            [X(f.x), z(f.a), 0],
            [X(f.x), z(f.a) + (z(f.b) - z(f.a)) * e, 0],
            f.up ? GAIN : LOSS,
            Math.min(1, (1.1 - f.t) / 0.4),
            2,
            10,
          );
        }
    }
    if (m === 'shear' || m === 'all') {
      const a = m === 'shear' ? 1 : 0;
      if (a)
        for (const v of [-2, -1, 1, 2]) {
          const x = v > 0 ? X(1) - 1.5 : X(0) + 2.6;
          pen.arrow([x, Y(v), 0], [x + v * 0.55, Y(v), 0], INK, 0.95, 3, 13);
        }
    }
    if (m === 'push' && !this.flight)
      for (const x of [-3, -1.2, 1.2, 3]) pen.arrow([x, Y(-1.6), 0], [x, Y(-1.6) + 0.95, 0], INK, 0.95, 3, 13);
    if (m === 'push' || m === 'settle') {
      pen.arrow([0.9, TOP.y1 + 0.3, 0], [3.4, TOP.y1 + 0.3, 0], HOT, 1, 3.2, 14);
      pen.text('force', 'force to the right', [0.75, TOP.y1 + 0.3, 0], 'warm', { align: 'r' });
    }
    if (row) this.drawRow();
    return n;
  }
  /** Number of molecules along x for one velocity: the profile is carried along without changing its shape. */
  private profile(x: number, T: number): number {
    const f = (z: number) => Math.exp(-((z - 0.5) ** 2) / (2 * SIG * SIG)),
      a = x - T;
    return f(a) + f(2 - a) + f(-a);
  }
  private drawRow(): void {
    const pen = this.pen,
      y0 = Y(1.2),
      A = 0.95,
      T = this.T,
      N = 70,
      p: P3[] = [],
      q: P3[] = [];
    pen.line([X(0), Y(0.8), 0], [X(1), Y(0.8), 0], INK, 0.6, 1.2);
    pen.line([X(0), Y(1.2), 0], [X(1), Y(1.2), 0], INK, 0.6, 1.2);
    for (let i = 0; i <= N; i++) {
      const x = i / N,
        a = this.profile(x, T) * A,
        b = this.profile(x, T + 0.055) * A;
      p.push([X(x), y0 + a, 0]);
      q.push([X(x), y0 + b, 0]);
      if (Math.abs(b - a) > 0.012) pen.line([X(x), y0 + a, 0], [X(x), y0 + b, 0], b > a ? GAIN : LOSS, 0.9, 3);
    }
    pen.path(p, INK, 1, 2.4);
    const c = Math.min(0.97, 0.5 + T);
    pen.arrow([X(c), y0 + A * 1.0 + 0.12, 0], [X(c) + 0.9, y0 + A * 1.0 + 0.12, 0], INK, 1, 2.6, 12);
    if (0.5 + T + SIG * 1.7 < 0.93)
      pen.text('rise', 'rises', [X(0.5 + T + SIG * 1.45), y0 + 0.66 * A, 0], 'gain b', { align: 'l' });
    if (0.5 + T < 1.02)
      pen.text('fall', 'falls', [X(0.5 + T - SIG * 1.45), y0 + 0.66 * A, 0], 'loss b', { align: 'r' });
    pen.text('row', 'only molecules with this velocity', [X(1), Y(0.8), 0], 'sm', { align: 'r', dy: 10 });
  }

  panel(): (HTMLElement | null)[] {
    const m = this.mode;
    this.pl = null;
    this.bal = null;
    this.R = {};
    const again = buttons(button(ACTORS.includes(m) ? 'Start again' : 'Release again', () => this.again(), 'main')),
      col = group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'flies left' },
            { p: 0.5, t: 'stands still' },
            { p: 1, t: 'flies right' },
          ],
          'Velocity along x',
        ),
      ),
      where = () => [
        slider({
          label: 'Cell: position',
          sym: 'x/L',
          min: 0.06,
          max: 0.94,
          value: this.cell.x,
          step: 0.01,
          on: (v) => {
            this.cell.x = v;
            this.moved();
          },
        }).el,
        slider({
          label: 'Cell: velocity',
          sym: 'v_x/v_0',
          min: -2,
          max: 2,
          value: this.cell.v,
          step: 0.05,
          format: (v) => v.toFixed(2).replace('-', '−'),
          on: (v) => {
            this.cell.v = v;
            this.moved();
          },
        }).el,
      ];
    if (m === 'slope' || m === 'cell') {
      this.pl = new Plot({
        title: 'Molecules in the cell',
        x: { label: 'Time (L / v₀)', min: 0, max: m === 'slope' ? 3 : undefined },
        y: { label: 'Simulators', min: 0 },
        height: 170,
      });
      this.R = { n: readout('Now in the cell'), d: readout('Change per L/v₀') };
      return [
        group(null, this.host.plot(this.pl), this.R.n.el, this.R.d.el),
        group(null, ...where()),
        group(null, again),
      ];
    }
    if (m === 'budget') {
      this.bal = new Balance();
      this.pl = new Plot({
        title: 'Molecules in the cell',
        x: { label: 'Time (L / v₀)', min: 0 },
        y: { label: 'Simulators', min: 0 },
        height: 130,
      });
      return [
        group(
          'Into the cell and out of it',
          this.bal.el,
          para('Simulators per L/v₀. Green comes in, red goes out.', 'hint'),
        ),
        group(null, this.host.plot(this.pl)),
        group(null, ...where()),
        group(null, again),
      ];
    }
    if (m === 'settle') {
      this.pl = new Plot({
        title: 'Density along the box',
        x: { label: 'Position x / L', min: 0, max: 1 },
        y: { label: 'Density / mean', min: 0 },
        height: 170,
      });
      return [group(null, this.host.plot(this.pl)), group(null, this.pushSlider(), again), col];
    }
    if (m === 'push')
      return [
        group(
          null,
          this.pushSlider(),
          toggle({
            label: 'Flight',
            value: this.flight,
            on: (v) => {
              this.flight = v;
              this.release();
            },
          }).el,
          again,
        ),
        col,
      ];
    if (m === 'all')
      return [
        group(
          null,
          toggle({
            label: 'Collisions',
            value: this.coll,
            on: (v) => {
              this.coll = v;
            },
          }).el,
          again,
        ),
        col,
      ];
    if (m === 'row') return [group(null, again)];
    return [group(null, again), col];
  }
  private pushSlider(): HTMLElement {
    return slider({
      label: 'Force along x',
      sym: 'a',
      min: -2,
      max: 2,
      value: this.acc,
      step: 0.05,
      format: (v) => `${v.toFixed(2).replace('-', '−')} v₀²/L`,
      on: (v) => {
        this.acc = v;
      },
    }).el;
  }
  private moved(): void {
    this.hist = { t: [], n: [] };
    this.flow.fill(0);
    this.raw.fill(0);
    this.span = 0;
    this.flash = [];
  }
  tap(ray: THREE.Ray): void {
    if (this.mode !== 'cell' && this.mode !== 'slope' && this.mode !== 'budget') return;
    const p = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return;
    const x = p.x / (2 * TOP.x) + 0.5,
      v = (p.y - LOW.y) / SV;
    if (x < 0.02 || x > 0.98 || Math.abs(v) > 2.2) return;
    this.cell.x = Math.min(0.94, Math.max(0.06, x));
    this.cell.v = Math.min(2, Math.max(-2, v));
    this.moved();
    this.host.refresh();
  }
  ui(): void {
    const H = this.hist,
      F = this.flow,
      m = this.mode;
    if (this.pl && m === 'settle') {
      const nb = 25,
        b = new Float64Array(nb),
        s = this.sim;
      let e = 0,
        u = 0;
      for (let i = 0; i < s.n; i++) {
        b[Math.min(nb - 1, Math.floor((s.x[i] / this.L) * nb))]++;
        e += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
        u += s.vx[i];
      }
      u /= s.n;
      const T = (s.gas.m * (e / s.n - u * u)) / (3 * KB),
        k = (s.gas.m * this.acc * this.v0 * this.v0) / (KB * T),
        x = Float64Array.from({ length: nb }, (_, i) => (i + 0.5) / nb),
        Z = Math.abs(k) < 1e-6 ? 1 : (Math.exp(k) - 1) / k;
      this.pl.set([
        {
          id: 'n',
          name: 'Gas in the box',
          mark: 'bars',
          color: C.dsmc,
          x,
          y: b.map((q) => (q * nb) / s.n),
          source: 'live DSMC',
        },
        {
          id: 'e',
          name: 'Exponential law in equilibrium',
          mark: 'line',
          dash: [5, 4],
          color: C.boltz,
          x,
          y: x.map((q) => Math.exp(k * q) / Z),
        },
      ]);
      return;
    }
    if (this.pl)
      this.pl.set([
        { id: 'n', name: 'Count in the cell', mark: 'line', color: C.md, x: H.t, y: H.n, source: 'live DSMC' },
      ]);
    if (this.R.n) {
      this.R.n.set(int(this.count));
      const net = F[0] - F[1] + F[2] - F[3] + F[4] - F[5];
      this.R.d.set(sgn(net), 'the slope of the curve');
    }
    if (this.bal) {
      const net = F[0] - F[1] + F[2] - F[3] + F[4] - F[5];
      this.bal.set(
        [
          { name: 'Streaming', up: F[0], down: F[1], text: sgn(F[0] - F[1]) },
          { name: 'Force', up: F[2], down: F[3], text: sgn(F[2] - F[3]) },
          { name: 'Collisions', up: F[4], down: F[5], text: sgn(F[4] - F[5]) },
          { name: 'Change', up: Math.max(0, net), down: Math.max(0, -net), text: sgn(net), sum: true },
        ],
        true,
      );
    }
  }
  badge(): Badge {
    const few = ACTORS.includes(this.mode);
    return few
      ? {
          kind: 'illustration',
          text: 'Drawing with exact motion. **Each sphere stands for one molecule**, shown twice: in space above, in phase space below.',
        }
      : {
          kind: 'simulator',
          text: `**Each point is a simulator**, drawn twice: in space above, in phase space below. A cloud of argon is released in a closed box${this.coll ? '' : ', without collisions'}.`,
        };
  }
  parameters(): Record<string, number | string | boolean> {
    return {
      force_v0v0_per_L: this.acc,
      collisions: this.coll,
      cell_x: this.cell.x,
      cell_v: this.cell.v,
      time: fmt(this.T),
    };
  }
}

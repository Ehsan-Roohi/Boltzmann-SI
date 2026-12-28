/** Two streams of gas that collide: gain, loss and their difference over the map of velocities, and the way to equilibrium. */
import * as THREE from 'three';
import { C, DENSITY, GAINLOSS, Ramp, THERMAL } from '../../engine/colors';
import { cubic2 } from '../../engine/surface';
import {
  button,
  buttons,
  colorbar,
  group,
  para,
  readout,
  slider,
  type Control,
  type Readout,
} from '../../ui/controls';
import { Plot } from '../../ui/plot';
import { clear, fmt, h } from '../../ui/dom';
import { Dsmc } from '../../physics/dsmc';
import { GASES, cMean, dHS, mfpHS } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { N0, T0 } from '../../solvers/cases';
import { run, type Job } from '../../solvers/run';
import type { RelaxFrame } from '../../solvers/jobs';
import { INK, LINE, type P3 } from '../../app/pen';
import type { Badge } from '../../app/chapter';
import { BACK_Y, GAIN, LOSS, LOW, Scene, TOP, sgn, type Host } from './scene';
import { VelMap } from './velmap';

const V = 3.6, // half width of the map in thermal speeds sqrt(kT/m)
  U0 = 1.42, // speed of the streams
  TOTAL = 4,
  HALF = 0.42;
const RED = new Ramp([
    [0, '#17305a'],
    [0.3, '#a33357'],
    [1, '#ffb3c1'],
  ]),
  GREEN = new Ramp([
    [0, '#17305a'],
    [0.3, '#23856a'],
    [1, '#b4f4da'],
  ]);
/** views in which time stands still until the reader lets it run */
const HELD = ['hills', 'loss', 'gain', 'net', 'cancel', 'fluid'],
  FLAT = ['count', 'balance'];
interface Jump {
  a: [number, number];
  b: [number, number];
  up: boolean;
  t: number;
}

export class StreamsScene extends Scene {
  private frames: RelaxFrame[] = [];
  private job: Job | null = null;
  private live = false;
  private steps = 48;
  private tau = 0;
  private going = false;
  private map = new VelMap(V, LOW.r / V, 3.7 / V, LOW.y, BACK_Y);
  private sim!: Dsmc;
  private v0 = 1;
  private tc = 1;
  private part = 0;
  private cell = { x: U0, y: 0 };
  private was = new Uint8Array(0);
  private jumps: Jump[] = [];
  /** seconds until the next arrow of each kind may be drawn */
  private wait = [0, 0];
  /** collisions that end and that begin in the cell: totals and per quarter of a collision time */
  private n = { up: 0, down: 0, time: 0 };
  private bins: { up: number; down: number }[] = [];
  private inside = 0;
  private cT: Control | null = null;
  private bRun: HTMLButtonElement | null = null;
  private pl: Plot | null = null;
  private R: Record<string, Readout> = {};
  private inv = h('div');
  private hold = 0;
  /** what the landscape shows now */
  private drawn = '';
  constructor(host: Host) {
    super(host);
    host.root.add(this.map.field.mesh);
    this.map.high = 3.1;
    this.load(false);
    this.begin();
  }
  open(mode: string): void {
    const was = this.mode;
    super.open(mode);
    this.map.goal = FLAT.includes(mode) ? 0 : 1;
    this.map.y1Shift = mode === 'net' || mode === 'cancel' || mode === 'fluid' ? 0.35 : 0;
    this.going = !HELD.includes(mode);
    this.hold = 0;
    if (mode === 'balance') {
      this.tau = TOTAL;
      this.begin(true);
    } else if (mode === 'shape' && was === 'balance') this.tau = 0;
    else if (mode === 'cancel' || mode === 'fluid') this.tau = 0.5;
    else this.tau = 0;
    if (mode !== 'balance') this.begin();
    if (mode === 'count') this.put(U0, 0);
    if (mode === 'balance') this.put(1.0, 0);
    this.app.world.depart(0.9);
  }
  again(): void {
    this.t = 0;
    this.hold = 0;
    this.tau = 0;
    this.begin(this.mode === 'balance');
    if (this.mode === 'balance') this.tau = TOTAL;
    this.tally();
  }
  leave(): void {
    super.leave();
    this.map.hide();
  }
  stop(): void {
    this.job?.stop();
    this.job = null;
  }

  // ---- the solution of the full equation ------------------------------------------------------------
  /** Computed beforehand with the solver of this project, or on this device. */
  private load(live: boolean): void {
    this.live = live;
    this.frames = [];
    this.stop();
    if (live) {
      this.steps = 48;
      this.job = run<RelaxFrame>(
        'relax',
        { N: 32, steps: this.steps, dt: TOTAL / this.steps, a: U0 },
        (d) => {
          this.frames.push(d);
        },
        () => {
          this.job = null;
        },
      );
      return;
    }
    void Promise.all([
      fetch('./data/relax.json').then((r) => r.json()),
      fetch('./data/relax.bin').then((r) => r.arrayBuffer()),
    ])
      .then(
        ([m, b]: [
          {
            N: number;
            L: number;
            steps: number;
            scale: number[];
            frames: Omit<RelaxFrame, 'f' | 'gain' | 'loss' | 'fx' | 'N' | 'L'>[];
          },
          ArrayBuffer,
        ]) => {
          if (this.live) return;
          const W = new Uint16Array(b),
            n2 = m.N * m.N,
            get = (i: number, j: number) => {
              const o = new Float32Array(n2),
                q = (i * 3 + j) * n2;
              for (let k = 0; k < n2; k++) o[k] = (W[q + k] * m.scale[j]) / 65535;
              return o;
            };
          this.steps = m.steps;
          this.frames = m.frames.map((f, i) => ({
            ...f,
            N: m.N,
            L: m.L,
            f: get(i, 0),
            gain: get(i, 1),
            loss: get(i, 2),
            fx: new Float32Array(0),
          }));
        },
      )
      .catch(() => this.load(true));
  }
  private at(tau = this.tau): { a: RelaxFrame; b: RelaxFrame; u: number } | null {
    const F = this.frames;
    if (!F.length) return null;
    const q = Math.min(F.length - 1, (tau / TOTAL) * this.steps),
      i = Math.floor(q);
    return { a: F[i], b: F[Math.min(F.length - 1, i + 1)], u: q - i };
  }
  /** Value of one of the fields at a velocity and at the present time. */
  private value(k: 'f' | 'gain' | 'loss', x: number, y: number, tau = this.tau): number {
    const q = this.at(tau);
    if (!q) return 0;
    const N = q.a.N,
      L = q.a.L,
      i = ((x + L) / (2 * L)) * N - 0.5,
      j = ((y + L) / (2 * L)) * N - 0.5;
    return cubic2(q.a[k], N, i, j) * (1 - q.u) + (q.u > 0 ? cubic2(q.b[k], N, i, j) * q.u : 0);
  }
  /** Integral of a field over the cell. */
  private overCell(k: 'f' | 'gain' | 'loss', tau: number): number {
    let s = 0;
    const m = 5;
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m; j++)
        s += this.value(
          k,
          this.cell.x + ((i + 0.5) / m - 0.5) * 2 * HALF,
          this.cell.y + ((j + 0.5) / m - 0.5) * 2 * HALF,
          tau,
        );
    return (s / (m * m)) * 4 * HALF * HALF;
  }

  // ---- the same gas as particles ----------------------------------------------------------------------
  private begin(equilibrium = false): void {
    const g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      c1 = Math.sqrt((KB * T0) / g.m),
      H = lam * 0.9,
      th = Math.sqrt(1 - (U0 * U0) / 3),
      tc = lam / cMean(g.m, T0),
      asp = TOP.x / ((TOP.y1 - TOP.y0) / 2);
    this.sim = new Dsmc({
      gas: g,
      model: 'HS',
      L: [asp * H, H],
      depth: H,
      cells: [10, 3],
      particles: Math.min(9000, Math.round(this.app.stage.quality.simulators * 0.3)),
      n0: N0,
      T0,
      dt: 0.02 * tc,
      seed: 4,
      Ths: T0,
      init: (r, _x, _y, v) => {
        if (equilibrium) return;
        v[0] = c1 * (th * r.normal() + (r.next() < 0.5 ? U0 : -U0));
        v[1] = c1 * th * r.normal();
        v[2] = c1 * th * r.normal();
      },
    });
    this.v0 = c1;
    this.tc = tc;
    this.part = 0;
    this.jumps = [];
    this.was = new Uint8Array(this.sim.cap);
    this.tally();
  }
  private tally(): void {
    this.n = { up: 0, down: 0, time: 0 };
    this.bins = [];
  }
  private put(x: number, y: number): void {
    this.cell = { x: Math.max(-3, Math.min(3, x)), y: Math.max(-3, Math.min(3, y)) };
    this.jumps = [];
    this.tally();
  }
  private inCell(i: number): boolean {
    const s = this.sim;
    return Math.abs(s.vx[i] / this.v0 - this.cell.x) < HALF && Math.abs(s.vy[i] / this.v0 - this.cell.y) < HALF;
  }
  private step(collide: boolean): void {
    const s = this.sim;
    if (!collide) {
      s.move();
      return;
    }
    const watch = FLAT.includes(this.mode),
      px = watch ? s.vx.slice(0, s.n) : null,
      py = watch ? s.vy.slice(0, s.n) : null;
    if (watch) for (let i = 0; i < s.n; i++) this.was[i] = this.inCell(i) ? 1 : 0;
    s.trace = watch ? [] : null;
    s.step(false);
    if (watch && s.trace && px && py) {
      const k = Math.min(400, Math.floor((s.time / this.tc) * 4)),
        b = (this.bins[k] ??= { up: 0, down: 0 });
      for (const q of s.trace)
        if (q.hit)
          for (const z of [q.i, q.j]) {
            const from = this.was[z] === 1,
              to = this.inCell(z);
            if (from) {
              b.down++;
              this.n.down++;
            }
            if (to) {
              b.up++;
              this.n.up++;
            }
            if (from === to) continue;
            const w = to ? 0 : 1;
            if (this.wait[w] > 0) continue;
            this.wait[w] = 0.26;
            this.jumps.push({
              a: [px[z] / this.v0, py[z] / this.v0],
              b: [s.vx[z] / this.v0, s.vy[z] / this.v0],
              up: to,
              t: 0,
            });
          }
      this.n.time += s.dt / this.tc;
    }
    s.trace = null;
    let c = 0;
    for (let i = 0; i < s.n; i++) if (this.inCell(i)) c++;
    this.inside = c;
  }

  frame(dt: number): void {
    const m = this.mode,
      w = this.app.world,
      pen = this.pen,
      map = this.map,
      play = this.host.playing && !w.travelling,
      s = this.sim;
    if (play) {
      this.t += dt;
      this.wait = this.wait.map((q) => q - dt);
      const slow = FLAT.includes(m) ? 0.26 : 0.42,
        step = dt * slow * this.host.rate;
      if (this.going && this.frames.length > 2 && (m === 'balance' || this.t > 0.8)) {
        const last = this.frames[this.frames.length - 1].t;
        if (this.tau < Math.min(TOTAL, last) - 1e-9) this.tau = Math.min(this.tau + step, TOTAL, last);
        else if (m === 'fill' || m === 'settle' || m === 'shape') {
          this.hold += dt;
          if (this.hold > 3.5) this.again();
        }
        this.cT?.set(this.tau, true);
        this.part += step / 0.02;
        let g = 0;
        while (this.part >= 1 && g++ < 10) {
          this.step(true);
          this.part -= 1;
        }
        if (this.part > 1) this.part = 0;
      } else {
        // the streams fly through one another; collisions wait
        this.part += (dt * 0.3 * this.host.rate) / 0.02;
        let g = 0;
        while (this.part >= 1 && g++ < 10) {
          this.step(false);
          this.part -= 1;
        }
        if (this.part > 1) this.part = 0;
      }
    }
    map.update(dt);
    pen.begin();
    // above: the gas in space
    const show = Math.min(s.n, 3600),
      t = this.part * s.dt;
    let n = 0;
    for (let i = 0; i < show; i++) {
      const fx = (s.x[i] + s.vx[i] * t) / s.Lx,
        fy = (s.y[i] + s.vy[i] * t) / s.Ly,
        fz = (s.z[i] + s.vz[i] * t) / s.Lz;
      w.put(
        n,
        (fx - Math.floor(fx) - 0.5) * 2 * TOP.x,
        TOP.y0 + (fy - Math.floor(fy)) * (TOP.y1 - TOP.y0),
        (fz - Math.floor(fz) - 0.5) * 2 * TOP.z,
        0.036,
      );
      THERMAL.put(0.5 + 0.2 * (s.vx[i] / this.v0), w.tc, 4 * n);
      w.tc[4 * n++ + 3] = 1;
    }
    pen.lines.box(-TOP.x, TOP.y0, -TOP.z, TOP.x, TOP.y1, TOP.z, LINE, 0.45, 1);
    pen.text('sp', '<b>In space</b>', [-TOP.x, TOP.y1, 0], '', { align: 'l', dy: -14 });
    if ((m === 'hills' || m === 'fill') && this.tau < 0.6) {
      pen.text('sr', 'half fly right', [TOP.x, TOP.y1, 0], 'warm', { align: 'r', dy: -14 });
      pen.text('sl', 'half fly left', [0, TOP.y1, 0], 'cool', { dy: -14 });
    }
    n = FLAT.includes(m) ? this.points(n, dt) : this.surface(n);
    w.commit(dt, n);
    pen.end();
  }
  /** Points on the upright map, with the cell and the jumps that begin or end in it. */
  private points(n: number, dt: number): number {
    const s = this.sim,
      w = this.app.world,
      pen = this.pen,
      map = this.map,
      show = Math.min(s.n, 4200),
      c = this.cell,
      base = [0.07, 0.15, 0.29],
      col = new Float32Array(3);
    map.hide();
    pen.text('mp', '<b>Map of velocities</b>', [-TOP.x, LOW.y + LOW.r, 0], '', { align: 'l' });
    if (map.k > 0.02) {
      map.axes(pen, { right: 'flies right', left: 'flies left', up: 'up', down: 'down' });
      return n;
    }
    for (let i = 0; i < show; i++) {
      const x = s.vx[i] / this.v0,
        y = s.vy[i] / this.v0;
      if (Math.abs(x) > V || Math.abs(y) > V) continue;
      const on = this.inCell(i),
        p = map.at(x, y);
      w.put(n, p[0], p[1], 0, on ? 0.042 : 0.03);
      THERMAL.put(0.5 + 0.2 * x, col, 0);
      const k = on ? 1 : 0.5;
      w.color(n++, on ? INK : [0, 1, 2].map((z) => base[z] + (col[z] - base[z]) * k), 1);
    }
    map.axes(pen, { right: 'flies right', left: 'flies left', up: 'flies up', down: 'flies down' });
    const a = map.at(c.x - HALF, c.y - HALF),
      b = map.at(c.x + HALF, c.y + HALF);
    pen.rect(a[0], a[1], b[0], b[1], 0, INK, 1, 2.6);
    pen.text('cn', String(this.inside), [b[0], b[1], 0], 'count', { align: 'l', dx: 6, dy: -11 });
    this.jumps = this.jumps.filter((j) => (j.t += this.host.playing ? dt : 0) < 1.5);
    for (const j of this.jumps) {
      const e = Math.min(1, j.t / 0.4),
        al = Math.min(1, (1.5 - j.t) / 0.5),
        p = map.at(Math.max(-V, Math.min(V, j.a[0])), Math.max(-V, Math.min(V, j.a[1]))),
        q = map.at(Math.max(-V, Math.min(V, j.b[0])), Math.max(-V, Math.min(V, j.b[1]))),
        z: P3 = [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, 0];
      pen.arrow(p, z, j.up ? GAIN : LOSS, al, 3.2, 13);
    }
    pen.text('g', 'arrives: gain', [TOP.x, LOW.y + LOW.r, 0], 'gain', { align: 'r' });
    pen.text('l', 'leaves: loss', [TOP.x, LOW.y + LOW.r, 0], 'loss', { align: 'r', dy: 19 });
    return n;
  }
  private surface(n: number): number {
    const pen = this.pen,
      map = this.map,
      m = this.mode,
      F = this.frames;
    if (!F.length) {
      map.hide();
      pen.text('wait', 'Loading the solution', [0, LOW.y, 0], '');
      return n;
    }
    const top = 0.235,
      lm = 0.207,
      kinds: Record<string, 'f' | 'gain' | 'loss' | 'net'> = {
        loss: 'loss',
        gain: 'gain',
        net: 'net',
        cancel: 'net',
        fluid: 'net',
      },
      kind = kinds[m] ?? 'f',
      state = `${m} ${this.tau.toFixed(4)} ${map.k.toFixed(3)} ${this.live ? F.length : 0}`,
      same = state === this.drawn && map.field.mesh.visible;
    this.drawn = state;
    if (same) {
      /* the landscape has not changed since the last frame */
    } else if (kind === 'f') {
      const tinted = m === 'settle';
      map.hillsBy(
        (x, y) => Math.max(0, this.value('f', x, y)) / top,
        (x, y, z, out) => {
          if (tinted) {
            const q = (this.value('gain', x, y) - this.value('loss', x, y)) / 0.1;
            GAINLOSS.put(Math.sign(q) * Math.min(1, Math.abs(q)) ** 0.7, out, 0);
          } else if (m === 'shape') DENSITY.put(0.12 + 1.35 * z, out, 0);
          else {
            // the colour of the molecules above, darker where there are few
            THERMAL.put(0.5 + 0.2 * x, out, 0);
            const k = Math.min(1, 0.12 + 3.2 * z);
            out[0] = 0.07 + (out[0] - 0.07) * k;
            out[1] = 0.15 + (out[1] - 0.15) * k;
            out[2] = 0.29 + (out[2] - 0.29) * k;
          }
        },
      );
    } else if (kind === 'net') {
      map.hillsBy(
        (x, y) => ((this.value('gain', x, y) - this.value('loss', x, y)) / lm) * 1.15,
        (_x, _y, z, out) => GAINLOSS.put(Math.sign(z) * Math.min(1, Math.abs(z) * 2.2) ** 0.7, out, 0),
      );
    } else
      map.hillsBy(
        (x, y) => Math.max(0, this.value(kind, x, y)) / lm,
        (_x, _y, z, out) => (kind === 'loss' ? RED : GREEN).put(Math.min(1, z * 1.15), out, 0),
      );
    map.axes(pen, { right: 'flies right', left: 'flies left', up: 'up', down: 'down' });
    const H = map.high * map.k,
      peak = (x: number, y: number) => {
        const v =
          kind === 'f'
            ? this.value('f', x, y) / top
            : kind === 'net'
              ? ((this.value('gain', x, y) - this.value('loss', x, y)) / lm) * 1.15
              : this.value(kind, x, y) / lm;
        return map.at(x, y, v * H);
      };
    if (map.k < 0.9) return n;
    // the cut from left to right that the plot shows, drawn over the landscape
    if (m !== 'gain') {
      const N = 84,
        at = (i: number): P3 => {
          const q = peak(V * ((2 * i) / N - 1), 0);
          return [q[0], q[1] + 0.03, q[2] + 0.03];
        };
      for (let i = 1; i <= N; i++) {
        pen.line(at(i - 1), at(i), INK, 0.9, 2.2, pen.lines);
        // where a hill stands in front of it, it shines through a little
        if (kind === 'net') pen.line(at(i - 1), at(i), INK, 0.3, 1.6);
      }
    }
    const tag = (k: string, x: number, y: number, t: string, cls: string, up = 0.3) => {
      const p = peak(x, y);
      pen.line([p[0], p[1] + 0.03, p[2]], [p[0], p[1] + up - 0.08, p[2]], INK, 0.7, 1.2);
      pen.text(k, t, [p[0], p[1] + up, p[2]], cls, { dy: -7 });
    };
    if (m === 'hills' || (m === 'fill' && this.tau < 0.7)) {
      tag('h1', U0, 0, 'many fly right', 'warm');
      tag('h2', -U0, 0, 'many fly left', 'cool');
      if (m === 'hills') {
        const a = map.at(0, -2.5, 0.1),
          b = peak(0, -0.35);
        pen.line([a[0], a[1] + 0.12, a[2]], b, INK, 0.7, 1.2);
        pen.text('h3', 'hardly any stand still', a, '', { dy: 7 });
      }
    } else if (m === 'fill' && this.tau > 2.6) tag('h4', 0, 0, 'one hill is left', '');
    if (m === 'loss' && this.tau < 0.4) {
      tag('l1', U0, 0, 'many leave here', '');
      tag('l2', -U0, 0, 'and here', '');
    }
    if (m === 'gain' && this.tau < 0.4) {
      tag('g0', 0, 0, 'they arrive all over the middle', '', 1.25);
      // the circle on which molecules of the two streams land
      const p: P3[] = [];
      for (let i = 0; i <= 64; i++) {
        const u = (2 * Math.PI * i) / 64,
          q = peak(U0 * Math.cos(u), U0 * Math.sin(u));
        p.push([q[0], q[1] + 0.04, q[2]]);
      }
      pen.path(p, INK, 0.95, 2.2, pen.lines);
      const b = peak(0, -U0);
      pen.text('g1', this.app.narrow ? 'the circle' : 'the circle between the streams', b, 'sm', { dy: 13 });
    }
    if (kind === 'net' && this.tau < 1.2) {
      tag('n0', 0, 0, 'more arrive than leave', '', 1.0);
      const a = peak(U0 + 0.3, 0.45),
        b = map.at(V * 1.02, 0.1, 0);
      pen.text('n1', 'more leave<br>than arrive', b, '', { align: 'l', dx: 4 });
      pen.line(b, a, INK, 0.8, 1.2);
    }
    if (m === 'settle') {
      const q = this.tau;
      if (q < 1.1) {
        tag('s0', 0, 0, 'grows', '', 0.8);
        tag('s1', U0, 0, 'shrinks', '');
        tag('s2', -U0, 0, 'shrinks', '');
      } else if (q > 3) tag('s3', 0, 0, 'gain = loss everywhere', '');
    }
    if (m === 'shape')
      tag('m', 0, 0, this.tau > 3 ? 'Maxwell’s distribution' : `${this.tau.toFixed(1)} collisions per molecule`, '');
    return n;
  }

  panel(): (HTMLElement | null)[] {
    const m = this.mode;
    this.pl = null;
    this.R = {};
    this.cT = null;
    this.bRun = null;
    const again = () => buttons(button('Run again', () => this.again(), 'main')),
      time = () => {
        this.cT = slider({
          label: 'Time',
          min: 0,
          max: TOTAL,
          value: this.tau,
          step: 0.02,
          format: (v) => `${v.toFixed(2)} collision times`,
          on: (v) => {
            this.tau = v;
            this.going = false;
            this.name();
          },
        });
        this.bRun = button(
          '',
          () => {
            this.going = !this.going;
            if (this.going && this.tau >= TOTAL - 0.01) this.tau = 0;
            this.t = 1;
            this.name();
          },
          'main',
        );
        this.name();
        return group(null, buttons(this.bRun), this.cT.el);
      };
    if (m === 'hills')
      return [
        group(
          'Colour',
          colorbar(
            THERMAL.gradient(),
            [
              { p: 0, t: 'flies left' },
              { p: 0.5, t: '0' },
              { p: 1, t: 'flies right' },
            ],
            'Velocity along x, the same above and below',
          ),
        ),
      ];
    if (m === 'loss' || m === 'gain' || m === 'net') {
      this.pl = new Plot({
        title: 'Cut through the middle, from left to right',
        x: { label: 'Velocity to the right (thermal speeds)', min: -3.5, max: 3.5 },
        y: { label: 'Molecules per collision time', min: m === 'net' ? undefined : 0 },
        height: 170,
      });
      return [group(null, this.host.plot(this.pl)), time(), this.source()];
    }
    if (m === 'cancel' || m === 'fluid') return [group('Sum over all velocities', this.inv), time()];
    if (m === 'count') {
      this.pl = new Plot({
        title: 'Collisions into and out of the frame',
        x: { label: 'Time (mean collision times)', min: 0, max: TOTAL },
        y: { label: 'Per molecule and time', min: 0 },
        height: 170,
      });
      return [
        group(null, this.host.plot(this.pl)),
        group(
          'Put the frame',
          buttons(
            button('on a stream', () => this.put(U0, 0)),
            button('in the middle', () => this.put(0, 0)),
            button('at the edge', () => this.put(0, 2)),
          ),
          para('Or tap the map.', 'hint'),
        ),
        group(null, again()),
      ];
    }
    if (m === 'balance') {
      this.R = {
        u: readout('Arrived so far', '', { big: true }),
        d: readout('Left so far', '', { big: true }),
        n: readout('In the frame now'),
      };
      return [
        group(null, this.R.u.el, this.R.d.el, this.R.n.el),
        group(null, para('Tap the map to move the frame.', 'hint')),
      ];
    }
    this.pl = new Plot({
      title: 'Boltzmann’s H',
      x: { label: 'Time (mean collision times)', min: 0, max: TOTAL },
      y: { label: 'H per molecule' },
      height: 150,
    });
    this.R = { a: readout('Spread along the streams / mean spread', '', { sym: 'T_x/T' }) };
    return [
      group(null, this.host.plot(this.pl), this.R.a.el),
      group(null, again()),
      m === 'settle'
        ? group(
            'Colour',
            colorbar(
              GAINLOSS.gradient(),
              [
                { p: 0, t: 'shrinks' },
                { p: 0.5, t: 'stays' },
                { p: 1, t: 'grows' },
              ],
              'Gain minus loss',
            ),
          )
        : null,
      this.source(),
    ];
  }
  private name(): void {
    if (this.bRun) this.bRun.textContent = this.going ? 'Stop time here' : 'Let time run';
  }
  private source(): HTMLElement {
    return group(
      null,
      buttons(
        button('Compute it on this device', () => {
          this.load(true);
          this.again();
          this.going = true;
          this.name();
        }),
      ),
    );
  }
  tap(ray: THREE.Ray): void {
    if (!FLAT.includes(this.mode)) return;
    const v = this.map.pick(ray);
    if (v) this.put(v[0], v[1]);
  }
  clock(): string {
    return this.mode === 'balance' ? '' : `${this.tau.toFixed(2)} collision times`;
  }
  ui(): void {
    const F = this.frames,
      m = this.mode;
    if (this.R.u) {
      this.R.u.set(String(this.n.up));
      this.R.d.set(String(this.n.down), `difference ${sgn(this.n.up - this.n.down)}, by chance`);
      this.R.n.set(String(this.inside));
    }
    if (!F.length) return;
    if (this.live) this.app.setBadge(this.badge());
    if (m === 'loss' || m === 'gain' || m === 'net') {
      const x = Float64Array.from({ length: 71 }, (_, i) => -3.5 + i * 0.1),
        g = x.map((q) => this.value('gain', q, 0)),
        l = x.map((q) => this.value('loss', q, 0));
      this.pl?.set(
        [
          { id: 'l', name: 'Loss', mark: 'line', color: C.loss, x, y: l, alpha: m === 'gain' ? 0.45 : 1 },
          { id: 'g', name: 'Gain', mark: 'line', color: C.gain, x, y: g, alpha: m === 'loss' ? 0.45 : 1 },
          ...(m === 'net'
            ? [
                {
                  id: 'n',
                  name: 'Gain minus loss',
                  mark: 'area' as const,
                  color: C.md,
                  x,
                  y: g.map((q, i) => q - l[i]),
                  alpha: 0.4,
                },
              ]
            : []),
        ],
        m === 'net' ? [{ axis: 'y', at: 0 }] : [],
      );
      return;
    }
    if (m === 'cancel' || m === 'fluid') {
      const i = Math.min(F.length - 1, Math.round((this.tau / TOTAL) * this.steps)),
        f = F[i],
        N = f.N,
        dv = (2 * f.L) / N,
        sum = [0, 0, 0, 0, 0, 0, 0, 0];
      for (let a = 0; a < N; a++)
        for (let b = 0; b < N; b++) {
          const k = a * N + b,
            x = -f.L + (a + 0.5) * dv,
            y = -f.L + (b + 0.5) * dv,
            G = f.gain[k] * dv * dv,
            S = f.loss[k] * dv * dv,
            q = [1, x, y, x * x - y * y];
          for (let z = 0; z < 4; z++) {
            sum[2 * z] += q[z] * G;
            sum[2 * z + 1] += q[z] * S;
          }
        }
      const e = (v: number) => (Math.abs(v) < 5e-4 ? '0.000' : v.toFixed(3).replace('-', '−')),
        row = (name: string, a: number, b: number) =>
          h('tr', null, h('td', null, name), h('td', null, e(a)), h('td', null, e(b)), h('td', null, e(a - b)));
      clear(this.inv).append(
        h(
          'table',
          { class: 'tab' },
          h(
            'tr',
            null,
            ['', 'Gain', 'Loss', 'Sum'].map((q) => h('th', { scope: 'col' }, q)),
          ),
          row('Molecules', sum[0], sum[1]),
          row('Momentum x', sum[2], sum[3]),
          row('Momentum y', sum[4], sum[5]),
          h('tr', null, h('td', null, 'Energy'), h('td', null, ''), h('td', null, ''), h('td', null, e(f.fixed[4]))),
          m === 'fluid' ? row('vx² − vy²', sum[6], sum[7]) : null,
        ),
        h(
          'p',
          { class: 'hint' },
          m === 'fluid'
            ? 'The last line is part of the stress. It is not protected: collisions wear it down.'
            : 'Per molecule and collision time, in thermal units.',
        ),
      );
      return;
    }
    if (m === 'count') {
      const x = Float64Array.from({ length: 41 }, (_, i) => (i * TOTAL) / 40),
        n = this.sim.n,
        k = this.bins.length,
        t = Float64Array.from({ length: Math.max(0, k - 1) }, (_, i) => (i + 0.5) / 4);
      this.pl?.set([
        {
          id: 'l',
          name: 'Loss',
          mark: 'line',
          color: C.loss,
          x,
          y: x.map((q) => this.overCell('loss', q)),
          source: 'full Boltzmann equation',
        },
        {
          id: 'g',
          name: 'Gain',
          mark: 'line',
          color: C.gain,
          x,
          y: x.map((q) => this.overCell('gain', q)),
          source: 'full Boltzmann equation',
        },
        {
          id: 'ld',
          name: 'counted',
          mark: 'dots',
          color: C.loss,
          x: t,
          y: t.map((_, i) => ((this.bins[i]?.down ?? 0) * 4) / n),
          source: 'live DSMC',
        },
        {
          id: 'gd',
          name: 'counted',
          mark: 'dots',
          color: C.gain,
          x: t,
          y: t.map((_, i) => ((this.bins[i]?.up ?? 0) * 4) / n),
          source: 'live DSMC',
        },
      ]);
      if (this.pl) {
        this.pl.cursor = this.tau;
        this.pl.redraw();
      }
      return;
    }
    if (!this.pl) return;
    this.pl.set(
      [
        {
          id: 'H',
          name: 'H',
          mark: 'line',
          color: C.boltz,
          x: F.map((q) => q.t),
          y: F.map((q) => q.H / q.n),
          source: this.live ? 'live deterministic solver' : 'precomputed, full Boltzmann',
        },
      ],
      [{ axis: 'y', at: -1.5 * (Math.log(2 * Math.PI) + 1), label: 'Maxwellian' }],
    );
    this.pl.cursor = this.tau;
    this.pl.redraw();
    const f = F[Math.min(F.length - 1, Math.round((this.tau / TOTAL) * this.steps))];
    this.R.a?.set(fmt(f.Tx / f.T, 3), 'equal to 1 when no direction is preferred');
  }
  badge(): Badge {
    const N = this.frames[0]?.N ?? 32,
      done = this.frames.length,
      how = this.live ? 'computed on this device' : 'computed beforehand with this project’s spectral solver';
    return {
      kind: 'simulator',
      text:
        this.live && done < this.steps
          ? `**Computing the collision term on this device**, step ${done} of ${this.steps}, on ${N}³ velocities.`
          : FLAT.includes(this.mode)
            ? '**Each point is a simulator** of argon, drawn in space above and by its velocity below. The arrows are real collisions of this run.'
            : `**Below: solution of the full Boltzmann equation** on ${N}³ velocities, ${how}. Above: simulators of the same gas.`,
    };
  }
  parameters(): Record<string, number | string | boolean> {
    return {
      velocity_grid: this.frames[0]?.N ?? 0,
      time_collisions: this.tau,
      frame_vx: this.cell.x,
      frame_vy: this.cell.y,
    };
  }
}

import * as THREE from 'three';
import { Chart, Problem, METHOD, INK, LINE, ink, json, lerp, type Row, type Shot, type Tries } from './problem';
import type { Badge, Region } from '../../app/chapter';
import { button, buttons, choice, colorbar, group, para, readout, toggle, type Readout } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { C, SPEED, THERMAL, hex } from '../../engine/colors';
import { solid } from '../../engine/surface';
import type { Dsmc } from '../../physics/dsmc';
import { cMean } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { erf } from '../../physics/special';
import { expansion, radiometer, transpiration, N0, T0 } from '../../solvers/cases';

type Limit = 'free' | 'wave';
export interface ExpansionAsk {
  Kn: number;
  /** curves under the gas: the density or the two temperatures */
  view?: 'n' | 'T';
  lines?: Limit[];
  /** time at which it starts again, in widths of the gas over the thermal speed */
  end?: number;
}
/** speed of sound of a monatomic gas in units of sqrt(kT/m) */
const A0 = Math.sqrt(5 / 3),
  /** width of the gas at the start, in scene units, and the floor of the box */
  X = 3.7,
  BASE = 0.75;

/** Gas released into empty space: live DSMC between two exact limits. */
export class ExpansionProblem extends Problem<ExpansionAsk> {
  readonly name = 'Into the vacuum';
  private Kn = 0.05;
  private view: 'n' | 'T' = 'n';
  private lines = new Set<Limit>();
  private s: Dsmc | null = null;
  private L0 = 1;
  private cs = 1;
  private end = 1.6;
  private hold = 0;
  private rest = 0;
  private pn!: Plot;
  private pt!: Plot;
  private x: number[] = [];
  private n: number[] = [];
  private Ta: number[] = [];
  private Tc: number[] = [];
  private cK?: { set: (v: string, s?: boolean) => void };
  private cV?: { set: (v: 'n' | 'T', s?: boolean) => void };
  private cL: Partial<Record<Limit, { set: (v: boolean, s?: boolean) => void }>> = {};
  ask(o: ExpansionAsk): void {
    this.Kn = o.Kn;
    this.view = o.view ?? 'n';
    this.lines = new Set(o.lines ?? []);
    this.end = o.end ?? 1.6;
    this.start();
    this.sync();
  }
  private sync(): void {
    this.cK?.set(String(this.Kn), true);
    this.cV?.set(this.view, true);
    for (const k of ['free', 'wave'] as Limit[]) this.cL[k]?.set(this.lines.has(k), true);
    if (this.pn) this.ui();
    this.refresh();
  }
  start(): void {
    const e = expansion({
      Kn: this.Kn,
      N: Math.min(26000, Math.round(this.app.stage.quality.simulators * 0.5)),
      seed: 1 + Math.floor(Math.random() * 1e6),
    });
    this.s = e.sim;
    this.L0 = e.L0;
    this.cs = e.s;
    this.hold = 1.1;
    this.rest = 0;
    this.app.world.depart(0.6);
  }
  stop(): void {
    this.s = null;
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator.** ${int(this.s?.n ?? 0)} are left in the box. Before the release the mean free path was ${this.Kn >= 100 ? 'far longer than the gas is wide' : `${fmt(this.Kn, 2)} of the width of the gas`}.`,
    };
  }
  shot(nar: boolean): Shot {
    return { at: [0, nar ? -0.6 : -0.1, 0], yaw: 0, pitch: 0.06, w: 17, h: nar ? 13.4 : 11.4 };
  }
  panel(): HTMLElement[] {
    this.pn = new Plot({
      title: 'Density along the box',
      x: { label: 'Distance (widths of the gas at the start)', min: 0, max: 4 },
      y: { label: 'Density n / n₀', min: 0, max: 1.05 },
      height: 190,
    });
    this.pt = new Plot({
      title: 'Temperature in two directions',
      x: { label: 'Distance (widths of the gas at the start)', min: 0, max: 4 },
      y: { label: 'T / T₀', min: 0, max: 1.15 },
      height: 180,
    });
    this.plots = [this.pn, this.pt];
    const kn = choice({
        label: 'Free path before the release, over the width of the gas',
        wrap: true,
        options: [
          { id: '0.02', label: '0.02' },
          { id: '0.05', label: '0.05' },
          { id: '0.2', label: '0.2' },
          { id: '1', label: '1' },
          { id: '1000', label: 'no collisions' },
        ],
        value: String(this.Kn),
        on: (v) => {
          this.Kn = +v;
          this.end = 1.6;
          this.start();
          this.sync();
        },
      }),
      view = choice<'n' | 'T'>({
        label: 'Curves under the gas',
        options: [
          { id: 'n', label: 'Density' },
          { id: 'T', label: 'Temperatures' },
        ],
        value: this.view,
        on: (v) => {
          this.view = v;
        },
      }),
      sw = (k: Limit, label: string, color: string) => {
        const t = toggle({
          label,
          color,
          value: this.lines.has(k),
          on: (v) => {
            if (v) this.lines.add(k);
            else this.lines.delete(k);
            this.ui();
          },
        });
        this.cL[k] = t;
        return t.el;
      };
    this.cK = kn;
    this.cV = view;
    return [
      group(null, buttons(button('Release again', () => this.start(), 'main')), this.pn.el, this.pt.el),
      group(
        null,
        kn.el,
        view.el,
        sw('free', 'Exact: no collisions', C.boltz),
        sw('wave', 'Exact: very many collisions', C.ns),
      ),
      group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'moves left' },
            { p: 1, t: 'moves right' },
          ],
          'Velocity along the box',
        ),
      ),
    ];
  }
  region(): Region | null {
    return {
      min: [-2 * X, BASE, -X / 2],
      max: [2 * X, BASE + X, X / 2],
      n: [8, 1, 1],
      pull: 'Pull the slabs apart',
    };
  }
  rows(): Row[] {
    return [
      { m: 'md', how: '', note: 'see the chapter on entropy for the same expansion with real molecules' },
      { m: 'dsmc', how: 'live', note: 'hard spheres' },
      { m: 'boltz', how: 'analytical', note: 'exact for free flight, the limit of large Kn' },
      {
        m: 'ns',
        how: 'analytical',
        note: 'Euler rarefaction wave, the limit of small Kn, valid until the wave meets the closed end',
      },
      { m: 'ai', how: '', note: 'no published network for this flow' },
    ];
  }
  private get t(): number {
    return this.s ? (this.s.time * this.cs) / this.L0 : 0;
  }
  frame(dt: number, playing: boolean): void {
    if (!this.s) return;
    const w = this.app.world,
      t0 = performance.now();
    if (playing && !w.travelling) {
      if (this.hold > 0) this.hold -= dt;
      else if (this.t < this.end) {
        let k = Math.max(1, Math.round((dt * 0.16 * this.rate * this.L0) / this.cs / this.s.dt));
        while (k-- > 0 && performance.now() - t0 < 10) this.s.step(false);
      } else if ((this.rest += dt) > 3) this.start();
    }
    const s = this.s,
      n = Math.min(5200, s.n),
      st = s.n / Math.max(1, n);
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / this.L0 - 2) * X, BASE + (s.y[i] / s.Ly) * X, (s.z[i] / s.Lz - 0.5) * X, 0.036);
      THERMAL.put(0.5 + 0.2 * (s.vx[i] / this.cs), w.tc, 4 * j);
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    this.measure();
    this.draw();
  }
  /** Density and the two temperatures in slices of the box. */
  private measure(): void {
    const s = this.s!,
      nb = 48,
      dx = 4 / nb,
      N = new Float64Array(nb),
      U = new Float64Array(nb),
      A = new Float64Array(nb),
      B = new Float64Array(nb);
    for (let i = 0; i < s.n; i++) {
      const b = Math.min(nb - 1, Math.floor(s.x[i] / this.L0 / dx));
      N[b]++;
      U[b] += s.vx[i];
      A[b] += s.vx[i] ** 2;
      B[b] += s.vy[i] ** 2 + s.vz[i] ** 2;
    }
    const w = s.Fnum / (dx * this.L0 * s.Ly * s.Lz) / N0,
      c2 = this.cs ** 2;
    this.x = Array.from(N, (_, i) => (i + 0.5) * dx);
    this.n = Array.from(N, (v) => v * w);
    // each slice about its own mean velocity, then averaged with its neighbours
    const even = (f: (i: number) => number) =>
      this.x.map((_, i) => {
        let a = 0,
          b = 0;
        for (let k = Math.max(0, i - 2); k <= Math.min(nb - 1, i + 2); k++)
          if (N[k] > 8) {
            a += N[k] * f(k);
            b += N[k];
          }
        return N[i] > 25 ? a / b / c2 : NaN;
      });
    this.Ta = even((i) => (A[i] / N[i] - (U[i] / N[i]) ** 2) * (N[i] / (N[i] - 1)));
    this.Tc = even((i) => B[i] / N[i] / 2);
  }
  private free(X: ArrayLike<number>): number[] {
    const q = Math.SQRT2 * Math.max(this.t, 1e-6);
    return Array.from(X, (v) => 0.5 * (erf((1 - v) / q) + erf((1 + v) / q)));
  }
  private wave(X: ArrayLike<number>): number[] | null {
    const t = this.t;
    if (A0 * t >= 1 || t < 0.01) return null;
    return Array.from(X, (v) => {
      const z = (v - 1) / (A0 * t);
      return z < -1 ? 1 : z > 3 ? 0 : (0.75 - z / 4) ** 3;
    });
  }
  private draw(): void {
    const { pen, t } = this,
      nar = this.app.narrow,
      z = X / 2,
      y0 = BASE,
      y1 = BASE + X,
      D = this.view === 'n',
      K = new Chart(pen, [-2 * X, 2 * X, -4.55, -0.35, z], [0, 4, 0, D ? 1.08 : 1.15]);
    pen.lines.box(-2 * X, y0, -z, 2 * X, y1, z, LINE, 0.4, 1);
    const wall = t < 0.004;
    if (wall) pen.lines.box(-X - 0.03, y0, -z, -X + 0.03, y1, z, INK, 1, 2.4, true);
    pen.dash([-X, y0, z], [-X, y1, z], LINE, wall ? 0 : 0.7, 1.2);
    pen.text('gas', wall ? '<b>gas</b>' : 'the wall was here', [wall ? -1.5 * X : -X, y1, z], wall ? '' : 'dim', {
      dy: -14,
    });
    if (wall) pen.text('vac', 'empty space', [0.5 * X, y1, z], 'dim', { dy: -14 });
    K.axis(
      'e',
      [0, 1, 2, 3, 4].map((v) => [v, String(v)]),
      nar ? 'distance' : 'distance from the closed end, in widths of the gas at the start',
    );
    pen.line(K.p(0, 0), K.p(0, D ? 1.08 : 1.15), LINE, 0.75, 1.3);
    pen.dash(K.p(0, 1), K.p(4, 1), LINE, 0.4, 1);
    pen.text('one', '1', K.p(0, 1), 'ax', { align: 'r', dx: -7 });
    const G = Float64Array.from({ length: 121 }, (_, i) => i / 30);
    if (D) {
      if (this.lines.has('free')) {
        const F = this.free(G);
        K.curve(G, F, C.boltz, 3);
        const at = Math.min(3.2, 1 + 1.1 * t);
        pen.text('fr', ink(C.boltz, 'no collisions'), K.p(at, lerp(G, F, at)), '', { align: 'l', dx: 10, dy: -10 });
      }
      const W = this.lines.has('wave') ? this.wave(G) : null;
      if (W) {
        K.curve(G, W, C.ns, 3);
        const head = 1 - A0 * t;
        pen.text('wv', ink(C.ns, 'many collisions'), K.p(0.03, 1), '', { align: 'l', dy: -13 });
        pen.dash([K.X(head), K.Y(0), z], [K.X(head), y1, z], hex(C.ns), 0.95, 1.8);
        if (t > 0.04 && head > (nar ? 0.85 : 0.45))
          pen.text('hd', ink(C.ns, 'still at rest'), [K.X(head / 2), (y0 + y1) / 2, z], 'bk');
      }
      K.dots(this.x, this.n, INK, 5);
      pen.text('dn', '<b>density</b>', K.p(4, 1), '', { align: 'r', dy: -13 });
      return;
    }
    K.curve(this.x, this.Tc, C.cold, 3);
    K.curve(this.x, this.Ta, C.hot, 3);
    let last = this.x.length - 1;
    while (last > 0 && !Number.isFinite(this.Ta[last])) last--;
    const at = Math.max(4, last - 3);
    if (t > 0.15 && Number.isFinite(this.Ta[at])) {
      pen.text('Tc', ink(C.cold, 'across the box'), K.p(this.x[at], this.Tc[at]), '', { dy: -16 });
      pen.text('Ta', ink(C.hot, 'along the box'), K.p(this.x[at], this.Ta[at]), '', { dy: 17 });
    }
    pen.text('dn', '<b>temperature</b>', K.p(4, 1.1), '', { align: 'r' });
  }
  ui(): void {
    if (!this.s) return;
    const X = Float64Array.from({ length: 161 }, (_, i) => i / 40),
      S: Series[] = [];
    if (this.lines.has('free'))
      S.push({
        id: 'f',
        name: 'No collisions',
        mark: 'line',
        color: C.boltz,
        x: X,
        y: this.free(X),
        source: 'analytical',
      });
    const W = this.lines.has('wave') ? this.wave(X) : null;
    if (W)
      S.push({
        id: 'e',
        name: 'Very many collisions (Euler)',
        mark: 'line',
        color: C.ns,
        x: X,
        y: W,
        source: 'analytical',
      });
    S.push({
      id: 'd',
      name: METHOD.dsmc.name,
      mark: 'dots',
      size: 5,
      color: C.dsmc,
      x: this.x,
      y: this.n,
      source: 'live',
    });
    this.pn.set(S);
    this.pt.set([
      { id: 'x', name: 'along the box', mark: 'line', color: C.hot, x: this.x, y: this.Ta, source: 'live DSMC' },
      { id: 'n', name: 'across the box', mark: 'line', color: C.cold, x: this.x, y: this.Tc, source: 'live DSMC' },
    ]);
  }
  clock(): string {
    return `${this.t.toFixed(2)} L₀/c`;
  }
  parameters() {
    return { flow: 'expansion into vacuum', Kn_initial: this.Kn, time: this.t };
  }
}

/** Mean motion of the gas around the vane on n x n places, and the push along the height of the vane, from a long run. */
interface Flow {
  Kn: number;
  n: number;
  u: number[];
  v: number[];
  y: number[];
  push: number[];
}
interface Curves {
  flow?: Flow[];
  creep: { Kn: number[]; ratio: number[]; err: number[]; T1: number; T2: number; slit: number };
  vane: { Kn: number[]; force: number[]; err: number[]; Thot: number; Tcold: number; box: number };
}
const curves = () => json<Curves>('small-flows.json');

export interface CreepAsk {
  Kn: number;
  /** pressure of the cold side over that of the hot side at the start */
  from: number;
  /** begin again even if this gas is already running */
  fresh?: boolean;
}
/** Thermal transpiration through a slit between a cold and a hot chamber. */
export class CreepProblem extends Problem<CreepAsk> {
  readonly name = 'Thermal transpiration';
  private Kn = 10;
  private from = 1;
  private s: Dsmc | null = null;
  private cv: Curves | null = null;
  private pp!: Plot;
  private pc!: Plot;
  private hist: { t: number[]; r: number[] } = { t: [], r: [] };
  private R: Record<string, Readout> = {};
  /** sums of the squared velocities in the two chambers, smoothed */
  private p1 = 0;
  private p2 = 0;
  /** side of every simulator, and smoothed crossings per hundred steps in both directions */
  private side = new Uint8Array(0);
  private cross = [0, 0, 0];
  private T1 = 250;
  private T2 = 500;
  private cK?: { set: (v: string, s?: boolean) => void };
  ask(o: CreepAsk): void {
    const r = this.p2 ? this.p1 / this.p2 : 0,
      near = !o.fresh && this.s && this.Kn === o.Kn && Math.abs(r - o.from) < 0.05;
    this.from = o.from;
    this.Kn = o.Kn;
    if (!near) this.start();
    this.cK?.set(String(this.Kn), true);
    this.refresh();
  }
  start(): void {
    const s = (this.s = transpiration({
      Kn: this.Kn,
      T1: this.T1,
      T2: this.T2,
      N: Math.min(26000, Math.round(this.app.stage.quality.simulators * 0.5)),
      cells: 40,
      slit: 0.1,
      start: this.from,
      seed: 2 + Math.floor(Math.random() * 1e6),
    }).sim);
    this.p1 = this.p2 = 0;
    this.side = Uint8Array.from({ length: s.n }, (_, i) => (s.x[i] > s.Lx / 2 ? 1 : 0));
    this.cross = [0, 0, 0];
    this.hist = { t: [], r: [] };
    if (!this.cv)
      void curves()
        .then((c) => {
          this.cv = c;
        })
        .catch(() => undefined);
    this.app.world.depart(0.8);
  }
  stop(): void {
    this.s = null;
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator**, ${int(this.s?.n ?? 0)} in all. The free path is ${fmt(this.Kn, 2)} times the height of the slit.`,
    };
  }
  shot(nar: boolean): Shot {
    return { at: [0, -0.75, 0], yaw: 0, pitch: 0.05, w: nar ? 13.6 : 14.2, h: 9.4 };
  }
  panel(): HTMLElement[] {
    this.pp = new Plot({
      title: 'Pressure, cold side over hot side',
      x: { label: 'Time (thousand steps)', min: 0 },
      y: { label: 'p₁ / p₂', min: 0.6, max: 1.1 },
      height: 180,
    });
    this.pc = new Plot({
      title: 'Where it ends, for thick and thin gas',
      x: { label: 'Knudsen number of the slit', log: true, min: 0.08, max: 40 },
      y: { label: 'p₁ / p₂', min: 0.6, max: 1.05 },
      height: 180,
    });
    this.plots = [this.pp, this.pc];
    this.R = { a: readout('Pressure in the cold chamber'), b: readout('Pressure in the hot chamber') };
    const kn = choice({
      label: 'Knudsen number of the slit: free path over its height',
      wrap: true,
      options: ['0.3', '1', '3', '10'].map((k) => ({ id: k, label: k })),
      value: String(this.Kn),
      on: (v) => {
        this.Kn = +v;
        this.from = 1;
        this.start();
        this.refresh();
      },
    });
    this.cK = kn;
    return [
      group(null, this.pp.el, this.R.a.el, this.R.b.el),
      group(
        null,
        kn.el,
        buttons(
          button(
            'Start with equal pressures',
            () => {
              this.from = 1;
              this.start();
            },
            'main',
          ),
        ),
        this.pc.el,
      ),
      group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean' },
            { p: 1, t: '2.4 × mean' },
          ],
          'Speed of a particle',
        ),
      ),
    ];
  }
  region(): Region | null {
    return { min: [-6.2, -3.1, -0.8], max: [6.2, 3.1, 0.8] };
  }
  rows(): Row[] {
    return [
      {
        m: 'dsmc',
        how: 'live',
        note: `${this.s ? `${this.s.nx} × ${this.s.ny}` : ''} cells; curve against Kn precomputed with the same solver`,
      },
      { m: 'boltz', how: 'analytical', note: 'free-molecular limit' },
      { m: 'ns', how: 'analytical', note: 'equal pressures without slip and creep' },
      { m: 'md', how: '', note: 'not run' },
      { m: 'ai', how: '', note: 'no network for this flow' },
    ];
  }
  frame(dt: number, playing: boolean): void {
    const s = this.s;
    if (!s) return;
    const w = this.app.world,
      t0 = performance.now();
    if (playing) {
      let k = Math.max(1, Math.round(8 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 10) {
        s.step(false);
        this.watch(s);
      }
    }
    const n = Math.min(5200, s.n),
      st = s.n / n,
      W = 12.4,
      H = W / 2,
      cb = cMean(s.gas.m, 375);
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * W, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * 1.6, 0.04);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
      w.tc[4 * j + 3] = 0.5;
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    this.draw(W, H);
  }
  /** Count who passes the slit, and take the pressures now and then. */
  private watch(s: Dsmc): void {
    const m = s.Lx / 2,
      S = this.side;
    let a = 0,
      b = 0;
    for (let i = 0; i < s.n; i++) {
      const q = s.x[i] > m ? 1 : 0;
      if (q !== S[i]) {
        if (q) a++;
        else b++;
        S[i] = q;
      }
    }
    // a mean over about 250 steps; during the first steps over all of them
    const c = this.cross,
      f = Math.max(1 / 250, 1 / ++c[2]);
    c[0] += f * (100 * a - c[0]);
    c[1] += f * (100 * b - c[1]);
    if (s.steps % 8) return;
    let e1 = 0,
      e2 = 0;
    for (let i = 0; i < s.n; i++) {
      const X = s.x[i] / s.Lx;
      if (X < 0.35) e1 += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
      else if (X > 0.65) e2 += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
    }
    this.p1 = this.p1 ? this.p1 + 0.04 * (e1 - this.p1) : e1;
    this.p2 = this.p2 ? this.p2 + 0.04 * (e2 - this.p2) : e2;
  }
  /** Pressures in units of the pressure at which both sides are equal. */
  private get press(): [number, number] {
    const s = this.s!,
      even = (2 * this.T1 * this.T2) / (this.T1 + this.T2) / T0,
      f = (s.gas.m * s.Fnum) / 3 / (0.35 * s.Lx * s.Ly * s.Lz) / (N0 * KB * T0) / even;
    return [this.p1 * f, this.p2 * f];
  }
  private draw(W: number, H: number): void {
    const { pen } = this,
      nar = this.app.narrow,
      h = H / 2,
      X = W / 2,
      z = 0.8,
      g = 0.05 * H,
      cold = hex(C.cold),
      hot = hex(C.hot);
    pen.lines.box(-X, -h, -z, 0, h, z, cold, 0.7, 1.4);
    pen.lines.box(0, -h, -z, X, h, z, hot, 0.7, 1.4);
    for (const q of [1, -1]) for (const y of [-z, 0, z]) pen.line([0, q * h, y], [0, q * g, y], INK, 0.95, 3);
    pen.text('a', `<b>cold</b>, ${this.T1} K`, [-X / 2, h, z], 'cool', { dy: -14 });
    pen.text('b', `<b>hot</b>, ${this.T2} K`, [X / 2, h, z], 'warm', { dy: -14 });
    // the two streams through the slit
    const [a, b] = this.cross;
    if (this.cross[2] > 40) {
      const k = 2.6 / Math.max(60, a, b);
      pen.arrow([-0.35, g + 0.02, z], [-0.35 + k * a, g + 0.02, z], cold, 1, 4, 14);
      pen.arrow([0.35, -g - 0.02, z], [0.35 - k * b, -g - 0.02, z], hot, 1, 4, 14);
      pen.text(
        'ca',
        `<b>${Math.round(a)}</b>${nar ? '' : ' cross from the cold side'}`,
        [-0.35 + k * a, g + 0.02, z],
        'cool bk',
        {
          align: 'l',
          dx: 9,
        },
      );
      pen.text(
        'cb',
        `<b>${Math.round(b)}</b>${nar ? '' : ' cross from the hot side'}`,
        [0.35 - k * b, -g - 0.02, z],
        'warm bk',
        {
          align: 'r',
          dx: -9,
        },
      );
    }
    // the pressures as bars
    if (!this.p1) return;
    const [p, q] = this.press,
      x0 = -2.4,
      S = 4.4,
      y = -h - 0.75;
    for (const [v, i, c, t] of [
      [p, 0, cold, 'pressure, cold side'],
      [q, 1, hot, 'pressure, hot side'],
    ] as const) {
      const Y = y - 0.52 * i;
      pen.line([x0, Y, z], [x0 + S * v, Y, z], c, 1, 11);
      pen.text(`pn${i}`, nar ? t.replace('pressure, ', '') : t, [x0, Y, z], i ? 'warm' : 'cool', {
        align: 'r',
        dx: -10,
      });
      pen.text(`pv${i}`, v.toFixed(2), [x0 + S * Math.max(1, v), Y, z], 'num', { align: 'l', dx: 10 });
    }
    pen.dash([x0 + S, y + 0.3, z], [x0 + S, y - 0.82, z], INK, 0.9, 1.6);
    pen.text('eq', nar ? 'equal' : 'equal pressures', [x0 + S, y - 0.82, z], 'ax', { dy: 11 });
  }
  ui(): void {
    const s = this.s;
    if (!s || !this.p1) return;
    const r = this.p1 / this.p2,
      [p, q] = this.press;
    this.R.a.set(p.toFixed(3));
    this.R.b.set(q.toFixed(3));
    this.hist.t.push(s.steps / 1000);
    this.hist.r.push(r);
    if (this.hist.t.length > 800) {
      this.hist.t = this.hist.t.filter((_, i) => i % 2 === 0);
      this.hist.r = this.hist.r.filter((_, i) => i % 2 === 0);
    }
    const lim = Math.sqrt(this.T1 / this.T2);
    this.pp.set(
      [
        {
          id: 'r',
          name: METHOD.dsmc.name,
          mark: 'line',
          color: C.dsmc,
          x: this.hist.t,
          y: this.hist.r,
          source: 'live',
        },
      ],
      [
        { axis: 'y', at: lim, label: 'free flight, √(T₁/T₂)' },
        { axis: 'y', at: 1, label: 'equal pressures' },
      ],
    );
    const c = this.cv?.creep;
    this.pc.set(
      [
        ...(c
          ? [
              {
                id: 'c',
                name: 'Long runs of this solver',
                mark: 'dots' as const,
                size: 8,
                color: C.dsmc,
                x: c.Kn,
                y: c.ratio,
                source: 'precomputed DSMC',
              },
            ]
          : []),
        { id: 'n', name: 'This run', mark: 'dots', size: 9, color: C.md, x: [this.Kn], y: [r], source: 'live' },
      ],
      [{ axis: 'y', at: lim, label: 'free flight' }],
    );
  }
  clock(): string {
    return `${int(this.s?.steps ?? 0)} steps`;
  }
  parameters() {
    return {
      flow: 'thermal transpiration',
      Kn_slit: this.Kn,
      T1_K: this.T1,
      T2_K: this.T2,
      slit_over_height: 0.1,
      pressure_ratio_at_start: this.from,
    };
  }
}

export interface VaneAsk {
  Kn?: number;
  tries?: number[];
  /** push: the pressure on the two faces. flow: how the gas moves around the vane */
  view: 'push' | 'flow';
}
/** free path of air at room temperature times its pressure (Pa m), and the height of a vane (m) */
const PL = 6.8e-3,
  VANE = 0.015;
/** The vane of a Crookes radiometer: a thin plate with a hot and a cold face in a cold box. */
export class VaneProblem extends Problem<VaneAsk> {
  readonly name = 'Crookes radiometer';
  private Kn = 0;
  private view: 'push' | 'flow' = 'push';
  private tries: Tries<number> | null = null;
  private s: Dsmc | null = null;
  private h = 1;
  private L = 1;
  private p0 = 1;
  private cv: Curves | null = null;
  private pf!: Plot;
  private pa!: Plot;
  private R: Record<string, Readout> = {};
  private vane: THREE.Group | null = null;
  private warm = 0;

  private Th = 450;
  private Tc = 300;
  private got: Record<number, number> = {};
  private cK?: { set: (v: string, s?: boolean) => void };
  private cV?: { set: (v: 'push' | 'flow', s?: boolean) => void };
  ask(o: VaneAsk): void {
    const kn = o.tries?.[0] ?? o.Kn ?? 0.5;
    this.tries = o.tries ? { list: o.tries, every: 7, k: 0, t: 0 } : null;
    this.view = o.view;
    if (kn !== this.Kn || !this.s) {
      this.Kn = kn;
      this.start();
    }
    this.sync();
  }
  private sync(): void {
    this.cK?.set(String(this.Kn), true);
    this.cV?.set(this.view, true);
    this.refresh();
  }
  start(): void {
    const o = radiometer({
      Kn: this.Kn,
      Thot: this.Th,
      Tcold: this.Tc,
      N: Math.min(26000, Math.round(this.app.stage.quality.simulators * 0.5)),
      cells: 52,
      seed: 3 + Math.floor(Math.random() * 1e6),
    });
    this.s = o.sim;
    this.h = o.h;
    this.L = o.L;
    this.p0 = o.p0;
    this.warm = 500;

    if (!this.vane) {
      const a = solid(new THREE.BoxGeometry(0.1, 2.5, 2.5), '#c98a34'),
        b = solid(new THREE.BoxGeometry(0.1, 2.5, 2.5), '#2f7f9e');
      a.position.x = -0.05;
      b.position.x = 0.05;
      this.vane = new THREE.Group();
      this.vane.add(a, b);
      this.root.add(this.vane);
    }
    if (!this.cv)
      void curves()
        .then((c) => {
          this.cv = c;
        })
        .catch(() => undefined);
    this.app.world.depart(0.8);
  }
  stop(): void {
    this.vane?.removeFromParent();
    this.vane = null;
    this.s = null;
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator**, ${int(this.s?.n ?? 0)} in all. A two-dimensional cut: the vane is taken as endless in depth. Free path: ${fmt(this.Kn, 2)} vane heights.`,
    };
  }
  shot(nar: boolean): Shot {
    return { at: [0, 0, 0], yaw: 0.12, pitch: 0.08, w: nar ? 7.2 : 8.4, h: 7.6 };
  }
  panel(): HTMLElement[] {
    this.pa = new Plot({
      title: 'Push on a vane of 1.5 cm in air',
      x: { label: 'Pressure (Pa), thin gas on the left', log: true, min: 0.02, max: 40 },
      y: { label: 'Force (µN)', min: 0 },
      height: 190,
    });
    this.pf = new Plot({
      title: 'The same push, divided by the pressure',
      x: { label: 'Knudsen number: free path over vane height', log: true, min: 0.015, max: 20 },
      y: { label: 'F / p₀A', min: 0 },
      height: 180,
    });
    this.plots = [this.pa, this.pf];
    this.R = {
      f: readout('Net push', 'p₀A', { big: true }),
      h: readout('Pressure on the hot face', 'p₀'),
      c: readout('Pressure on the cold face', 'p₀'),
    };
    const kn = choice({
        label: 'Knudsen number: free path over vane height',
        wrap: true,
        options: ['0.05', '0.1', '0.2', '0.5', '1', '3', '10'].map((k) => ({ id: k, label: k })),
        value: String(this.Kn),
        on: (v) => {
          this.Kn = +v;
          this.tries = null;
          this.start();
          this.sync();
        },
      }),
      view = choice<'push' | 'flow'>({
        label: 'Arrows',
        options: [
          { id: 'push', label: 'Pressure on the faces' },
          { id: 'flow', label: 'Motion of the gas' },
        ],
        value: this.view,
        on: (v) => {
          this.view = v;
          this.tries = null;
          this.sync();
        },
      });
    this.cK = kn;
    this.cV = view;
    return [
      group(null, this.R.f.el, this.R.h.el, this.R.c.el),
      group(null, this.pa.el, kn.el, view.el),
      group(
        null,
        this.pf.el,
        para(
          'The warm face looks left. A positive force pushes the vane to the right, away from it. In the opening room the same mill turns on the table.',
          'hint',
        ),
      ),
      group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean' },
            { p: 1, t: '2.4 × mean' },
          ],
          'Speed of a particle',
        ),
      ),
    ];
  }
  region(): Region | null {
    const B = (this.L * 1.25) / this.h;
    return { min: [-B, -B, -1.25], max: [B, B, 1.25] };
  }
  rows(): Row[] {
    return [
      {
        m: 'dsmc',
        how: 'live',
        note: 'argon, two-dimensional; curve precomputed with the same solver in longer runs',
      },
      { m: 'boltz', how: 'analytical', note: 'free-molecular limit' },
      { m: 'ns', how: '', note: 'without slip and thermal creep it gives no force at all' },
      { m: 'md', how: '', note: 'not run' },
      {
        m: 'ai',
        how: '',
        note: 'Boltzmann-SI reports a network-based turning rotor; its data are not repeated here',
      },
    ];
  }
  frame(dt: number, playing: boolean): void {
    if (!this.s) return;
    if (this.tries && playing && this.warm <= 0 && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      this.Kn = q.list[q.k];
      this.start();
      this.sync();
    }
    const s = this.s,
      w = this.app.world,
      t0 = performance.now();
    if (playing) {
      let k = this.warm > 0 ? 20 : Math.max(1, Math.round(4 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 10) {
        s.step(false);
        if (this.warm > 0 && --this.warm === 0) s.resetSampling();
      }
    }
    const n = Math.min(4600, s.n),
      st = s.n / n,
      U = 2.5 / this.h,
      cb = cMean(s.gas.m, 330),
      Z = 2.5;
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] - s.Lx / 2) * U, (s.y[i] - s.Ly / 2) * U, (s.z[i] / s.Lz - 0.5) * Z, 0.036);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
      w.tc[4 * j + 3] = 0.5;
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    this.draw((this.L * U) / 2, Z / 2);
  }
  private draw(B: number, z: number): void {
    const { pen } = this,
      s = this.s!,
      nar = this.app.narrow,
      hot = hex(C.hot),
      cold = hex(C.cold);
    pen.lines.box(-B, -B, -z, B, B, z, LINE, 0.5, 1.1);
    const up = this.view === 'flow' ? 2.15 : 1.25;
    pen.text('th', `<b>${nar ? 'hot' : 'hot face'}</b>, ${this.Th} K`, [-0.1, up, z], 'warm bk', {
      align: 'r',
      dx: -4,
      dy: -14,
    });
    pen.text('tc', `<b>${nar ? 'cold' : 'cold face'}</b>, ${this.Tc} K`, [0.1, up, z], 'cool bk', {
      align: 'l',
      dx: 4,
      dy: -14,
    });
    pen.text('kn', `free path: <b>${fmt(this.Kn, 2)}</b> of the vane height`, [0, B, z], 'num', { dy: -15 });
    if (this.view === 'flow') {
      this.motion(B, z);
      return;
    }
    if (this.warm > 0 || s.surfTime / s.dt < 200) {
      pen.text('wait', 'averaging', [0, -B, z], nar ? 'dim bk' : 'dim', { dy: nar ? -16 : 15 });
      return;
    }
    // pressure on both faces, to one scale, and what is left over
    const F = this.force(),
      k = 1.55;
    for (let i = 0; i < 4; i++) {
      const y = [0.95, 0.42, -0.42, -0.95][i];
      pen.arrow([-0.12 - k * F.hot, y, z], [-0.12, y, z], hot, 1, 3, 12);
      pen.arrow([0.12 + k * F.cold, y, z], [0.12, y, z], cold, 1, 3, 12);
    }
    pen.text('ph', `<b>${F.hot.toFixed(2)}</b>`, [-0.12 - k * F.hot, 0, z], 'warm num bk', { align: 'l' });
    pen.text('pc', `<b>${F.cold.toFixed(2)}</b>`, [0.12 + k * F.cold, 0, z], 'cool num bk', { align: 'r' });
    const l = Math.min(3, Math.abs(F.net) * 20) * Math.sign(F.net);
    pen.arrow([0, -1.75, z], [l, -1.75, z], INK, 1, 5.5, 18);
    pen.text('net', nar ? 'net push, enlarged' : 'what is left over: the net push, enlarged', [0, -1.75, z], 'bk', {
      dy: 21,
    });
  }
  /** Mean motion of the gas and the push along the vane, from the long run whose Knudsen number is nearest. */
  private motion(B: number, z: number): void {
    const { pen } = this,
      nar = this.app.narrow,
      F = this.cv?.flow;
    if (!F?.length) return;
    const q = F.reduce((a, b) => (Math.abs(Math.log(b.Kn / this.Kn)) < Math.abs(Math.log(a.Kn / this.Kn)) ? b : a)),
      n = q.n,
      // one scale for all gases
      top = Math.max(...F.flatMap((k) => k.u.map((u, i) => Math.hypot(u, k.v[i])))),
      cell = (2 * B) / n;
    for (let b = 0; b < n; b++)
      for (let a = 0; a < n; a++) {
        const u = q.u[b * n + a],
          v = q.v[b * n + a],
          l = Math.hypot(u, v);
        // below this the long run cannot tell motion from noise
        if (l < 0.09 * top) continue;
        const k = (1.5 * cell * Math.pow(l / top, 0.7)) / l / 2,
          x = ((a + 0.5) / n - 0.5) * 2 * B,
          y = ((b + 0.5) / n - 0.5) * 2 * B;
        pen.arrow([x - u * k, y - v * k, z], [x + u * k, y + v * k, z], INK, 0.95, 2, 8);
      }
    // where along its height the vane is pushed
    // one scale for all gases
    const m = Math.max(...F.flatMap((k) => k.push)),
      hot = hex(C.hot);
    for (let i = 0; i < q.y.length; i += 2) {
      const l = (1.05 * (q.push[i] + (q.push[i + 1] ?? q.push[i]))) / 2 / m,
        y = 2.5 * ((q.y[i] + (q.y[i + 1] ?? q.y[i])) / 2);
      if (l > 0.03) pen.arrow([0.1, y, z], [0.1 + l, y, z], hot, 1, 2.6, 9);
    }
    // on phones the time bar lies right below the box
    if (nar) pen.text('fl', 'from a long run', [0, -B, z], 'dim bk', { dy: -16 });
    else pen.text('fl', 'arrows from a long run, computed beforehand', [0, -B, z], 'dim', { dy: 15 });
  }
  private force(): { net: number; hot: number; cold: number } {
    const s = this.s!,
      k = s.Fnum / Math.max(1e-30, s.surfTime) / (this.h * s.Lz) / this.p0;
    return { net: (s.plateSum[0] + s.plateSum[1]) * k, hot: s.plateSum[0] * k, cold: -s.plateSum[1] * k };
  }
  ui(): void {
    if (!this.s) return;
    const F = this.force(),
      c = this.cv?.vane,
      lim = 0.5 * (Math.sqrt(this.Th / this.Tc) - 1),
      // pressure for this Knudsen number, and the force in micronewtons
      P = (kn: number) => PL / VANE / kn,
      N = (kn: number, f: number) => f * P(kn) * VANE * VANE * 1e6;
    if (this.warm > 0) this.R.f.set('–', 'settling');
    else {
      this.R.f.set(F.net.toFixed(4).replace('-', '−'), `averaged over ${int(this.s.surfTime / this.s.dt)} steps`);
      this.R.h.set(F.hot.toFixed(3));
      this.R.c.set(F.cold.toFixed(3));
      // the push is small compared with the noise; a point appears when enough hits have been counted
      if ((this.s.surfTime / this.s.dt) * this.s.n > 1.8e7) this.got[this.Kn] = F.net;
    }
    const mine = Object.keys(this.got).map(Number);
    this.pa.set(
      [
        ...(c
          ? [
              {
                id: 'c',
                name: 'Long runs of this solver',
                mark: 'line' as const,
                color: C.dsmc,
                x: c.Kn.map(P).reverse(),
                y: c.Kn.map((kn, i) => N(kn, c.force[i])).reverse(),
                source: 'precomputed DSMC',
              },
            ]
          : []),
        {
          id: 'n',
          name: 'Live runs',
          mark: 'dots',
          size: 8,
          color: C.md,
          x: mine.map(P),
          y: mine.map((kn) => N(kn, this.got[kn])),
          source: 'live',
        },
      ],
      [{ axis: 'x', at: P(this.Kn), label: 'now' }],
    );
    this.pf.set(
      [
        ...(c
          ? [
              {
                id: 'c',
                name: 'Long runs of this solver',
                mark: 'line' as const,
                color: C.dsmc,
                x: c.Kn,
                y: c.force,
                source: 'precomputed DSMC',
              },
            ]
          : []),
        {
          id: 'n',
          name: 'Live runs',
          mark: 'dots',
          size: 8,
          color: C.md,
          x: mine,
          y: mine.map((kn) => this.got[kn]),
          source: 'live',
        },
      ],
      [{ axis: 'y', at: lim, label: 'free flight' }],
    );
  }
  clock(): string {
    return this.warm > 0 ? 'settling' : `${int((this.s?.surfTime ?? 0) / (this.s?.dt ?? 1))} steps`;
  }
  parameters() {
    return {
      flow: 'radiometer vane',
      Kn: this.Kn,
      T_hot_K: this.Th,
      T_cold_K: this.Tc,
      box_over_vane: 2.6,
      net_force: this.s ? this.force().net : 0,
    };
  }
}

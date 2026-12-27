import * as THREE from 'three';
import { Problem, METHOD, INK, LINE, json, type Row } from './problem';
import type { Badge, Level, Region } from '../../app/chapter';
import { button, buttons, choice, colorbar, group, para, readout, type Readout } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { tex } from '../../ui/tex';
import { C, SPEED, THERMAL, hex } from '../../engine/colors';
import { solid } from '../../engine/surface';
import { NM, type Dsmc } from '../../physics/dsmc';
import { cMean } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { erf } from '../../physics/special';
import { expansion, radiometer, transpiration, N0, T0 } from '../../solvers/cases';

/** Gas released into empty space: live DSMC between two exact limits. */
export class ExpansionProblem extends Problem {
  readonly name = 'Into the vacuum';
  readonly text: Record<Level, string> = {
    1: 'A wall disappears and the gas rushes into empty space. If the molecules never met, each would simply fly on. If they collide all the time, the gas flows out as a wave. Reality lies between the two.',
    2: 'Two exact solutions frame the simulation: free flight, and the rarefaction wave of the Euler equations. Near the front the gas is always so thin that it ends in free flight.',
    3: 'In the front the gas freezes: collisions become too rare to share energy among directions. The temperature along the flow then keeps falling while the transverse one stops. A single temperature no longer describes the gas.',
  };
  private Kn = 0.05;
  private s!: Dsmc;
  private L0 = 1;
  private cs = 1;
  private end = 1.6;
  private hold = 0;
  private pn!: Plot;
  private pt!: Plot;
  start(): void {
    const e = expansion({
      Kn: this.Kn,
      N: Math.min(26000, Math.round(this.app.stage.quality.simulators * 0.5)),
      seed: 1 + Math.floor(Math.random() * 1e6),
    });
    this.s = e.sim;
    this.L0 = e.L0;
    this.cs = e.s;
    this.hold = 0.5;
    this.app.world.depart(0.6);
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator.** ${int(this.s.n)} are left in the box. Before the release the mean free path was ${this.Kn >= 100 ? 'far longer than the gas is wide' : `${fmt(this.Kn, 2)} of the width of the gas`}.`,
    };
  }
  pose(nar: boolean) {
    return { target: [0, 0.2, 0] as [number, number, number], yaw: 0.1, pitch: 0.14, dist: nar ? 34 : 18 };
  }
  panel(): HTMLElement[] {
    this.pn = new Plot({
      title: 'Density',
      x: { label: 'Distance x/L₀', min: 0, max: 4 },
      y: { label: 'n / n₀', min: 0, max: 1.05 },
      height: 200,
    });
    this.pt = new Plot({
      title: 'Temperature',
      x: { label: 'Distance x/L₀', min: 0, max: 4 },
      y: { label: 'T / T₀', min: 0, max: 1.15 },
      height: 170,
    });
    this.pt.el.dataset.min = '2';
    this.plots = [this.pn, this.pt];
    return [
      group(
        null,
        choice({
          label: 'Knudsen number before the release',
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
            this.start();
            this.refresh();
          },
        }).el,
        buttons(button('Release again', () => this.start(), 'main')),
      ),
      group(null, this.pn.el, this.pt.el),
      group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'moving left' },
            { p: 1, t: 'moving right' },
          ],
          'Velocity along the axis',
        ),
      ),
    ];
  }
  region(): Region | null {
    const X = 3.7;
    return { min: [-2 * X, -X / 2, -X / 2], max: [2 * X, X / 2, X / 2], n: [8, 1, 1], pull: 'Pull the slabs apart' };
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
  frame(dt: number, playing: boolean): void {
    const s = this.s,
      w = this.app.world,
      T = (s.time * this.cs) / this.L0,
      t0 = performance.now();
    if (playing && !w.travelling) {
      if (this.hold > 0) this.hold -= dt;
      else if (T < this.end) {
        let k = Math.max(1, Math.round((dt * 0.16 * this.rate * this.L0) / this.cs / s.dt));
        while (k-- > 0 && performance.now() - t0 < 10) s.step(false);
      } else {
        this.hold2 += dt;
        if (this.hold2 > 2.5) {
          this.hold2 = 0;
          this.start();
        }
      }
    }
    const n = Math.min(5200, s.n),
      st = s.n / Math.max(1, n),
      X = 3.7;
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / this.L0 - 2) * X, (s.y[i] / s.Ly - 0.5) * X, (s.z[i] / s.Lz - 0.5) * X, 0.036);
      THERMAL.put(0.5 + 0.2 * (s.vx[i] / this.cs), w.tc, 4 * j);
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, n);
    w.lines.clear();
    w.over.clear();
    const h = X / 2;
    w.lines.box(-2 * X, -h, -h, 2 * X, h, h, LINE, 0.4, 1);
    w.lines.box(-2 * X, -h, -h, -X, h, h, INK, T < 0.02 ? 0.9 : 0.35, 1.4);
    this.tag('v', 'vacuum', X, h + 0.35, 0, 'dim');
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private hold2 = 0;
  ui(): void {
    const s = this.s,
      L0 = this.L0,
      t = (s.time * this.cs) / L0,
      nb = 64,
      N = new Float64Array(nb),
      U = new Float64Array(nb),
      A = new Float64Array(nb),
      B = new Float64Array(nb),
      dx = 4 / nb;
    for (let i = 0; i < s.n; i++) {
      const b = Math.min(nb - 1, Math.floor(s.x[i] / L0 / dx));
      N[b]++;
      U[b] += s.vx[i];
      A[b] += s.vx[i] ** 2;
      B[b] += s.vy[i] ** 2 + s.vz[i] ** 2;
    }
    const w = s.Fnum / (dx * L0 * s.Ly * s.Lz) / N0,
      x = Array.from(N, (_, i) => (i + 0.5) * dx),
      X = Float64Array.from({ length: 161 }, (_, i) => i / 40),
      S: Series[] = [],
      q = Math.SQRT2 * Math.max(t, 1e-6),
      a0 = Math.sqrt(5 / 3);
    S.push({
      id: 'f',
      name: 'Free flight',
      mark: 'line',
      color: C.boltz,
      x: X,
      y: X.map((v) => 0.5 * (erf((1 - v) / q) + erf((1 + v) / q))),
      source: 'analytical',
    });
    if (a0 * t < 1 && t > 0.01)
      S.push({
        id: 'e',
        name: 'Euler equations',
        mark: 'line',
        color: C.ns,
        x: X,
        y: X.map((v) => {
          const z = (v - 1) / (a0 * t);
          return z < -1 ? 1 : z > 3 ? 0 : (0.75 - z / 4) ** 3;
        }),
        source: 'analytical',
      });
    S.push({
      id: 'd',
      name: METHOD.dsmc.name,
      mark: 'dots',
      size: 5,
      color: C.dsmc,
      x,
      y: N.map((v) => v * w),
      source: 'live',
    });
    this.pn.set(S);
    const ok = (f: (i: number) => number) => x.map((_, i) => (N[i] > 24 ? f(i) : NaN)),
      c2 = this.cs ** 2;
    this.pt.set([
      {
        id: 'x',
        name: 'along the flow',
        mark: 'line',
        color: C.dsmc,
        x,
        y: ok((i) => (A[i] / N[i] - (U[i] / N[i]) ** 2) / c2),
        source: 'live DSMC',
      },
      {
        id: 'n',
        name: 'across the flow',
        mark: 'line',
        color: C.md,
        x,
        y: ok((i) => B[i] / N[i] / 2 / c2),
        source: 'live DSMC',
      },
    ]);
  }
  clock(): string {
    return `${((this.s.time * this.cs) / this.L0).toFixed(2)} L₀/c`;
  }
  parameters() {
    return { flow: 'expansion into vacuum', Kn_initial: this.Kn, time: (this.s.time * this.cs) / this.L0 };
  }
}

interface Curves {
  creep: { Kn: number[]; ratio: number[]; err: number[]; T1: number; T2: number; slit: number };
  vane: { Kn: number[]; force: number[]; err: number[]; Thot: number; Tcold: number; box: number };
}
const curves = () => json<Curves>('small-flows.json');

/** Thermal transpiration through a slit between a cold and a hot chamber. */
export class CreepProblem extends Problem {
  readonly name = 'Thermal transpiration';
  readonly text: Record<Level, string> = {
    1: 'Two chambers, one cold and one hot, joined by a narrow slit. In ordinary air the pressures would be equal. In a thin gas the hot side ends up at a higher pressure, with nothing moving and no pump at work.',
    2: 'In free flight no net flux through the slit requires $n_1\\sqrt{T_1}=n_2\\sqrt{T_2}$, and so $p_1/p_2=\\sqrt{T_1/T_2}$. With many collisions the pressures become equal instead.',
    3: 'Osborne Reynolds measured the effect in 1879 with porous plugs, and named it thermal transpiration. The Knudsen compressor is a pump built on it, without moving parts. Here the slit is one tenth of the wall, and molecules that have just come through it raise the ratio in free flight from 0.707 to about 0.73.',
  };
  private Kn = 10;
  private s!: Dsmc;
  private a = 1;
  private L = 1;
  private cv: Curves | null = null;
  private pp!: Plot;
  private pc!: Plot;
  private hist: { t: number[]; r: number[] } = { t: [], r: [] };
  private R: Record<string, Readout> = {};
  private p1 = 0;
  private p2 = 0;
  private T1 = 250;
  private T2 = 500;
  private avg: number[] = [];
  start(): void {
    const o = transpiration({
      Kn: this.Kn,
      T1: this.T1,
      T2: this.T2,
      N: Math.min(26000, Math.round(this.app.stage.quality.simulators * 0.5)),
      cells: 40,
      slit: 0.1,
      seed: 2 + Math.floor(Math.random() * 1e6),
    });
    this.s = o.sim;
    this.L = o.L;
    this.a = o.a;
    this.hist = { t: [], r: [] };
    this.avg = [];
    if (!this.cv)
      void curves()
        .then((c) => {
          this.cv = c;
        })
        .catch(() => undefined);
    this.app.world.depart(0.8);
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator**, ${int(this.s.n)} in all. The mean free path is ${fmt(this.Kn, 2)} times the height of the slit.`,
    };
  }
  pose(nar: boolean) {
    return { target: [0, 0.15, 0] as [number, number, number], yaw: 0.08, pitch: 0.08, dist: nar ? 32 : 17 };
  }
  panel(): HTMLElement[] {
    this.pp = new Plot({
      title: 'Pressure, cold side over hot side',
      x: { label: 'Time (thousand steps)', min: 0 },
      y: { label: 'p₁ / p₂', min: 0.45, max: 1.1 },
      height: 175,
    });
    this.pc = new Plot({
      title: 'Final pressure ratio',
      x: { label: 'Knudsen number of the slit', log: true, min: 0.08, max: 40 },
      y: { label: 'p₁ / p₂', min: 0.6, max: 1.05 },
      height: 170,
    });
    this.plots = [this.pp, this.pc];
    this.R = { a: readout('Pressure in the cold chamber', 'p₀'), b: readout('Pressure in the hot chamber', 'p₀') };
    return [
      group(
        null,
        choice({
          label: 'Knudsen number of the slit',
          wrap: true,
          options: ['0.3', '1', '3', '10'].map((k) => ({ id: k, label: k })),
          value: String(this.Kn),
          on: (v) => {
            this.Kn = +v;
            this.start();
            this.refresh();
          },
        }).el,
        this.R.a.el,
        this.R.b.el,
      ),
      group(null, this.pp.el, this.pc.el),
    ];
  }
  region(): Region | null {
    return { min: [-6.6, -3.3, -0.8], max: [6.6, 3.3, 0.8] };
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
    const s = this.s,
      w = this.app.world,
      t0 = performance.now();
    if (playing) {
      let k = Math.max(1, Math.round(5 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 10) {
        s.step(false);
        if (s.steps % 8 === 0) {
          let a = 0,
            b = 0,
            na = 0,
            nb = 0;
          for (let i = 0; i < s.n; i++) {
            const X = s.x[i] / s.Lx;
            if (X < 0.35) {
              na++;
              a += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
            } else if (X > 0.65) {
              nb++;
              b += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2;
            }
          }
          const f = 0.02;
          void na;
          void nb;
          this.p1 = this.p1 ? this.p1 + f * (a - this.p1) : a;
          this.p2 = this.p2 ? this.p2 + f * (b - this.p2) : b;
        }
      }
    }
    const n = Math.min(5200, s.n),
      st = s.n / n,
      W = 13.2,
      H = W / 2,
      cb = cMean(s.gas.m, 375);
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * W, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * 1.6, 0.04);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, n);
    w.lines.clear();
    w.over.clear();
    const h = H / 2,
      X = W / 2,
      z = 0.8,
      g = 0.05 * H;
    w.lines.box(-X, -h, -z, 0, h, z, hex(C.cold), 0.7, 1.4);
    w.lines.box(0, -h, -z, X, h, z, hex(C.hot), 0.7, 1.4);
    for (const q of [1, -1]) for (const y of [-z, 0, z]) w.lines.add(0, q * h, y, 0, q * g, y, INK, 0.95, 0.95, 2.4);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tag('a', `Cold chamber, ${this.T1} K`, -X / 2, h + 0.4, 0);
    this.tag('b', `Hot chamber, ${this.T2} K`, X / 2, h + 0.4, 0);
  }
  ui(): void {
    const s = this.s,
      f = (s.gas.m * s.Fnum) / 3 / (0.35 * s.Lx * s.Ly * s.Lz) / (N0 * KB * T0);
    if (!this.p1) return;
    const r = this.p1 / this.p2;
    this.R.a.set((this.p1 * f).toFixed(3));
    this.R.b.set((this.p2 * f).toFixed(3));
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
        { axis: 'y', at: 1, label: 'many collisions' },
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
    return `${int(this.s.steps)} steps`;
  }
  parameters() {
    return { flow: 'thermal transpiration', Kn_slit: this.Kn, T1_K: this.T1, T2_K: this.T2, slit_over_height: 0.1 };
  }
}

/** The vane of a Crookes radiometer: a thin plate with a hot and a cold face in a cold box. */
export class VaneProblem extends Problem {
  readonly name = 'Crookes radiometer';
  readonly text: Record<Level, string> = {
    1: 'The little mill in a glass bulb turns when light falls on it. Light does not push it. The black faces are warmer, and molecules leave them faster. That kicks the vane away from its warm side.',
    2: 'Divided by the pressure, the force grows with the Knudsen number until free flight sets its limit. In a dense gas it dies out, because then only a narrow zone at the edges feels the difference. For a given vane a lower pressure means a larger Kn but also fewer molecules. In these runs the pull itself is strongest near Kn = 0.05, about 9 Pa for a vane of 1.5 cm in air.',
    3: 'The force has a part from the whole area, as Reynolds and Maxwell discussed in 1879, and one from a zone about a mean free path wide at the edges, which Einstein estimated in 1924. In free flight $F/p_0A=\\tfrac12(\\sqrt{T_h/T_c}-1)$. Between the limits the flow creeps around the edges toward the hot side.',
  };
  private Kn = 0.5;
  private s!: Dsmc;
  private h = 1;
  private L = 1;
  private p0 = 1;
  private cv: Curves | null = null;
  private pf!: Plot;
  private R: Record<string, Readout> = {};
  private vane: THREE.Mesh | null = null;
  private warm = 0;
  private V = new Float64Array(0);
  private vs = 0;
  private Th = 450;
  private Tc = 300;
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
    this.V = new Float64Array(13 * 13 * 3);
    this.vs = 0;
    if (!this.vane || !this.vane.parent) {
      this.vane = solid(new THREE.BoxGeometry(0.07, 2.5, 2.5), '#6d87a5');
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
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator**, ${int(this.s.n)} in all. A two-dimensional cut: the vane is taken as endless in depth. Mean free path: ${fmt(this.Kn, 2)} vane heights.`,
    };
  }
  pose(nar: boolean) {
    return { target: [0, 0.1, 0] as [number, number, number], yaw: 0.3, pitch: 0.12, dist: nar ? 25 : 14.5 };
  }
  panel(): HTMLElement[] {
    this.pf = new Plot({
      title: 'Net force on the vane',
      x: { label: 'Knudsen number, λ / vane height', log: true, min: 0.03, max: 20 },
      y: { label: 'F / p₀A', min: 0 },
      height: 190,
    });
    this.plots = [this.pf];
    this.R = {
      f: readout('Force now', 'p₀A', { big: true }),
      h: readout('Pressure on the hot face', 'p₀'),
      c: readout('Pressure on the cold face', 'p₀'),
    };
    return [
      group(
        null,
        choice({
          label: 'Knudsen number',
          wrap: true,
          options: ['0.05', '0.1', '0.2', '0.5', '1', '3', '10'].map((k) => ({ id: k, label: k })),
          value: String(this.Kn),
          on: (v) => {
            this.Kn = +v;
            this.start();
            this.refresh();
          },
        }).el,
        this.R.f.el,
        this.R.h.el,
        this.R.c.el,
      ),
      group(
        null,
        this.pf.el,
        para(
          'The warm face looks left. A positive force pushes the vane to the right, away from it. In the opening room the same mill turns on the table.',
          'hint',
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
    const s = this.s,
      w = this.app.world,
      t0 = performance.now();
    if (playing) {
      let k = this.warm > 0 ? 20 : Math.max(1, Math.round(4 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 10) {
        s.step(false);
        if (this.warm > 0 && --this.warm === 0) s.resetSampling();
        else if (this.warm <= 0 && s.steps % 3 === 0) {
          const V = this.V;
          for (let i = 0; i < s.n; i++) {
            const c =
              3 *
              (Math.min(12, Math.floor((s.y[i] / s.Ly) * 13)) * 13 + Math.min(12, Math.floor((s.x[i] / s.Lx) * 13)));
            V[c]++;
            V[c + 1] += s.vx[i];
            V[c + 2] += s.vy[i];
          }
          this.vs++;
        }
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
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, n);
    w.lines.clear();
    w.over.clear();
    const B = (this.L * U) / 2;
    w.lines.box(-B, -B, -Z / 2, B, B, Z / 2, LINE, 0.5, 1.1);
    for (const [x, c] of [
      [-0.045, C.hot],
      [0.045, C.cold],
    ] as const) {
      const q = hex(c);
      w.lines.add(x, -1.25, -1.25, x, 1.25, -1.25, q, 1, 1, 3);
      w.lines.add(x, -1.25, 1.25, x, 1.25, 1.25, q, 1, 1, 3);
      w.lines.add(x, 1.25, -1.25, x, 1.25, 1.25, q, 1, 1, 3);
      w.lines.add(x, -1.25, -1.25, x, -1.25, 1.25, q, 1, 1, 3);
    }
    if (this.vs > 250) {
      const V = this.V,
        v0 = Math.sqrt((2 * KB * this.Tc) / s.gas.m);
      for (let b = 0; b < 13; b++)
        for (let a = 0; a < 13; a++) {
          const c = 3 * (b * 13 + a),
            m = V[c];
          if (m < 100) continue;
          const k = 26 / v0,
            u = (V[c + 1] / m) * k,
            v = (V[c + 2] / m) * k,
            l = Math.hypot(u, v);
          if (l < 0.05) continue;
          const f = Math.min(1, 0.8 / l),
            x = ((a + 0.5) / 13 - 0.5) * 2 * B,
            y = ((b + 0.5) / 13 - 0.5) * 2 * B;
          w.over.add(x, y, Z / 2, x + u * f, y + v * f, Z / 2, INK, 0.25, 0.95, 1, 2.4);
        }
    }
    const F = this.force();
    if (this.warm <= 0 && s.surfTime > 0) {
      const l = Math.min(3, Math.abs(F.net) * 24) * Math.sign(F.net);
      w.over.add(0.1, 0, 1.3, 0.1 + l, 0, 1.3, INK, 1, 1, 4);
      w.over.add(0.1 + l, 0, 1.3, 0.1 + l - 0.22 * Math.sign(l), 0.16, 1.3, INK, 1, 1, 4);
      w.over.add(0.1 + l, 0, 1.3, 0.1 + l - 0.22 * Math.sign(l), -0.16, 1.3, INK, 1, 1, 4);
      this.tag('F', 'net force', 0.4 + l, 0.36, 1.3);
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tag('h', `${this.Th} K`, -0.75, 1.6, 0);
    this.tag('c', `${this.Tc} K`, 0.75, 1.6, 0);
  }
  private force(): { net: number; hot: number; cold: number } {
    const s = this.s,
      k = s.Fnum / Math.max(1e-30, s.surfTime) / (this.h * s.Lz) / this.p0;
    return { net: (s.plateSum[0] + s.plateSum[1]) * k, hot: s.plateSum[0] * k, cold: -s.plateSum[1] * k };
  }
  ui(): void {
    const F = this.force(),
      c = this.cv?.vane,
      lim = 0.5 * (Math.sqrt(this.Th / this.Tc) - 1);
    if (this.warm > 0) this.R.f.set('–', 'settling');
    else {
      this.R.f.set(F.net.toFixed(4).replace('-', '−'), `averaged over ${int(this.s.surfTime / this.s.dt)} steps`);
      this.R.h.set(F.hot.toFixed(3));
      this.R.c.set(F.cold.toFixed(3));
    }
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
        ...(this.warm <= 0
          ? [
              {
                id: 'n',
                name: 'This run',
                mark: 'dots' as const,
                size: 9,
                color: C.md,
                x: [this.Kn],
                y: [F.net],
                source: 'live',
              },
            ]
          : []),
      ],
      [{ axis: 'y', at: lim, label: 'free flight' }],
    );
    void NM;
    void tex;
  }
  clock(): string {
    return this.warm > 0 ? 'settling' : `${int(this.s.surfTime / this.s.dt)} steps`;
  }
  parameters() {
    return {
      flow: 'radiometer vane',
      Kn: this.Kn,
      T_hot_K: this.Th,
      T_cold_K: this.Tc,
      box_over_vane: 2.6,
      net_force: this.force().net,
    };
  }
}

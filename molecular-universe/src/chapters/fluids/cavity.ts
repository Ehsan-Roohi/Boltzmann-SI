/** Lid-driven cavity: live DSMC in a worker next to published solutions of the Boltzmann equation. */
import * as THREE from 'three';
import { Problem, METHOD, INK, LINE, bin, json, type Row, type Shot, type Tries } from './problem';
import type { Badge, Region } from '../../app/chapter';
import type { P3 } from '../../app/pen';
import { choice, colorbar, group, para, readout, type Readout } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, h, int } from '../../ui/dom';
import { C, SPEED, THERMAL, hex } from '../../engine/colors';
import { run, type Job } from '../../solvers/run';

interface CavMeta {
  source: string;
  fields: string[];
  cases: {
    id: string;
    delta: number;
    lid_mach: number;
    n: number;
    x: number[];
    series: Record<string, string>;
    scale: Record<string, number>;
    offset: Record<string, number>;
  }[];
}
interface Live {
  steps: number;
  samples: number;
  settled: boolean;
  F: Float32Array;
  P: Float32Array;
  cells: number;
}
type Src = 'dsmc' | 'ref' | 'pinn';
type Field = Record<string, Float32Array>;
/** gas: particles with the way of the gas. temp: map of the temperature. heat: the same map with arrows of the heat flux. */
type View = 'gas' | 'temp' | 'heat';
export interface CavityAsk {
  id: string;
  view: View;
  src?: Src;
  /** maps of different origin one after the other */
  tries?: Src[];
}
const H = 5.6,
  /** half depth of the box with particles */
  Z0 = 1.7,
  /** speed of sound in argon at 300 K, m/s */
  SOUND = 322.6,
  CASES = [
    { id: 'cav_f1_hs', label: 'Kn 0.89, lid at Mach 0.55' },
    { id: 'cav_f2_hs', label: 'Kn 0.89, lid at Mach 1.1' },
    { id: 'cav_d10_hs', label: 'Kn 0.089, slow lid' },
    { id: 'cav_d1_hs', label: 'Kn 0.89, slow lid' },
    { id: 'cav_d01_hs', label: 'Kn 8.9, slow lid' },
  ],
  FROM: Record<Src, string> = {
    ref: 'Boltzmann equation, solved directly',
    pinn: 'Neural network',
    dsmc: 'DSMC, live on your device',
  };

/** Lid-driven cavity: live DSMC in a worker against the published deterministic and learned solutions of the Boltzmann equation. */
export class CavityProblem extends Problem<CavityAsk> {
  readonly name = 'Driven cavity';
  private id = '';
  private view: View = 'gas';
  private src: Src = 'ref';
  private tries: Tries<Src> | null = null;
  private meta: CavMeta | null = null;
  private raw: ArrayBuffer | null = null;
  private job: Job | null = null;
  private live: Live | null = null;
  private map: THREE.Mesh | null = null;
  private tex: THREE.DataTexture | null = null;
  private ways: number[][][] = [];
  private q: { n: number; f: Field } | null = null;
  /** warmest and coldest place of the map: x, y, difference from the walls in kelvin */
  private ends: { hot: [number, number, number]; cold: [number, number, number] } | null = null;
  /** the marked point */
  private at: [number, number] = [0.5, 0.78];
  private pu!: Plot;
  private pt!: Plot;
  private R: Record<string, Readout> = {};
  private dirty = true;
  /** largest difference of the temperature in the published map; all maps of a case share its colours */
  private scale = 0;
  private U = 1;
  private tick = 0;
  private blocks: { heat?: HTMLElement; lines?: HTMLElement } = {};
  private cC?: { set: (v: string, s?: boolean) => void };
  private cV?: { set: (v: View, s?: boolean) => void };
  private cS?: { set: (v: Src, s?: boolean) => void };
  private get c() {
    return this.meta?.cases.find((q) => q.id === this.id) ?? null;
  }
  ask(o: CavityAsk): void {
    const again = o.id !== this.id || !this.map;
    this.tries = o.tries ? { list: o.tries, every: 6, k: 0, t: 0 } : null;
    if (!again && o.view !== this.view) this.app.world.depart(0.9);
    this.view = o.view;
    this.src = o.tries?.[0] ?? o.src ?? 'ref';
    this.at = [0.5, 0.78];
    this.id = o.id;
    if (again) this.start();
    this.change();
  }
  /** Something other than the case has changed. */
  private change(): void {
    this.dirty = true;
    this.cC?.set(this.id, true);
    this.cV?.set(this.view, true);
    this.cS?.set(this.src, true);
    if (this.blocks.heat) this.blocks.heat.hidden = this.view !== 'heat';
    this.simulate();
    this.refresh();
  }
  /** The simulation runs only while it is on show. */
  private simulate(): void {
    const c = this.c,
      want = this.view === 'gas' || this.src === 'dsmc' || !!this.tries?.list.includes('dsmc');
    if (!c || !want) {
      this.job?.stop();
      this.job = null;
      return;
    }
    if (this.job) return;
    this.live = null;
    this.U = Math.max(0.55, c.lid_mach) * Math.sqrt(5 / 3);
    const N = Math.round(Math.min(60000, this.app.stage.quality.simulators * 0.9)),
      cells = c.delta > 5 ? 48 : 32;
    this.job = run<Live>(
      'cavity',
      { delta: c.delta, U: this.U, N, cells, seed: 5, settle: c.delta > 5 ? 2500 : 700, show: 3400 },
      (d) => {
        this.live = d;
      },
    );
  }
  start(): void {
    this.job?.stop();
    this.job = null;
    this.live = null;
    this.q = null;
    this.ends = null;
    this.scale = 0;
    this.ways = [];
    if (!this.map) {
      this.tex = new THREE.DataTexture(new Uint8Array(80 * 80 * 4).fill(30), 80, 80);
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.minFilter = THREE.LinearFilter;
      this.map = new THREE.Mesh(new THREE.PlaneGeometry(H, H), new THREE.MeshBasicMaterial({ map: this.tex }));
      this.root.add(this.map);
    }
    if (this.meta && this.raw) this.change();
    else
      void Promise.all([json<CavMeta>('bsi-cavity.json'), bin('bsi-cavity.bin')])
        .then(([m, b]) => {
          this.meta = m;
          this.raw = b;
          if (this.map) this.change();
        })
        .catch(() => undefined);
    this.app.world.depart(1);
  }
  stop(): void {
    this.job?.stop();
    this.job = null;
    if (this.map) {
      this.map.removeFromParent();
      this.map = null;
    }
  }
  badge(): Badge {
    return this.view === 'gas'
      ? {
          kind: 'simulator',
          text: `**Each sphere is a simulator**, live${this.slow ? '. The live lid is ten times faster than in the published case, so that the motion rises above the noise' : ''}. The white lines are the mean way of the gas.`,
        }
      : {
          kind: 'illustration',
          text: '**A map, not particles.** It shows the mean temperature of the gas at each place.',
        };
  }
  private get slow(): boolean {
    return !!this.c && this.c.lid_mach < 0.5;
  }
  shot(nar: boolean): Shot {
    const g = this.view === 'gas';
    return { at: [0, 0.12, 0], yaw: g ? 0.22 : 0, pitch: g ? 0.1 : 0, w: nar ? 7 : 8, h: 7.3 };
  }
  panel(): HTMLElement[] {
    const hand = () => {
      this.tries = null;
      this.change();
    };
    this.pu = new Plot({
      title: 'Velocity from the floor to the lid',
      x: { label: 'Height y/L, in the middle of the box', min: 0, max: 1 },
      y: { label: 'Velocity / lid velocity' },
      height: 170,
    });
    this.pt = new Plot({
      title: 'Temperature from the left wall to the right one',
      x: { label: 'Position x/L, at half height', min: 0, max: 1 },
      y: { label: '(T − T₀) / T₀U' },
      height: 170,
    });
    this.plots = [this.pu, this.pt];
    this.R = {
      up: readout('Part of the box in which heat runs from cold to warm', '', { big: true }),
      ang: readout('Angle between the heat and the way from warm to cold, at the marked point'),
    };
    const view = choice<View>({
        label: 'Show',
        wrap: true,
        options: [
          { id: 'gas', label: 'Gas' },
          { id: 'temp', label: 'Temperature' },
          { id: 'heat', label: 'Heat flux' },
        ],
        value: this.view,
        on: (v) => {
          this.view = v;
          this.app.world.depart(0.9);
          hand();
          this.aim();
        },
      }),
      cs = choice({
        label: 'Case',
        wrap: true,
        options: CASES,
        value: this.id || CASES[0].id,
        on: (v) => {
          this.id = v;
          this.tries = null;
          this.start();
        },
      }),
      src = choice<Src>({
        label: 'Computed by',
        wrap: true,
        options: [
          { id: 'ref', label: 'Boltzmann equation' },
          { id: 'pinn', label: 'Neural network' },
          { id: 'dsmc', label: 'Live DSMC' },
        ],
        value: this.src,
        on: (v) => {
          this.src = v;
          hand();
        },
      });
    this.cV = view;
    this.cC = cs;
    this.cS = src;
    this.blocks = {
      heat: group(null, this.R.up.el, this.R.ang.el, para('Tap on the map to mark another point.', 'hint')),
      lines: group(null, this.pu.el, this.pt.el),
    };
    return [
      this.blocks.heat!,
      this.blocks.lines!,
      group(null, view.el, src.el, cs.el),
      group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'colder than the walls' },
            { p: 1, t: 'warmer' },
          ],
          'Temperature of the gas',
        ),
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
      group(
        'Read more',
        h(
          'ul',
          { class: 'links' },
          h(
            'li',
            null,
            h(
              'a',
              { href: 'https://doi.org/10.1038/s41598-018-31827-2', target: '_blank', rel: 'noopener' },
              'H. Akhlaghi, E. Roohi, S. Stefanov (2018)',
            ),
            h('span', null, 'heat that flows from cold to hot in the cavity'),
          ),
        ),
      ),
    ];
  }
  region(): Region | null {
    const q = H / 2;
    return this.live && this.view === 'gas'
      ? { min: [-q, -q, -Z0], max: [q, q, Z0], n: [5, 5, 1], pull: 'Pull the box apart' }
      : null;
  }
  rows(): Row[] {
    const c = this.c;
    return [
      { m: 'md', how: '', note: 'not run: the box would need hundreds of thousands of molecules' },
      {
        m: 'dsmc',
        how: 'live',
        note: this.live
          ? `${int(this.live.samples)} samples on ${this.live.cells} × ${this.live.cells} cells, in a background worker`
          : this.job
            ? 'starting'
            : 'runs when the gas or its map is shown',
      },
      { m: 'boltz', how: c ? 'published' : '', note: c ? c.series.ref + ', Boltzmann-SI' : 'loading' },
      { m: 'ns', how: '', note: 'not computed here: at these Knudsen numbers its assumptions fail' },
      {
        m: 'ai',
        how: c ? 'published' : '',
        note: 'physics-informed network trained on the Boltzmann equation alone, Boltzmann-SI',
      },
    ];
  }
  private field(s: Src): { n: number; f: Field } | null {
    if (s !== 'dsmc') {
      const c = this.c;
      if (!c || !this.raw) return null;
      const f: Field = {},
        n2 = c.n * c.n;
      for (const k of ['ux', 'uy', 'T', 'qx', 'qy']) {
        const a = new Int16Array(this.raw, c.offset[`${s}.${k}`], n2),
          m = c.scale[`${s}.${k}`] / 32767;
        f[k] = Float32Array.from(a, (v) => v * m);
      }
      return { n: c.n, f };
    }
    const L = this.live;
    if (!L || L.samples < 4) return null;
    const n = L.cells,
      f: Field = {
        ux: new Float32Array(n * n),
        uy: new Float32Array(n * n),
        T: new Float32Array(n * n),
        qx: new Float32Array(n * n),
        qy: new Float32Array(n * n),
      };
    for (let i = 0; i < n * n; i++) {
      f.ux[i] = L.F[6 * i + 1] / this.U;
      f.uy[i] = L.F[6 * i + 2] / this.U;
      f.T[i] = (L.F[6 * i + 3] - 1) / this.U;
      f.qx[i] = L.F[6 * i + 4] / this.U;
      f.qy[i] = L.F[6 * i + 5] / this.U;
    }
    const sm = (a: Float32Array) => {
      let b = a;
      for (let r = 0; r < 2; r++) {
        const o = new Float32Array(n * n);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            let s2 = 0,
              w = 0;
            for (let q = -1; q <= 1; q++)
              for (let p = -1; p <= 1; p++) {
                const X = x + p,
                  Y = y + q;
                if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
                const z = p && q ? 1 : p || q ? 2 : 4;
                s2 += z * b[Y * n + X];
                w += z;
              }
            o[y * n + x] = s2 / w;
          }
        b = o;
      }
      return b;
    };
    f.qx = sm(f.qx);
    f.qy = sm(f.qy);
    if (L.samples < 1500) {
      f.T = sm(f.T);
      f.ux = sm(f.ux);
      f.uy = sm(f.uy);
    }
    return { n, f };
  }
  /** Value between the cell centres; x and y from 0 to 1. */
  private val(a: Float32Array, x: number, y: number): number {
    const n = this.q!.n,
      X = Math.max(0, Math.min(n - 1.001, x * n - 0.5)),
      Y = Math.max(0, Math.min(n - 1.001, y * n - 0.5)),
      i = Math.floor(X),
      j = Math.floor(Y),
      u = X - i,
      v = Y - j;
    return (
      (a[j * n + i] * (1 - u) + a[j * n + i + 1] * u) * (1 - v) +
      (a[(j + 1) * n + i] * (1 - u) + a[(j + 1) * n + i + 1] * u) * v
    );
  }
  /** Direction from cold to warm. */
  private grad(x: number, y: number): [number, number] {
    const d = 0.02,
      T = this.q!.f.T,
      m = (v: number) => Math.max(0.01, Math.min(0.99, v));
    return [
      (this.val(T, m(x + d), y) - this.val(T, m(x - d), y)) / (m(x + d) - m(x - d)),
      (this.val(T, x, m(y + d)) - this.val(T, x, m(y - d))) / (m(y + d) - m(y - d)),
    ];
  }
  /** Paint the map and find the ways of the gas. */
  private paint(): void {
    const q = (this.q = this.field(this.src) ?? this.field('ref')),
      c = this.c;
    if (!q || !this.tex || !c) return;
    const { n, f } = q,
      K = 300 * c.lid_mach * Math.sqrt(5 / 3);
    let a = 0,
      b = 0;
    // the outermost cells are left out: in the two upper corners the solution is singular
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        if (!a || f.T[k] > f.T[a]) a = k;
        if (!b || f.T[k] < f.T[b]) b = k;
      }
    if (this.src === 'ref' || !this.scale) this.scale = Math.max(Math.abs(f.T[a]), Math.abs(f.T[b]), 1e-9);
    const mx = this.scale,
      place = (k: number): [number, number, number] => [
        ((k % n) + 0.5) / n,
        (Math.floor(k / n) + 0.5) / n,
        K * f.T[k],
      ];
    this.ends = this.src === 'dsmc' && (this.live?.samples ?? 0) < 6000 ? null : { hot: place(a), cold: place(b) };
    const D = this.tex.image.data as unknown as Uint8Array,
      o = new Float32Array(3),
      dim = this.view === 'heat' ? 0.42 : 0.8;
    for (let j = 0; j < 80; j++)
      for (let i = 0; i < 80; i++) {
        THERMAL.put(0.5 + (0.5 * this.val(f.T, (i + 0.5) / 80, (j + 0.5) / 80)) / mx, o, 0);
        const k = 4 * (j * 80 + i);
        for (let z = 0; z < 3; z++) D[k + z] = Math.round(255 * o[z] * dim);
        D[k + 3] = 255;
      }
    this.tex.needsUpdate = true;
    // the way of the gas is always taken from the published solution, which has no noise
    const w = this.field('ref');
    if (w) {
      const keep = this.q;
      this.q = w;
      this.ways = [0.985, 0.955, 0.91, 0.855, 0.795].map((y) => {
        let x = 0.5;
        const P = [[x, y]];
        for (let k = 0; k < 560; k++) {
          const u = this.val(w.f.ux, x, y),
            v = this.val(w.f.uy, x, y),
            s = Math.hypot(u, v);
          if (s < 1e-9) break;
          const xm = x + (0.004 * u) / s,
            ym = y + (0.004 * v) / s,
            u2 = this.val(w.f.ux, xm, ym),
            v2 = this.val(w.f.uy, xm, ym),
            s2 = Math.hypot(u2, v2) || 1;
          x += (0.008 * u2) / s2;
          y += (0.008 * v2) / s2;
          if (x < 0.004 || x > 0.996 || y < 0.004 || y > 0.996) break;
          P.push([x, y]);
          if (k > 20 && Math.hypot(x - P[0][0], y - P[0][1]) < 0.0075) {
            P.push(P[0]);
            break;
          }
        }
        return P;
      });
      this.q = keep;
    }
    // where does heat run from cold to warm?
    let up = 0;
    for (let j = 0; j < 40; j++)
      for (let i = 0; i < 40; i++) {
        const x = (i + 0.5) / 40,
          y = (j + 0.5) / 40,
          g = this.grad(x, y);
        if (this.val(f.qx, x, y) * g[0] + this.val(f.qy, x, y) * g[1] > 0) up++;
      }
    this.R.up?.set(`${Math.round((100 * up) / 1600)} %`);
  }
  tap(cx: number, cy: number): void {
    if (this.view === 'gas') return;
    const p = new THREE.Vector3();
    if (!this.app.stage.ray(cx, cy).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return;
    const x = p.x / H + 0.5,
      y = p.y / H + 0.5;
    if (x > 0 && x < 1 && y > 0 && y < 1) {
      this.at = [Math.max(0.03, Math.min(0.97, x)), Math.max(0.03, Math.min(0.97, y))];
      this.ui();
    }
  }
  frame(dt: number, playing: boolean): void {
    const w = this.app.world,
      L = this.live,
      gas = this.view === 'gas';
    if (this.tries && playing && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      this.src = q.list[q.k];
      this.change();
    }
    let n = 0;
    if (L && gas) {
      const P = L.P,
        m = P.length / 6;
      for (let i = 0; i < m; i++) {
        w.put(n, (P[6 * i] - 0.5) * H, (P[6 * i + 1] - 0.5) * H, (P[6 * i + 2] - 0.5) * 2 * Z0, 0.036);
        SPEED.put(Math.hypot(P[6 * i + 3], P[6 * i + 4], P[6 * i + 5]) / Math.sqrt(8 / Math.PI), w.tc, 4 * n);
        w.tc[4 * n + 3] = 0.6;
        n++;
      }
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    if (this.dirty || (this.src === 'dsmc' && this.tick++ % 45 === 0)) {
      this.paint();
      this.dirty = !this.q;
    }
    if (this.map) this.map.visible = !gas;
    this.draw(gas);
  }
  private draw(gas: boolean): void {
    const { pen } = this,
      q = H / 2,
      z = gas ? Z0 : 0,
      c = this.c,
      f = this.q?.f,
      P = (x: number, y: number): P3 => [(x - 0.5) * H, (y - 0.5) * H, z + 0.02];
    if (gas) pen.lines.box(-q, -q, -z, q, q, z, LINE, 0.5, 1);
    else pen.rect(-q, -q, q, q, 0.01, LINE, 0.7, 1.4);
    // the lid
    for (const s of gas ? [-z, z] : [0]) pen.line([-q, q, s], [q, q, s], INK, 1, 4);
    pen.arrow([-1.5, q + 0.26, z], [1.5, q + 0.26, z], INK, 1, 3, 13);
    if (c)
      pen.text(
        'lid',
        `the lid slides, ${int(SOUND * (gas ? Math.max(0.55, c.lid_mach) : c.lid_mach))} m/s`,
        [0, q + 0.26, z],
        '',
        { dy: -15 },
      );
    if (!f || !c) return;
    if (this.view === 'temp')
      pen.text('src', FROM[this.src], [0, -q, 0], this.src === 'dsmc' && !this.live ? 'dim' : '', { dy: 16 });
    if (gas || this.view === 'temp') {
      const a = gas ? 0.9 : 0.5;
      for (const W of this.ways) {
        for (let k = 1; k < W.length; k++)
          pen.line(P(W[k - 1][0], W[k - 1][1]), P(W[k][0], W[k][1]), INK, a, gas ? 2 : 1.4);
        for (const s of W.length > 160 ? [0.2, 0.7] : [0.45]) {
          const k = Math.floor(W.length * s);
          if (k > 3) pen.arrow(P(W[k - 3][0], W[k - 3][1]), P(W[k][0], W[k][1]), INK, a, 2, 11);
        }
      }
    }
    if (this.view === 'temp' && this.ends) {
      const deg = (v: number) => `${fmt(Math.abs(v), 2)} K ${v > 0 ? 'warmer' : 'colder'}`;
      for (const [k, cls] of [
        ['hot', 'warm'],
        ['cold', 'cool'],
      ] as const) {
        const [x, y, T] = this.ends[k],
          low = y > 0.9;
        pen.ring(P(x, y), 0.1, INK, 1, 2);
        pen.text(k, `<b>${deg(T)}</b>`, P(x, y), `${cls} bk`, { dy: low ? 24 : -22 });
      }
    }
    if (this.view === 'heat') {
      const n = 13,
        red = hex(C.loss);
      let m = 1e-12;
      const A: [number, number, number, number, number][] = [];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = (i + 0.5) / n,
            y = (j + 0.5) / n,
            a = this.val(f.qx, x, y),
            b = this.val(f.qy, x, y),
            g = this.grad(x, y),
            l = Math.hypot(a, b);
          m = Math.max(m, l);
          A.push([x, y, a / (l || 1), b / (l || 1), (a * g[0] + b * g[1] > 0 ? 1 : -1) * l]);
        }
      for (const [x, y, a, b, l] of A) {
        const r = (0.42 * Math.pow(Math.abs(l) / m, 0.4)) / n;
        pen.arrow(P(x - a * r, y - b * r), P(x + a * r, y + b * r), l > 0 ? red : INK, 0.95, 2, 8);
      }
      // the marked point: the way from warm to cold, and the way of the heat
      const [x, y] = this.at,
        g = this.grad(x, y),
        s = Math.hypot(...g) || 1,
        a = this.val(f.qx, x, y),
        b = this.val(f.qy, x, y),
        l = Math.hypot(a, b) || 1,
        R = 0.21,
        d: P3 = P(x - (R * g[0]) / s, y - (R * g[1]) / s),
        e: P3 = P(x + (R * a) / l, y + (R * b) / l),
        o = P(x, y),
        blue = hex(C.cold),
        hot = hex(C.hot),
        half: P3 = [o[0] + 0.86 * (d[0] - o[0]), o[1] + 0.86 * (d[1] - o[1]), o[2]];
      pen.ring(o, 0.12, INK, 1, 2.4);
      pen.dash(o, half, blue, 1, 3.6);
      pen.arrow(half, d, blue, 1, 3.6, 15);
      pen.arrow(o, e, hot, 1, 4.4, 16);
      pen.text('wc', '<b>from warm to cold</b>', d, 'cool bk', { dy: d[1] > o[1] + 0.3 ? -17 : 19 });
      pen.text('ht', '<b>the heat</b>', e, 'warm bk', { dy: e[1] > o[1] + 0.3 ? -17 : 19 });
    }
  }
  ui(): void {
    const A: Series[] = [],
      B: Series[] = [],
      line = (s: Src, name: string, color: string, dash?: number[]) => {
        const q = this.field(s);
        if (!q) return;
        const { n, f } = q,
          x = Array.from({ length: n }, (_, i) => (i + 0.5) / n),
          m = n / 2,
          k = s === 'dsmc' ? 2 : 1,
          u = x.map((_, j) => {
            let a = 0;
            for (let i = m - k; i < m + k; i++) a += f.ux[j * n + i];
            return a / (2 * k);
          }),
          T = x.map((_, i) => {
            let a = 0;
            for (let j = m - k; j < m + k; j++) a += f.T[j * n + i];
            return a / (2 * k);
          }),
          src = s === 'dsmc' ? 'live' : 'published, Boltzmann-SI',
          mk = {
            id: s,
            name,
            color,
            x,
            source: src,
            ...(s === 'dsmc'
              ? { mark: 'dots' as const, size: 6 }
              : { mark: 'line' as const, dash, width: dash ? 2.6 : 2 }),
          };
        A.push({ ...mk, y: u });
        B.push({ ...mk, y: T });
      };
    line('ref', METHOD.boltz.name, C.boltz);
    line('pinn', METHOD.ai.name, C.ai, [2, 4]);
    line('dsmc', METHOD.dsmc.name, C.dsmc);
    this.pu.set(A);
    this.pt.set(B);
    if (this.q) {
      const [x, y] = this.at,
        g = this.grad(x, y),
        a = this.val(this.q.f.qx, x, y),
        b = this.val(this.q.f.qy, x, y),
        co = -(a * g[0] + b * g[1]) / (Math.hypot(a, b) * Math.hypot(...g) || 1),
        deg = (Math.acos(Math.max(-1, Math.min(1, co))) * 180) / Math.PI;
      this.R.ang.set(
        `${Math.round(deg)}°`,
        deg > 90 ? 'more than 90°: heat runs from cold to warm' : 'less than 90°',
      );
    }
  }
  clock(): string {
    return this.view !== 'gas' && this.src !== 'dsmc'
      ? ''
      : this.live
        ? this.live.settled
          ? `${int(this.live.samples)} samples`
          : 'settling'
        : 'loading';
  }
  parameters() {
    const c = this.c;
    return {
      flow: 'lid-driven cavity',
      delta: c?.delta ?? 0,
      Kn: c ? 0.8885 / c.delta : 0,
      lid_Mach_published: c?.lid_mach ?? 0,
      lid_speed_live_over_sqrt_RT0: this.U,
      samples: this.live?.samples ?? 0,
    };
  }
}

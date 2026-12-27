/** Lid-driven cavity: live DSMC in a worker next to published solutions of the Boltzmann equation. */
import * as THREE from 'three';
import { Problem, METHOD, INK, LINE, bin, json, type Row } from './problem';
import type { Badge, Level, Region } from '../../app/chapter';
import { choice, colorbar, group, para } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, h, int } from '../../ui/dom';
import { tex } from '../../ui/tex';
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
const H = 5.2,
  XL = -3.5,
  XR = 3.5,
  CASES = [
    { id: 'cav_f1_hs', label: 'Kn 0.89, Mach 0.55' },
    { id: 'cav_f2_hs', label: 'Kn 0.89, Mach 1.1' },
    { id: 'cav_d10_hs', label: 'Kn 0.089, slow' },
    { id: 'cav_d1_hs', label: 'Kn 0.89, slow' },
    { id: 'cav_d01_hs', label: 'Kn 8.9, slow' },
  ];

/** Lid-driven cavity: live DSMC in a worker against the published deterministic and learned solutions of the Boltzmann equation. */
export class CavityProblem extends Problem {
  readonly name = 'Driven cavity';
  readonly text: Record<Level, string> = {
    1: 'A square box of gas with a sliding lid. The lid drags the gas along, and a vortex forms. In a thin gas something odd happens as well: heat can flow from a colder place to a warmer one.',
    2: 'On the left, live DSMC particles. On the right, the temperature with streamlines in white and lines of heat flux in amber. Fourier’s law would send heat straight down the temperature gradient. In a rarefied gas it does not.',
    3: 'The lid moves with $U\\sin^2(\\pi x)$, walls are at $T_0$ and diffuse, molecules are hard spheres. The heat flux has a part driven by the stress gradient, which appears at second order in the Knudsen number (Burnett) and turns heat against the gradient. The published maps are from the Boltzmann-SI benchmark.',
  };
  private id = 'cav_f1_hs';
  private meta: CavMeta | null = null;
  private raw: ArrayBuffer | null = null;
  private job: Job | null = null;
  private live: Live | null = null;
  private src: Src = 'ref';
  private map: THREE.Mesh | null = null;
  private tex: THREE.DataTexture | null = null;
  private lines: { p: number[][]; c: number[] }[] = [];
  private pu!: Plot;
  private pt!: Plot;
  private dirty = true;
  private old: Float32Array | null = null;
  private mix = 1;
  private U = 1;
  private get c() {
    return this.meta?.cases.find((q) => q.id === this.id) ?? null;
  }
  start(): void {
    this.stop();
    this.live = null;
    const go = () => {
      const c = this.c!;
      const Ma = Math.max(0.55, c.lid_mach);
      this.U = Ma * Math.sqrt(5 / 3);
      const N = Math.round(Math.min(60000, this.app.stage.quality.simulators * 0.9)),
        cells = c.delta > 5 ? 48 : 32;
      this.job = run<Live>(
        'cavity',
        { delta: c.delta, U: this.U, N, cells, seed: 5, settle: c.delta > 5 ? 2500 : 700, show: 3400 },
        (d) => {
          this.old = this.live?.P ?? null;
          this.live = d;
          this.mix = 0;
        },
      );
      this.dirty = true;
      this.refresh();
    };
    if (!this.map || !this.map.parent) {
      this.tex = new THREE.DataTexture(new Uint8Array(80 * 80 * 4).fill(40), 80, 80);
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.minFilter = THREE.LinearFilter;
      this.map = new THREE.Mesh(new THREE.PlaneGeometry(H, H), new THREE.MeshBasicMaterial({ map: this.tex }));
      this.map.position.set(XR, 0, 0);
      this.root.add(this.map);
    }
    if (this.meta && this.raw) go();
    else
      void Promise.all([json<CavMeta>('bsi-cavity.json'), bin('bsi-cavity.bin')])
        .then(([m, b]) => {
          this.meta = m;
          this.raw = b;
          go();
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
    return {
      kind: 'simulator',
      text: `**Left: DSMC simulators**, live${this.c && this.c.lid_mach < 0.5 ? '. The live lid is ten times faster than in the published case, so that the motion rises above the noise' : ''}. Right: a map, not particles.`,
    };
  }
  pose(nar: boolean) {
    return { target: [0, 0.15, 0] as [number, number, number], yaw: 0, pitch: 0.05, dist: nar ? 33 : 17 };
  }
  panel(): HTMLElement[] {
    this.pu = new Plot({
      title: 'Velocity on the vertical centreline',
      x: { label: 'Height y/L', min: 0, max: 1 },
      y: { label: 'Horizontal velocity / U' },
      height: 175,
    });
    this.pt = new Plot({
      title: 'Temperature on the horizontal centreline',
      x: { label: 'Position x/L', min: 0, max: 1 },
      y: { label: '(T − T₀) / T₀U' },
      height: 175,
    });
    this.plots = [this.pu, this.pt];
    return [
      group(
        null,
        choice({
          label: 'Case',
          wrap: true,
          options: CASES,
          value: this.id,
          on: (v) => {
            this.id = v;
            this.start();
          },
        }).el,
        choice<Src>({
          label: 'Map on the right',
          wrap: true,
          options: [
            { id: 'ref', label: 'Boltzmann equation' },
            { id: 'pinn', label: 'Neural network' },
            { id: 'dsmc', label: 'Live DSMC' },
          ],
          value: this.src,
          on: (v) => {
            this.src = v;
            this.dirty = true;
          },
        }).el,
      ),
      group(null, this.pu.el, this.pt.el),
      group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'colder than the walls' },
            { p: 1, t: 'warmer' },
          ],
          'Temperature',
        ),
        para('White: streamlines. Amber: lines of heat flux.', 'hint'),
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
    const h = H / 2;
    return this.live
      ? { min: [XL - h, -h, -1.7], max: [XL + h, h, 1.7], n: [5, 5, 1], pull: 'Pull the box apart' }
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
          : 'starting',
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
  private draw(): void {
    const q = this.field(this.src);
    if (!q || !this.tex) return;
    const { n, f } = q,
      mx = Math.max(...f.T.map(Math.abs), 1e-9),
      at = (a: Float32Array, x: number, y: number) => {
        const X = Math.max(0, Math.min(n - 1.001, x * n - 0.5)),
          Y = Math.max(0, Math.min(n - 1.001, y * n - 0.5)),
          i = Math.floor(X),
          j = Math.floor(Y),
          u = X - i,
          v = Y - j;
        return (
          (a[j * n + i] * (1 - u) + a[j * n + i + 1] * u) * (1 - v) +
          (a[(j + 1) * n + i] * (1 - u) + a[(j + 1) * n + i + 1] * u) * v
        );
      };
    const D = this.tex.image.data as unknown as Uint8Array,
      o = new Float32Array(3);
    for (let j = 0; j < 80; j++)
      for (let i = 0; i < 80; i++) {
        THERMAL.put(0.5 + (0.5 * at(f.T, (i + 0.5) / 80, (j + 0.5) / 80)) / mx, o, 0);
        const k = 4 * (j * 80 + i);
        for (let z = 0; z < 3; z++) D[k + z] = Math.round(255 * o[z] * 0.74);
        D[k + 3] = 255;
      }
    this.tex.needsUpdate = true;
    const trace = (a: Float32Array, b: Float32Array, x: number, y: number, len: number) => {
      const P = [[x, y]];
      for (let k = 0; k < len; k++) {
        const u = at(a, x, y),
          v = at(b, x, y),
          s = Math.hypot(u, v);
        if (s < 1e-9) break;
        const xm = x + (0.004 * u) / s,
          ym = y + (0.004 * v) / s,
          u2 = at(a, xm, ym),
          v2 = at(b, xm, ym),
          s2 = Math.hypot(u2, v2) || 1;
        x += (0.008 * u2) / s2;
        y += (0.008 * v2) / s2;
        if (x < 0.004 || x > 0.996 || y < 0.004 || y > 0.996) break;
        P.push([x, y]);
      }
      return P;
    };
    this.lines = [];
    for (const [x, y] of [
      [0.5, 0.95],
      [0.5, 0.88],
      [0.5, 0.82],
      [0.5, 0.2],
      [0.5, 0.4],
      [0.5, 0.1],
    ])
      this.lines.push({ p: trace(f.ux, f.uy, x, y, 330), c: INK });
    const hot = [1, 0.75, 0.34];
    for (let i = 0; i < 7; i++) this.lines.push({ p: trace(f.qx, f.qy, 0.985, 0.12 + 0.13 * i, 220), c: hot });
    for (let i = 0; i < 6; i++) this.lines.push({ p: trace(f.qx, f.qy, 0.12 + 0.15 * i, 0.93, 220), c: hot });
    for (const [x, y] of [
      [0.3, 0.3],
      [0.7, 0.3],
      [0.5, 0.55],
    ])
      this.lines.push({ p: trace(f.qx, f.qy, x, y, 180), c: hot });
  }
  frame(dt: number, playing: boolean): void {
    void playing;
    const w = this.app.world,
      L = this.live,
      z0 = 1.7;
    this.mix = Math.min(1, this.mix + dt / 0.12);
    let n = 0;
    if (L) {
      const P = L.P,
        m = P.length / 6;
      for (let i = 0; i < m; i++) {
        w.put(n, XL + (P[6 * i] - 0.5) * H, (P[6 * i + 1] - 0.5) * H, (P[6 * i + 2] - 0.5) * 2 * z0, 0.036);
        SPEED.put(Math.hypot(P[6 * i + 3], P[6 * i + 4], P[6 * i + 5]) / Math.sqrt(8 / Math.PI), w.tc, 4 * n);
        w.tc[4 * n + 3] = 1;
        n++;
      }
    }
    w.commit(dt, n);
    if (this.src === 'dsmc' ? this.tick++ % 45 === 0 : this.dirty) {
      this.draw();
      this.dirty = false;
    }
    w.lines.clear();
    w.over.clear();
    const h = H / 2;
    w.lines.box(XL - h, -h, -z0, XL + h, h, z0, LINE, 0.5, 1);
    w.lines.box(XR - h, -h, 0, XR + h, h, 0, INK, 0.7, 1.4);
    for (const X of [XL, XR]) {
      const y = h + 0.24,
        z = X === XL ? z0 : 0;
      w.over.add(X - 0.8, y, z, X + 0.8, y, z, INK, 1, 1, 2.4);
      w.over.add(X + 0.8, y, z, X + 0.55, y + 0.13, z, INK, 1, 1, 2.4);
      w.over.add(X + 0.8, y, z, X + 0.55, y - 0.13, z, INK, 1, 1, 2.4);
    }
    for (const l of this.lines) {
      const P = l.p,
        X = (p: number[]) => XR + (p[0] - 0.5) * H,
        Y = (p: number[]) => (p[1] - 0.5) * H;
      for (let k = 1; k < P.length; k++)
        w.over.add(X(P[k - 1]), Y(P[k - 1]), 0.02, X(P[k]), Y(P[k]), 0.02, l.c, 0.85, 0.85, 1.5);
      const k = Math.min(P.length - 1, Math.floor(P.length * 0.55));
      if (k > 3) {
        const a = X(P[k]),
          b = Y(P[k]),
          dx = a - X(P[k - 2]),
          dy = b - Y(P[k - 2]),
          s = Math.hypot(dx, dy) || 1,
          ux = dx / s,
          uy = dy / s;
        w.over.add(a, b, 0.02, a - 0.16 * ux - 0.08 * uy, b - 0.16 * uy + 0.08 * ux, 0.02, l.c, 1, 1, 1.7);
        w.over.add(a, b, 0.02, a - 0.16 * ux + 0.08 * uy, b - 0.16 * uy - 0.08 * ux, 0.02, l.c, 1, 1, 1.7);
      }
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tag('l', 'DSMC, live', XL, h + 0.75, 0);
    this.tag(
      'r',
      this.src === 'ref'
        ? 'Boltzmann equation, published'
        : this.src === 'pinn'
          ? 'Neural network, published'
          : 'DSMC average, live',
      XR,
      h + 0.75,
      0,
    );
    void hex;
    void tex;
  }
  private tick = 0;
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
  }
  clock(): string {
    return this.live ? (this.live.settled ? `${int(this.live.samples)} samples` : 'settling') : 'loading';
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
void fmt;

/** Normal shock wave: live DSMC, Navier–Stokes, and published deterministic profiles. */
import { Chart, Problem, METHOD, INK, LINE, ink, lerp, json, type Row, type Shot, type Tries } from './problem';
import type { Badge, Region } from '../../app/chapter';
import type { P3 } from '../../app/pen';
import { choice, colorbar, group, slider, type Control } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { tex } from '../../ui/tex';
import { C, DENSITY, SPEED, hex } from '../../engine/colors';
import { HeightField } from '../../engine/surface';
import { ShockCase } from '../../solvers/cases';
import { nsShock, densityThickness, type ShockProfile } from '../../physics/shock';

type Q = 'rho' | 'u' | 'T' | 'sigma' | 'q';
interface Pub {
  x: [number, number];
  rho: number[];
  u: number[];
  T: number[];
  sigma?: number[];
  q?: number[];
}
export interface ShockFile {
  source: string;
  series: Record<string, string>;
  cases: Record<string, Record<string, Pub>>;
}
/** Positions at which the published profiles are given. */
export const grid = (p: Pub): Float64Array =>
  Float64Array.from({ length: p.rho.length }, (_, i) => p.x[0] + ((p.x[1] - p.x[0]) * i) / (p.rho.length - 1));
const NAME: Record<Q, string> = {
    rho: 'Density',
    u: 'Velocity',
    T: 'Temperature',
    sigma: 'Normal stress',
    q: 'Heat flux',
  },
  SC = 0.46,
  HALF = 15,
  /** bins of the landscape along the shock and along the velocity */
  NX = 96,
  NV = 44,
  /** depth of the landscape, its ground, and the height of its highest point */
  DEEP = 6.4,
  GROUND = -3.5,
  HIGH = 3.3;
/** gas: slab and three curves. thick: slab and the density. crowds: slab and landscape. cut: a slice wanders through the landscape. */
type View = 'gas' | 'thick' | 'crowds' | 'cut';
export interface ShockAsk {
  M?: number;
  tries?: number[];
  view: View;
  ns?: boolean;
}

/** Plane shock wave of hard spheres: live DSMC against the published deterministic and learned solutions. */
export class ShockProblem extends Problem<ShockAsk> {
  readonly name = 'Shock wave';
  private M = 0;
  private view: View = 'gas';
  private withNs = false;
  private tries: Tries<number> | null = null;
  private s!: ShockCase;
  private warm = 0;
  private ns: ShockProfile | null = null;
  private pub: ShockFile | null = null;
  private q: Q = 'rho';
  /** place of the cut in free paths, and whether it wanders by itself */
  private cut = -1;
  private wander = false;
  private phase = 0;
  private pp!: Plot;
  private pt!: Plot;
  private pc!: Plot;
  private hf: HeightField | null = null;
  private F = new Float64Array(NX * NV);
  private top = 1;
  private V: Partial<Record<string, string>> = {};
  /** thickness against the Mach number: Navier–Stokes and what the live runs gave */
  private thin: { M: number[]; d: number[] } = { M: [], d: [] };
  private seen: Record<number, number> = {};
  private on = false;
  private cM?: { set: (v: string, s?: boolean) => void };
  private cV?: { set: (v: View, s?: boolean) => void };
  private cX?: Control;
  private blocks: Partial<Record<'cut' | 'thick' | 'prof', HTMLElement>> = {};
  ask(o: ShockAsk): void {
    const M = o.tries?.[0] ?? o.M ?? 5,
      was = this.view;
    this.tries = o.tries ? { list: o.tries, every: 7, k: 0, t: 0 } : null;
    this.view = o.view;
    this.withNs = !!o.ns;
    this.wander = o.view === 'cut';
    this.phase = 0;
    this.cut = o.view === 'cut' ? -6 : -1;
    if (o.view === 'thick') this.q = 'rho';
    if (M !== this.M || !this.on) {
      this.M = M;
      this.start();
    } else if (was !== o.view) this.app.world.depart(0.9);
    this.sync();
  }
  private sync(): void {
    this.cM?.set(String(this.M), true);
    this.cV?.set(this.view, true);
    this.cX?.set(this.cut, true);
    const land = this.view === 'crowds' || this.view === 'cut';
    if (this.hf) this.hf.mesh.visible = land;
    if (this.blocks.cut) this.blocks.cut.hidden = !land;
    if (this.blocks.prof) this.blocks.prof.hidden = land;
    if (this.blocks.thick) this.blocks.thick.hidden = !(this.withNs || this.tries);
    if (this.pp) this.ui();
    this.refresh();
  }
  start(): void {
    const q = this.app.stage.quality;
    this.on = true;
    this.s = new ShockCase(
      this.M,
      Math.min(36000, Math.round(q.simulators * 0.7)),
      22,
      1 + Math.floor(Math.random() * 1e6),
    );
    this.warm = 700;
    this.ns = nsShock(this.M, 0.5);
    this.F.fill(0);
    if (!this.hf || !this.hf.mesh.parent) {
      this.hf = new HeightField(NX, NV, 2 * HALF * SC, DEEP, { lines: 4 });
      this.hf.mesh.position.set(0, GROUND, 0);
      this.hf.mesh.visible = false;
      this.root.add(this.hf.mesh);
    }
    if (!this.pub)
      void json<ShockFile>('bsi-shock.json')
        .then((p) => {
          this.pub = p;
          this.refresh();
        })
        .catch(() => undefined);
    this.app.world.depart(1);
  }
  stop(): void {
    this.on = false;
    if (this.hf) {
      this.hf.mesh.removeFromParent();
      this.hf = null;
    }
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Each sphere is a simulator**, ${int(this.s.sim.n)} in all. The slab is thirty mean free paths long; its height is stretched for visibility.`,
    };
  }
  shot(nar: boolean): Shot {
    return this.view === 'gas' || this.view === 'thick'
      ? { at: [0, nar ? -0.5 : 0, 0], yaw: 0, pitch: 0.06, w: 15.8, h: nar ? 14 : 12 }
      : { at: [0, nar ? -0.6 : -0.1, 0], yaw: 0, pitch: 0.5, w: nar ? 17.4 : 17, h: nar ? 12.4 : 11 };
  }
  panel(): HTMLElement[] {
    const hand = () => {
      this.tries = null;
      this.sync();
    };
    this.pp = new Plot({
      title: '',
      x: { label: 'Distance (free paths of the incoming gas)', min: -9, max: 9 },
      y: { label: '' },
      height: 200,
    });
    this.pt = new Plot({
      title: 'Thickness of the shock',
      x: { label: 'Mach number', min: 1, max: 11 },
      y: { label: 'Thickness (free paths)', min: 0, max: 9 },
      height: 180,
    });
    this.pc = new Plot({
      title: 'Velocities at the white line',
      x: { label: 'Velocity along the flow (m/s)' },
      y: { label: 'Number of molecules', min: 0 },
      height: 200,
    });
    this.plots = [this.pc, this.pp, this.pt];
    const mach = choice({
        label: 'Mach number',
        wrap: true,
        options: ['2', '3', '5', '8', '10'].map((k) => ({ id: k, label: k })),
        value: String(this.M),
        on: (v) => {
          this.M = +v;
          this.start();
          hand();
        },
      }),
      view = choice<View>({
        label: 'Below the gas',
        wrap: true,
        options: [
          { id: 'gas', label: 'Three curves' },
          { id: 'thick', label: 'Thickness' },
          { id: 'crowds', label: 'Landscape' },
          { id: 'cut', label: 'Moving cut' },
        ],
        value: this.view,
        on: (v) => {
          this.view = v;
          this.wander = v === 'cut';
          this.phase = 0;
          this.app.world.depart(0.9);
          hand();
          this.aim();
        },
      });
    this.cM = mach;
    this.cV = view;
    this.cX = slider({
      label: 'Place of the white line',
      min: -10,
      max: 8,
      value: this.cut,
      format: (v) => `${fmt(v, 2).replace('-', '−')} λ₁`,
      on: (v) => {
        this.cut = v;
        this.wander = false;
        this.ui();
      },
    });
    this.blocks = {
      cut: group(null, this.pc.el, this.cX.el),
      thick: group(null, this.pt.el),
      prof: group(
        null,
        this.pp.el,
        choice<Q>({
          label: 'Curve in the plot',
          wrap: true,
          options: (['rho', 'u', 'T', 'sigma', 'q'] as Q[]).map((k) => ({ id: k, label: NAME[k] })),
          value: this.q,
          on: (v) => {
            this.q = v;
            this.ui();
          },
        }).el,
      ),
    };
    return [
      this.blocks.cut!,
      this.blocks.thick!,
      this.blocks.prof!,
      group(null, mach.el, view.el),
      group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: 'cold' },
            { p: 1, t: 'hot' },
          ],
          'Random speed of a particle',
        ),
        colorbar(
          DENSITY.gradient(),
          [
            { p: 0, t: 'none' },
            { p: 1, t: 'most' },
          ],
          'Molecules at a place with a velocity',
        ),
      ),
    ];
  }
  private det(M = this.M): string | null {
    const c = this.pub?.cases[String(M)];
    return c ? (['fsm', 'dgfs', 'proj'].find((k) => c[k]) ?? null) : null;
  }
  /** Smooth published profile of this Mach number: deterministic if there is one, else DSMC. */
  private best(M = this.M): Pub | null {
    const c = this.pub?.cases[String(M)];
    return c ? (c[this.det(M) ?? 'dsmc'] ?? null) : null;
  }
  rows(): Row[] {
    const c = this.pub?.cases[String(this.M)],
      d = this.det(),
      V = this.V;
    return [
      {
        m: 'md',
        how: '',
        note: 'not run: a shock in molecular dynamics needs a moving piston and far more molecules',
      },
      {
        m: 'dsmc',
        how: 'live',
        note: `${int(this.s?.sim.n ?? 0)} simulators in ${int(this.s?.sim.nx ?? 0)} cells`,
        value: V.dsmc,
      },
      {
        m: 'boltz',
        how: d ? 'published' : c ? 'published' : '',
        note: d
          ? `${this.pub!.series[d]}, Boltzmann-SI`
          : c
            ? 'DSMC reference, Boltzmann-SI; no deterministic data at Mach 2'
            : 'loading',
        value: V.boltz,
      },
      { m: 'ns', how: 'live', note: 'steady shock structure, integrated in your browser', value: V.ns },
      {
        m: 'ai',
        how: c?.pinn ? 'published' : '',
        note: 'physics-informed network trained on the Boltzmann equation alone, Boltzmann-SI',
        value: V.ai,
      },
    ];
  }
  region(): Region | null {
    const L = HALF * SC,
      [a, b, z] = this.slab();
    return { min: [-L, a, -z], max: [L, b, z], n: [10, 1, 1], pull: 'Pull the slabs apart' };
  }
  quantity(): string {
    return `Density thickness ${tex('\\delta/\\lambda_1')}`;
  }
  /** lower and upper edge of the gas, and half its depth */
  private slab(): [number, number, number] {
    return this.view === 'gas' || this.view === 'thick' ? [0.75, 5.05, 1.6] : [2.7, 4.5, 1.1];
  }
  frame(dt: number, playing: boolean): void {
    if (this.tries && playing && this.warm <= 0 && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      this.M = q.list[q.k];
      this.start();
      this.sync();
    }
    const s = this.s,
      S = s.sim,
      w = this.app.world,
      t0 = performance.now(),
      land = this.view === 'crowds' || this.view === 'cut';
    if (playing) {
      let k = this.warm > 0 ? 40 : Math.max(1, Math.round(3 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 11) {
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
      }
      if (this.wander) {
        this.phase += dt * Math.min(2, this.rate);
        this.cut = -1.5 - 4.5 * Math.cos((2 * Math.PI * this.phase) / 18);
        this.cX?.set(this.cut, true);
      }
      // one Mach number of the Navier–Stokes curve in each frame, once
      if ((this.withNs || this.tries) && this.thin.M.length < 19) {
        const M = 1.6 + 0.5 * this.thin.M.length,
          p = nsShock(M, 0.5);
        this.thin.M.push(M);
        this.thin.d.push(densityThickness(p.x, p.rho));
      }
    }
    const c = s.center(),
      lam = s.lambda,
      cb = Math.sqrt((8 / Math.PI) * (s.s.T2 / 2)) * s.v0,
      n = Math.min(5200, S.n),
      st = S.n / n,
      u1 = s.s.u1 * s.v0,
      u2 = s.s.u2 * s.v0,
      tc = w.tc,
      [y0, y1, zs] = this.slab();
    let m = 0;
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st),
        X = (S.x[i] - c) / lam;
      if (Math.abs(X) > HALF) continue;
      w.put(m, X * SC, y0 + (S.y[i] / S.Ly) * (y1 - y0), (S.z[i] / S.Lz - 0.5) * 2 * zs, 0.036);
      const u = u1 + (u2 - u1) / (1 + Math.exp(-X * 1.6));
      SPEED.put((1.15 * Math.hypot(S.vx[i] - u, S.vy[i], S.vz[i])) / cb, tc, 4 * m);
      tc[4 * m + 3] = 1;
      m++;
    }
    w.commit(dt, m);
    w.ghost.commit(0);
    if (playing && this.hf) this.count(dt, c);
    this.draw(y0, y1, zs, land);
  }
  /** Count molecules by place and velocity, with a memory of a few seconds. */
  private count(dt: number, c: number): void {
    const s = this.s,
      S = s.sim,
      F = this.F,
      dec = this.warm > 0 ? 0.9 : Math.max(0, 1 - dt / 4);
    for (let k = 0; k < F.length; k++) F[k] *= dec;
    for (let i = 0; i < S.n; i++) {
      const a = Math.floor((((S.x[i] - c) / s.lambda + HALF) / (2 * HALF)) * NX),
        b = Math.floor(((S.vx[i] - s.vMin) / (s.vMax - s.vMin)) * NV);
      if (a >= 0 && a < NX && b >= 0 && b < NV) F[b * NX + a]++;
    }
    let mx = 0;
    for (let k = 0; k < F.length; k++) mx = Math.max(mx, F[k]);
    this.top = Math.max(1e-9, mx);
    if (!this.hf!.mesh.visible) return;
    const col = new Float32Array(3);
    for (let b = 0; b < NV; b++)
      for (let a = 0; a < NX; a++) {
        const v = this.f(a, b);
        DENSITY.put(Math.pow(v, 0.6), col, 0);
        this.hf!.set(b * NX + a, HIGH * v, col);
      }
    this.hf!.commit();
  }
  /** Smoothed count, 1 at the highest point of the landscape. */
  private f(a: number, b: number): number {
    let q = 0,
      ww = 0;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const A = a + x,
          B = b + y;
        if (A < 0 || A >= NX || B < 0 || B >= NV) continue;
        const z = x && y ? 1 : x || y ? 2 : 4;
        q += z * this.F[B * NX + A];
        ww += z;
      }
    return q / ww / this.top;
  }
  private draw(y0: number, y1: number, z: number, land: boolean): void {
    const { pen, s } = this,
      L = HALF * SC,
      nar = this.app.narrow;
    pen.lines.box(-L, y0, -z, L, y1, z, LINE, 0.45, 1);
    const ym = (y0 + y1) / 2,
      up = y1 + 0.34,
      zu = land ? -z : z;
    pen.text('up', nar ? `<b>Mach ${this.M}</b>` : `<b>in: Mach ${this.M}</b>, cold`, [-L + 0.1, up, zu], '', {
      align: 'l',
    });
    pen.text(
      'dn',
      nar
        ? `<b>Mach ${s.s.M2.toFixed(2)}</b>`
        : `<b>out: Mach ${s.s.M2.toFixed(2)}</b>, ${fmt(s.s.T2, 3)} times hotter`,
      [L - 0.1, up, zu],
      '',
      { align: 'r' },
    );
    if (this.warm <= 0) {
      // speed of the gas before and behind the shock, to scale
      const k = 1.9 / s.s.u1;
      pen.arrow([-L + 0.5, ym, z], [-L + 0.5 + k * s.s.u1, ym, z], INK, 1, 3.4, 13);
      pen.arrow([L - 2.4, ym, z], [L - 2.4 + k * s.s.u2, ym, z], INK, 1, 3.4, 13);
    }
    if (!land) {
      this.curves(L, z);
      return;
    }
    // the landscape: place from left to right, velocity from front to back
    const zf = DEEP / 2,
      yb = GROUND,
      Z = (v: number) => -((v - s.vMin) / (s.vMax - s.vMin) - 0.5) * DEEP,
      x0 = -L;
    pen.line([-L, yb, zf], [L, yb, zf], LINE, 0.8, 1.3);
    for (let k = -10; k <= 10; k += 5) {
      pen.line([k * SC, yb, zf], [k * SC, yb, zf + 0.12], LINE, 0.8, 1.3);
      pen.text(`x${k}`, String(k).replace('-', '−'), [k * SC, yb, zf + 0.14], 'ax', { dy: 11 });
    }
    pen.text('xn', 'place, in free paths', [0, yb, zf + 0.14], 'ax', { dy: 29 });
    const step = (s.vMax - s.vMin) / 1 > 3000 ? 1000 : 500;
    pen.arrow([x0 - 0.12, yb, zf], [x0 - 0.12, yb, -zf - 0.25], LINE, 0.95, 1.6, 9);
    for (let v = Math.ceil(s.vMin / step) * step; v < s.vMax; v += step) {
      if (Math.abs(Z(v)) > zf) continue;
      pen.line([x0 - 0.12, yb, Z(v)], [x0 - 0.24, yb, Z(v)], LINE, 0.8, 1.3);
      if (!nar || v % (2 * step) === 0)
        pen.text(`v${v}`, String(v).replace('-', '−'), [x0 - 0.26, yb, Z(v)], 'ax', { align: 'r', dx: -3 });
    }
    pen.text('vn', 'velocity (m/s)', [x0 - 0.12, yb, -zf - 0.25], 'ax', { dy: -11, align: nar ? 'l' : 'c' });
    pen.dash([-L, yb + 0.02, Z(0)], [L, yb + 0.02, Z(0)], LINE, 0.6, 1);
    pen.text('v0', 'at rest', [L, yb, Z(0)], 'ax', { align: 'l', dx: 6 });
    const a = Math.max(1, Math.min(NX - 2, ((this.cut + HALF) / (2 * HALF)) * NX - 0.5)),
      i = Math.floor(a),
      t = a - i,
      X = this.cut * SC,
      hv = (b: number) => HIGH * ((1 - t) * this.f(i, b) + t * this.f(i + 1, b)),
      zb = (b: number) => -(b / (NV - 1) - 0.5) * DEEP,
      line: P3[] = [];
    if (this.warm > 0) return;
    for (let b = 0; b < NV; b++) line.push([X, yb + hv(b) + 0.03, zb(b)]);
    pen.path(line, INK, 1, 3);
    pen.dash([X, y0, z], [X, y1, z], INK, 0.8, 1.4);
    pen.dash([X, y0, -z], [X, y0, z], INK, 0.8, 1.4);
    // the two crowds, where the cut shows both
    const bin = (v: number) => Math.round(((v - s.vMin) / (s.vMax - s.vMin)) * (NV - 1)),
      f1 = bin(s.s.u1 * s.v0),
      f2 = bin(s.s.u2 * s.v0),
      fast = Math.max(hv(f1 - 1), hv(f1), hv(f1 + 1)),
      slow = Math.max(hv(f2 - 2), hv(f2), hv(f2 + 2));
    if (fast > 0.16)
      pen.text('fast', nar ? 'fast' : 'fast: not yet collided', [X, yb + fast + 0.1, zb(f1)], 'cool bk', { dy: -14 });
    if (slow > 0.14)
      pen.text('slow', nar ? 'slow' : 'slow and hot: have collided', [X, yb + slow + 0.1, zb(f2)], 'warm bk', {
        dx: 12,
        align: 'l',
      });
  }
  /** Density, velocity and temperature under the gas, each between its value before and behind the shock. */
  private curves(L: number, z: number): void {
    const { pen, s } = this,
      p = this.best(),
      nar = this.app.narrow,
      three = this.view === 'gas',
      K = new Chart(pen, [-L, L, -4.6, -0.3, z], [-HALF, HALF, 0, 1.05]),
      r2 = s.s.r2,
      T2 = s.s.T2,
      { u1, u2 } = s.s;
    K.axis(
      'c',
      [-10, -5, 0, 5, 10].map((v) => [v, String(v).replace('-', '−')]),
      nar ? 'free paths' : 'distance, in free paths of the incoming gas',
    );
    pen.dash(K.p(-HALF, 1), K.p(HALF, 1), LINE, 0.4, 1);
    if (!p) return;
    const x = [-HALF, ...grid(p), HALF],
      ext = (a: ArrayLike<number>, l: number, h: number, l1: number, h1: number) =>
        [l1, ...Array.from(a), h1].map((v) => (v - l) / (h - l)),
      rho = ext(p.rho, 1, r2, 1, r2);
    if (three) {
      const T = ext(p.T, 1, T2, 1, T2),
        u = ext(p.u, u2 / u1, 1, 1, u2 / u1);
      K.curve(x, u, C.cold, 3);
      K.curve(x, T, C.hot, 3);
      K.curve(x, rho, INK, 3);
      const at = (a: number[], v: number) => lerp(x, a, v);
      pen.text('cu', ink(C.cold, 'velocity'), K.p(-9, at(u, -9)), '', { dy: 14 });
      pen.text('cT', ink(C.hot, 'temperature'), K.p(-2.6, at(T, -2.6)), '', { align: 'r', dx: -9 });
      pen.text('cr', '<b>density</b>', K.p(1.1, at(rho, 1.1)), '', { align: 'l', dx: 9, dy: 9 });
      if (!nar) {
        pen.text('eu', `${fmt(u1 / u2, 2)} times slower`, K.p(HALF, 0), 'ax', { align: 'r', dy: -12 });
        pen.text('er', `${fmt(r2, 2)} times denser, ${fmt(T2, 2)} times hotter`, K.p(HALF, 1), 'ax', {
          align: 'r',
          dy: 13,
        });
      }
      return;
    }
    // how wide is the rise? The steepest tangent decides
    const mark = (
      X: ArrayLike<number>,
      R: ArrayLike<number>,
      color: string,
      y: number,
      key: string,
      name: string,
    ) => {
      const d = densityThickness(X, R);
      let g = 0,
        k = 1;
      for (let i = 1; i < X.length; i++) {
        const q = (R[i] - R[i - 1]) / (X[i] - X[i - 1]);
        if (q > g) {
          g = q;
          k = i;
        }
      }
      const xm = (X[k] + X[k - 1]) / 2,
        rm = ((R[k] + R[k - 1]) / 2 - 1) / (r2 - 1),
        a = xm - rm * d,
        b = a + d,
        c = hex(color);
      if (key === 'b') {
        pen.dash(K.p(a, 0), K.p(b, 1), c, 0.9, 1.5);
        for (const q of [a, b]) pen.dash([K.X(q), K.Y(0), z], [K.X(q), 5.05, z], c, 0.55, 1.2);
      }
      pen.arrow([K.X(xm), y, z], [K.X(a), y, z], c, 1, 2, 9);
      pen.arrow([K.X(xm), y, z], [K.X(b), y, z], c, 1, 2, 9);
      pen.text(`${key}w`, ink(color, `${name}${fmt(d, 2)} free paths`), [K.X(b), y, z], 'num', { align: 'l', dx: 9 });
    };
    K.curve(x, rho, C.boltz, 3);
    mark(grid(p), p.rho, C.boltz, K.Y(0.42), 'b', nar ? '' : 'Boltzmann: ');
    if (this.withNs && this.ns) {
      const R = Array.from(this.ns.rho, (v) => (v - 1) / (r2 - 1));
      K.curve(this.ns.x, R, C.ns, 3);
      mark(this.ns.x, this.ns.rho, C.ns, K.Y(0.18), 'n', nar ? '' : 'Navier–Stokes: ');
    }
    if (s.samples > 12) {
      const q = s.profile();
      K.dots(
        q.x,
        Array.from(q.rho, (v) => (v - 1) / (r2 - 1)),
        INK,
        4,
      );
    }
    pen.text('dn2', '<b>density</b>', K.p(HALF, 1), '', { align: 'r', dy: 14 });
  }
  ui(): void {
    if (!this.s) return;
    const q = this.q,
      S: Series[] = [],
      c = this.pub?.cases[String(this.M)],
      d = this.det(),
      V = this.V,
      st = this.s.s;
    for (const k in V) delete V[k];
    const pick = (p: {
      rho: ArrayLike<number>;
      u: ArrayLike<number>;
      T: ArrayLike<number>;
      sigma?: ArrayLike<number>;
      q?: ArrayLike<number>;
    }) => p[q] ?? [];
    const ns = this.ns!;
    S.push({
      id: 'ns',
      name: METHOD.ns.name,
      mark: 'line',
      color: C.ns,
      x: ns.x,
      y:
        q === 'rho' || q === 'T'
          ? pick(ns)
          : q === 'u'
            ? Array.from(ns.u, (v) => v / st.u1)
            : Array.from(pick(ns), (v) => v / (q === 'sigma' ? st.u1 ** 2 : st.u1 ** 3)),
      source: 'live',
    });
    V.ns = fmt(densityThickness(ns.x, ns.rho), 3);
    if (c) {
      const k = d ?? 'dsmc';
      if (c[k]) {
        S.push({
          id: 'b',
          name: d ? METHOD.boltz.name : 'Published DSMC',
          mark: 'line',
          color: C.boltz,
          x: grid(c[k]),
          y: pick(c[k]),
          source: 'published, Boltzmann-SI',
        });
        V.boltz = fmt(densityThickness(grid(c[k]), c[k].rho), 3);
      }
      if (c.pinn) {
        S.push({
          id: 'ai',
          name: METHOD.ai.name,
          mark: 'line',
          dash: [2, 4],
          width: 2.6,
          color: C.ai,
          x: grid(c.pinn),
          y: pick(c.pinn),
          source: 'published, Boltzmann-SI',
        });
        V.ai = fmt(densityThickness(grid(c.pinn), c.pinn.rho), 3);
      }
    }
    if (this.s.samples > 12) {
      const p = this.s.profile();
      S.push({
        id: 'd',
        name: METHOD.dsmc.name,
        mark: 'dots',
        size: 5,
        color: C.dsmc,
        x: p.x,
        y: pick(p),
        source: 'live',
      });
      if (this.s.samples > 150) {
        const n = 60,
          X = Float64Array.from({ length: n }, (_, i) => -6 + i * 0.2),
          R = X.map((x) => 0.5 * (lerp(p.x, p.rho, x - 0.2) + lerp(p.x, p.rho, x + 0.2))),
          D = (densityThickness(X, R) * (st.r2 - 1)) / (R[n - 1] - R[0]);
        V.dsmc = fmt(D, 2);
        this.seen[this.M] = D;
      }
    }
    this.pp.o.title = NAME[q];
    this.pp.el.querySelector('figcaption')!.textContent = NAME[q];
    this.pp.o.y.label = { rho: 'ρ / ρ₁', u: 'u / u₁', T: 'T / T₁', sigma: 'σ / ρ₁u₁²', q: 'q / ρ₁u₁³' }[q];
    this.pp.set(S);
    this.thickness();
    this.slice();
  }
  private thickness(): void {
    if (!this.withNs && !this.tries) return;
    const pub = ['3', '5', '8', '10'].filter((M) => this.pub?.cases[M] && this.det(+M)),
      got = Object.keys(this.seen).map(Number);
    this.pt.set(
      [
        {
          id: 'n',
          name: METHOD.ns.name,
          mark: 'line',
          color: C.ns,
          x: this.thin.M,
          y: this.thin.d,
          source: 'live',
        },
        {
          id: 'b',
          name: METHOD.boltz.name,
          mark: 'dots',
          size: 9,
          color: C.boltz,
          x: pub.map(Number),
          y: pub.map((M) => {
            const p = this.best(+M)!;
            return densityThickness(grid(p), p.rho);
          }),
          source: 'published, Boltzmann-SI',
        },
        {
          id: 'd',
          name: METHOD.dsmc.name,
          mark: 'dots',
          size: 6,
          color: C.dsmc,
          x: got,
          y: got.map((M) => this.seen[M]),
          source: 'live',
        },
      ],
      [{ axis: 'x', at: this.M, label: `Mach ${this.M}` }],
    );
  }
  /** The distribution of the velocities at the white line, and the Maxwell curve with the same mean values. */
  private slice(): void {
    if (this.view !== 'crowds' && this.view !== 'cut') return;
    const s = this.s,
      a = Math.max(1, Math.min(NX - 2, ((this.cut + HALF) / (2 * HALF)) * NX - 0.5)),
      i = Math.floor(a),
      t = a - i,
      dv = (s.vMax - s.vMin) / NV,
      v = Array.from({ length: NV }, (_, b) => s.vMin + (b + 0.5) * dv),
      f = v.map((_, b) => (1 - t) * this.f(i, b) + t * this.f(i + 1, b)),
      S: Series[] = [
        {
          id: 'f',
          name: 'counted in the shock',
          mark: 'line',
          color: C.md,
          width: 2.6,
          x: v,
          y: f,
          source: 'live DSMC',
        },
      ];
    if (s.samples > 60) {
      const p = s.profile(),
        u = lerp(p.x, p.u, this.cut) * s.s.u1 * s.v0,
        // two bins of the landscape blur the curve; the comparison is blurred in the same way
        c2 = (lerp(p.x, p.T, this.cut) * s.v0 ** 2) / 2 + (dv * dv) / 2,
        n = f.reduce((x, y) => x + y, 0) * dv;
      S.push({
        id: 'm',
        name: 'Maxwell curve with the same mean values',
        mark: 'line',
        dash: [5, 4],
        color: C.hot,
        x: v,
        y: v.map((q) => (n / Math.sqrt(2 * Math.PI * c2)) * Math.exp(-((q - u) ** 2) / 2 / c2)),
        source: 'analytical',
      });
    }
    this.pc.set(S);
  }
  clock(): string {
    return this.warm > 0 ? 'settling' : `${int(this.s.samples)} samples`;
  }
  parameters() {
    return {
      flow: 'normal shock',
      Mach: this.M,
      molecular_model: 'hard spheres',
      samples: this.s.samples,
      published_data: this.pub?.source ?? '',
    };
  }
}

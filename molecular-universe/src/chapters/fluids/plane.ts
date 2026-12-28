/** Couette flow and heat transfer between plates, by six methods at once. */
import { Chart, Problem, METHOD, INK, LINE, ink, json, lerp, type Row, type Shot, type Tries } from './problem';
import type { Badge, Region } from '../../app/chapter';
import type { P3 } from '../../app/pen';
import { choice, colorbar, group, toggle } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { tex } from '../../ui/tex';
import { C, SPEED, THERMAL, hex } from '../../engine/colors';
import { Edmd, type EdmdWall } from '../../physics/edmd';
import type { Dsmc } from '../../physics/dsmc';
import { GASES, cMean, dHS } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { nsCouette, type NsCouette } from '../../physics/ns';
import { startFrom, slab, N0, T0 } from '../../solvers/cases';
import { run, type Job } from '../../solvers/run';
import { surrogate, type SurrogateFile } from '../../physics/surrogate';

const GAS = GASES.Ar,
  NB = 20,
  /** height and width of a box in the scene */
  H = 4.6,
  B = 1.25 * H;
interface Ref {
  Kn: number;
  y: number[];
  u: number[];
  T: number[];
  pxy: number[];
  qy: number[];
  n: number[];
}
interface Kin {
  y: Float64Array;
  u: Float64Array;
  T: Float64Array;
  pxy: Float64Array;
  qy: Float64Array;
}
/** rarefaction parameter of a hard-sphere gas for Kn = lambda/L with the first-approximation viscosity */
export const deltaHS = (Kn: number) => 8 / (5 * Math.sqrt(Math.PI)) / Kn;

type Box = 'md' | 'dsmc' | 'both';
type Line = 'boltz' | 'kin' | 'ns' | 'slip' | 'ai';
export interface PlaneAsk {
  Kn?: number;
  /** Knudsen numbers one after the other */
  tries?: number[];
  box?: Box;
  lines?: Line[];
  /** point out the slip or the jump at the plates */
  gap?: boolean;
}
const NAMES: Record<Line, [string, string, string]> = {
  boltz: ['Boltzmann equation', C.boltz, 'Boltzmann equation'],
  ns: ['Navier–Stokes', C.ns, 'Navier–Stokes'],
  slip: ['Navier–Stokes with slip', C.ns, 'with slip'],
  kin: ['Kinetic model', C.boltz, 'kinetic model'],
  ai: ['Neural network', C.ai, 'neural network'],
};

/** Couette flow and heat conduction between two plates, by every method at once. Hard spheres throughout. */
export class PlaneProblem extends Problem<PlaneAsk> {
  readonly name: string;
  private Kn = 0;
  private box: Box = 'dsmc';
  private show = new Set<Line>();
  private gap = false;
  private tries: Tries<number> | null = null;
  private md: Edmd | null = null;
  private L = 1;
  private mdM = new Float64Array(NB * 6);
  private mdS = 0;
  private mdLast = 0;
  private sim!: Dsmc;
  private v0 = 1;
  private warm = 0;
  private kin: Kin | null = null;
  private ns!: NsCouette;
  private slip!: NsCouette;
  private refs: Ref[] = [];
  private net: SurrogateFile | null = null;
  private job: Job | null = null;
  private pu!: Plot;
  private vals: Partial<Record<string, string>> = {};
  private vm = 1;
  private wide = 1;
  private tau = 0;
  private pmd = 0;
  private cK?: { set: (v: string, s?: boolean) => void };
  private cB?: { set: (v: Box, s?: boolean) => void };
  private cL: Partial<Record<Line, { set: (v: boolean, s?: boolean) => void }>> = {};
  constructor(
    app: ConstructorParameters<typeof Problem>[0],
    pen: ConstructorParameters<typeof Problem>[1],
    refresh: () => void,
    aim: () => void,
    readonly kind: 'couette' | 'fourier',
  ) {
    super(app, pen, refresh, aim);
    this.name = kind === 'couette' ? 'Couette flow' : 'Heat between plates';
  }
  private get w() {
    return this.kind === 'couette'
      ? { a: { T: 1, U: -0.5 }, b: { T: 1, U: 0.5 } }
      : { a: { T: 1, U: 0 }, b: { T: 1.5, U: 0 } };
  }
  ask(o: PlaneAsk): void {
    const kn = o.tries?.[0] ?? o.Kn ?? 0.5,
      box = o.box ?? 'dsmc',
      again = kn !== this.Kn || !this.sim || !this.job;
    this.tries = o.tries ? { list: o.tries, every: 6.5, k: 0, t: 0 } : null;
    this.show = new Set(o.lines ?? []);
    this.gap = !!o.gap;
    if (!again && box !== this.box) this.app.world.depart(0.9);
    this.box = box;
    this.Kn = kn;
    if (again) this.start();
    this.sync();
  }
  /** Bring the controls into line with the scene. */
  private sync(): void {
    this.cK?.set(String(this.Kn), true);
    this.cB?.set(this.box, true);
    for (const k in this.cL) this.cL[k as Line]!.set(this.show.has(k as Line), true);
    if (this.pu) this.ui();
    this.refresh();
  }
  start(): void {
    this.stop();
    const { a, b } = this.w,
      Kn = this.Kn,
      q = this.app.stage.quality,
      S = slab({
        Kn,
        Uw: 1,
        Tl: a.T * T0,
        Th: b.T * T0,
        N: Math.min(24000, Math.round(q.simulators * 0.45)),
        cells: Math.max(30, Math.ceil(4 / Kn)),
        gas: GAS,
        model: 'HS',
        seed: 3,
        aspect: 1.25,
      });
    this.v0 = S.v0;
    const s = (this.sim = S.sim);
    s.sides.y0.u = [a.U * S.v0, 0, 0];
    s.sides.y1.u = [b.U * S.v0, 0, 0];
    const d = deltaHS(Kn);
    this.ns = nsCouette(d, 0.5, a, b, 'none', 101);
    this.slip = nsCouette(d, 0.5, a, b, 'kinetic', 101);
    startFrom(s, S.v0, nsCouette(d, 0.5, a, b, 'maxwell', 61));
    this.warm = Math.round((2.5 * s.Ly) / S.v0 / s.dt);
    this.tau = s.Ly / S.v0;
    this.md = null;
    this.mdM.fill(0);
    this.mdS = 0;
    this.mdLast = 0;
    this.kin = null;
    this.job = run<Kin>('couetteHS', { delta: d, w0: a, w1: b }, (r) => {
      this.kin = r;
    });
    if (!this.refs.length)
      void json<{ couette: Ref[]; fourier: Ref[] }>('plates-boltzmann.json')
        .then((r) => {
          this.refs = r[this.kind];
          this.refresh();
        })
        .catch(() => undefined);
    if (!this.net)
      void json<Record<string, SurrogateFile>>('plates-network.json')
        .then((r) => {
          this.net = r[this.kind] ?? null;
          this.refresh();
        })
        .catch(() => undefined);
    this.app.world.depart(1.0);
  }
  /** Molecular dynamics of the same gas: argon atoms, dense enough that the gap is many diameters wide, dilute enough for the ideal-gas limit. */
  private atoms(): void {
    const { a, b } = this.w,
      Kn = this.Kn,
      dn = dHS(GAS, T0) * 1e9,
      eta = Math.min(0.01, 0.2251 / (Kn * 40)),
      lam = (0.2251 / eta) * dn,
      L = lam / Kn,
      N = Math.min(6000, Math.max(1200, this.app.stage.quality.molecules)),
      n = eta / dn ** 3,
      W = Math.sqrt(N / (n * L)),
      s0 = Math.sqrt(KB * T0 * 1e21),
      vs = Math.sqrt((2 * KB * T0 * 1e21) / (GAS.m * 1e27)),
      wall = (q: { T: number; U: number }): EdmdWall => ({
        kind: 'diffuse',
        s: s0 * Math.sqrt(q.T),
        u: [q.U * vs, 0, 0],
      }),
      P: EdmdWall = { kind: 'periodic' };
    this.L = L;
    this.vm = vs;
    this.wide = W;
    const md = new Edmd({
      n: N,
      L: [W, L, W],
      walls: [
        [P, P],
        [wall(a), wall(b)],
        [P, P],
      ],
      seed: 11,
    });
    for (let i = 0; i < N; i++) {
      md.m[i] = GAS.m * 1e27;
      md.r[i] = dn / 2;
    }
    md.placeRandom();
    const f = nsCouette(deltaHS(Kn), 0.5, a, b, 'maxwell', 61),
      rnd = this.sim.rng;
    for (let i = 0; i < N; i++) {
      const k = Math.min(60, Math.max(0, Math.round((md.y[i] / L) * 60))),
        c = Math.sqrt(f.T[k] / 2) * vs;
      md.vx[i] = f.u[k] * vs + c * rnd.normal();
      md.vy[i] = c * rnd.normal();
      md.vz[i] = c * rnd.normal();
    }
    md.start();
    this.md = md;
    this.pmd = n * KB * T0 * 1e27;
  }
  stop(): void {
    this.job?.stop();
    this.job = null;
  }
  private ref(): Ref | null {
    return this.refs.find((r) => Math.abs(r.Kn / this.Kn - 1) < 0.02) ?? null;
  }
  badge(): Badge {
    return this.box === 'md'
      ? {
          kind: 'molecule',
          text: `**Each sphere is one argon atom**, drawn larger than it is in proportion to the gap.`,
        }
      : this.box === 'dsmc'
        ? {
            kind: 'simulator',
            text: `**Each sphere is a simulator** that stands for many molecules. The free path is ${fmt(this.Kn, 2)} of the gap.`,
          }
        : {
            kind: 'simulator',
            text: `**Left: atoms, one sphere each. Right: DSMC simulators**, each standing for many. Both boxes show the same flow at Kn = ${fmt(this.Kn, 2)}.`,
          };
  }
  shot(nar: boolean): Shot {
    const two = this.box === 'both';
    return {
      at: [0, this.kind === 'couette' || two ? 0.1 : nar ? -0.6 : -0.3, 0],
      yaw: two ? 0 : 0.14,
      pitch: 0.08,
      w: two ? 15.6 : nar ? 7.2 : 8.6,
      h: this.kind === 'couette' || two ? 7.7 : nar ? 9 : 8.1,
    };
  }
  panel(): HTMLElement[] {
    const c = this.kind === 'couette',
      hand = () => {
        this.tries = null;
        this.sync();
      };
    this.pu = new Plot({
      title: c ? 'Velocity across the gap' : 'Temperature across the gap',
      x: { label: 'Height in the gap, y/L', min: 0, max: 1 },
      y: { label: c ? 'Velocity (u / v₀)' : 'Temperature (T / T₀)' },
      height: 205,
    });
    this.plots = [this.pu];
    const kn = choice({
        label: 'Knudsen number: free path over gap',
        wrap: true,
        options: ['0.1', '0.2', '0.5', '1', '2', '5', '10'].map((k) => ({ id: k, label: k })),
        value: String(this.Kn),
        on: (v) => {
          this.Kn = +v;
          this.start();
          hand();
        },
      }),
      bx = choice<Box>({
        label: 'Particles',
        options: [
          { id: 'md', label: 'Atoms' },
          { id: 'dsmc', label: 'Simulators' },
          { id: 'both', label: 'Both' },
        ],
        value: this.box,
        on: (v) => {
          this.box = v;
          this.app.world.depart(0.9);
          hand();
          this.aim();
        },
      });
    this.cK = kn;
    this.cB = bx;
    this.cL = {};
    const T = (Object.keys(NAMES) as Line[]).map((k) => {
      const t = toggle({
        label: NAMES[k][0],
        value: this.show.has(k),
        color: NAMES[k][1],
        on: (v) => {
          if (v) this.show.add(k);
          else this.show.delete(k);
          hand();
        },
      });
      this.cL[k] = t;
      return t.el;
    });
    return [
      group(null, this.pu.el),
      group(null, kn.el, bx.el),
      group('Compare with', ...T),
      group(
        'Colour',
        c
          ? colorbar(
              THERMAL.gradient(),
              [
                { p: 0, t: 'moves left' },
                { p: 1, t: 'moves right' },
              ],
              'Velocity along the plates',
            )
          : colorbar(
              SPEED.gradient(),
              [
                { p: 0, t: '0' },
                { p: 1 / 2.4, t: 'mean' },
                { p: 1, t: '2.4 × mean' },
              ],
              'Speed',
            ),
      ),
    ];
  }
  rows(): Row[] {
    const r = this.ref(),
      v = this.vals;
    return [
      {
        m: 'md',
        how: this.Kn <= 2 ? 'live' : '',
        note:
          this.Kn > 2
            ? 'not run above Kn = 2: the gap would be thinner than a few dozen atoms, or the box very wide'
            : this.md
              ? `${int(this.md.n)} argon atoms at ${fmt(this.pmd / 101325, 2)} atm in a gap of ${fmt(this.L, 2)} nm`
              : 'runs when the atoms are shown',
        value: v.md,
      },
      { m: 'dsmc', how: 'live', note: `${int(this.sim?.n ?? 0)} simulators`, value: v.dsmc },
      {
        m: 'boltz',
        how: r ? 'precomputed' : '',
        note: r ? 'full nonlinear equation, fast spectral method, this project' : 'no solution stored for this case',
        value: v.boltz,
      },
      { m: 'kin', how: 'live', note: 'Shakhov model, discrete velocities', value: v.kin },
      {
        m: 'ns',
        how: 'analytical',
        note: `compressible, no slip. With ${this.kind === 'couette' ? 'slip' : 'a temperature jump'} at the walls it gives ${v.nss ?? '–'}`,
        value: v.ns,
      },
      {
        m: 'ai',
        how: this.net ? 'live' : '',
        note: this.net
          ? `${int(this.net.parameters)} parameters, trained on the Boltzmann solutions at other Knudsen numbers`
          : 'network not available',
        value: v.ai,
      },
    ];
  }
  frame(dt: number, playing: boolean): void {
    const w = this.app.world,
      t0 = performance.now(),
      wantMd = this.box !== 'dsmc' && this.Kn <= 2;
    if (this.tries && playing && this.warm <= 0 && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      this.Kn = q.list[q.k];
      this.start();
      this.sync();
    }
    if (wantMd && !this.md) this.atoms();
    const s = this.sim;
    if (playing) {
      const target = dt * 0.5 * this.rate;
      let k = Math.max(1, Math.round((target * this.tau) / s.dt));
      if (this.warm > 0) k = 30;
      while (k-- > 0 && performance.now() - t0 < (wantMd ? 6 : 10)) {
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
      }
      if (this.md && wantMd) {
        const T = this.L / this.vm,
          end = this.md.time + target * T,
          t1 = performance.now();
        while (this.md.time < end && performance.now() - t1 < 7) this.md.advance(end, 400);
        if (this.md.time - this.mdLast > 0.07 * T && this.md.time > (this.kind === 'fourier' ? 3 : 1.2) * T) {
          this.mdLast = this.md.time;
          this.measure();
        }
      }
    }
    const two = this.box === 'both',
      X0 = two ? -3.6 : 0,
      X1 = two ? 3.6 : 0,
      c = this.kind === 'couette',
      tc = w.tc,
      cb = cMean(GAS.m, T0),
      // paler behind arrows and curves
      pale = this.box === 'md' && c ? 1 : 0.5,
      paint = (vx: number, v: number, k: number) => {
        if (c) THERMAL.put(0.5 + 0.3 * vx, tc, 4 * k);
        else SPEED.put(v, tc, 4 * k);
        tc[4 * k + 3] = pale;
      };
    let n = 0;
    if (this.md && wantMd) {
      const m = this.md,
        f = H / this.L,
        r = Math.max(0.028, m.r[0] * f),
        t = m.time,
        Wd = this.wide,
        cbm = cb * 1e-3,
        img = Math.min(6, Math.ceil(1.25 / (Wd / this.L))),
        hz = Math.min(0.5 * Wd, 0.5 * this.L);
      for (let q = 0; q < img; q++)
        for (let i = 0; i < m.n && n < 6500; i++) {
          const e = t - m.tl[i];
          let x = m.x[i] + m.vx[i] * e,
            z = m.z[i] + m.vz[i] * e;
          x -= Wd * Math.floor(x / Wd);
          z -= Wd * Math.floor(z / Wd);
          x += (q - img / 2) * Wd;
          z -= Wd / 2;
          if (Math.abs(x) > 0.625 * this.L || Math.abs(z) > hz) continue;
          w.put(n, X0 + x * f, (m.y[i] + m.vy[i] * e - this.L / 2) * f, z * f, r);
          paint(m.vx[i] / this.vm, Math.hypot(m.vx[i], m.vy[i], m.vz[i]) / cbm, n);
          n++;
        }
    }
    if (this.box !== 'md') {
      const show = Math.min(3600, s.n),
        st = s.n / show;
      for (let j = 0; j < show; j++) {
        const i = Math.floor(j * st);
        w.put(n, X1 + (s.x[i] / s.Lx - 0.5) * B, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * H, 0.034);
        paint(s.vx[i] / this.v0, Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, n);
        n++;
      }
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    if (this.box !== 'dsmc') this.draw('a', X0, two, true);
    if (this.box !== 'md') this.draw('b', X1, two, false);
  }
  /** Mean velocity or temperature in band j of n, from the atoms or from the simulators. */
  private mean(j: number, n: number, md: boolean): number {
    let a = 0,
      b = 0,
      v = 0,
      e = 0;
    if (md) {
      const M = this.mdM;
      if (this.mdS < 4) return NaN;
      for (let k = Math.floor((j * NB) / n); k < Math.floor(((j + 1) * NB) / n); k++) {
        a += M[6 * k];
        b += M[6 * k + 1];
        v += M[6 * k + 2];
        e += M[6 * k + 3];
      }
    } else {
      const s = this.sim;
      if (s.samples < 4) return NaN;
      const c0 = Math.floor((j * s.ny) / n),
        c1 = Math.max(c0 + 1, Math.floor(((j + 1) * s.ny) / n));
      for (let c = c0; c < c1; c++) {
        const k = 14 * c;
        a += s.M[k];
        b += s.M[k + 1];
        v += s.M[k + 2];
        e += s.M[k + 4] + s.M[k + 5] + s.M[k + 6];
      }
    }
    if (!a) return NaN;
    const vs = md ? this.vm : this.v0,
      u = b / a;
    return this.kind === 'couette' ? u / vs : ((e / a - u * u - (v / a) ** 2) * 2) / 3 / vs ** 2;
  }
  /** Walls, scales, curves and names of one box. */
  private draw(key: string, X: number, two: boolean, md: boolean): void {
    const { pen } = this,
      h = H / 2,
      z = h,
      c = this.kind === 'couette',
      nar = this.app.narrow,
      hot = hex(C.hot),
      cold = hex(C.cold),
      none = md && this.Kn > 2;
    pen.lines.box(X - B / 2, -h, -h, X + B / 2, h, h, LINE, 0.4, 1);
    pen.lines.box(X - B / 2, h, -h, X + B / 2, h + 0.09, h, c ? INK : hot, 0.9, 1.7, true);
    pen.lines.box(X - B / 2, -h - 0.09, -h, X + B / 2, -h, h, c ? INK : cold, 0.9, 1.7, true);
    // the horizontal scale is the velocity, or the temperature; the vertical one is the height in the gap
    const S = c ? 2.5 : 2.1,
      K = new Chart(pen, [X - S, X + S, -h, h, z], c ? [-0.5, 0.5, 0, 1] : [1, 1.5, 0, 1]),
      y1 = h + 0.36;
    if (c) {
      const v = Math.round((0.5 * Math.sqrt((2 * KB * T0) / GAS.m)) / 10) * 10;
      pen.arrow([X, y1, z], [X + S, y1, z], INK, 1, 2.6);
      pen.arrow([X, -y1, z], [X - S, -y1, z], INK, 1, 2.6);
      pen.text(`${key}p`, two || nar ? 'upper plate' : `upper plate, ${v} m/s`, [X - 0.12, y1, z], '', {
        align: 'r',
      });
      pen.text(`${key}q`, two || nar ? 'lower plate' : `lower plate, ${v} m/s`, [X + 0.12, -y1, z], '', {
        align: 'l',
      });
    } else {
      pen.text(`${key}p`, 'hot plate, 450 K', [X, y1 - 0.02, z], 'warm');
      if (two) pen.text(`${key}q`, 'cold plate, 300 K', [X, -y1 + 0.06, z], 'cool');
      else pen.text(`${key}q`, 'cold plate', [X - B / 2, -y1 + 0.06, z], 'cool', { align: 'l' });
    }
    const top = y1 + (c ? 0.52 : 0.46);
    pen.text(
      `${key}h`,
      none
        ? 'No atoms above Kn = 2'
        : md
          ? two && !nar
            ? '<b>Atoms.</b> Every sphere is one'
            : '<b>Atoms</b>'
          : two
            ? nar
              ? '<b>Simulators</b>'
              : '<b>Simulators.</b> Every sphere stands for many'
            : `Free path: <b>${fmt(this.Kn, 2)}</b> of the gap`,
      [X, top, z],
      'num',
    );
    if (md && !two && !nar) {
      const x = X - B / 2 - 0.28;
      pen.arrow([x, 0, z], [x, h, z], LINE, 0.9, 1.6, 9);
      pen.arrow([x, 0, z], [x, -h, z], LINE, 0.9, 1.6, 9);
      pen.text(`${key}g`, `${fmt(this.L, 2)} nm`, [x, 0, z], 'num', { align: 'r', dx: -8 });
    }
    // what the particles do on average
    const n = 10;
    if (c) {
      pen.dash([X, -h, z], [X, h, z], LINE, 0.55, 1);
      if (!(md && !two))
        for (let j = 0; j < n; j++) {
          const u = this.mean(j, n, md),
            y = (j + 0.5) / n;
          if (Number.isFinite(u)) pen.arrow(K.p(0, y), K.p(u, y), INK, 0.95, 2.2, 9);
        }
    } else {
      const y: number[] = [],
        T: number[] = [];
      for (let j = 0; j < n; j++) {
        y.push((j + 0.5) / n);
        T.push(this.mean(j, n, md));
      }
      K.dots(T, y, INK, 6);
      if (!two) {
        for (const T1 of [1, 1.5]) {
          const wall = T1 > 1 ? 1 : 0;
          pen.dash(K.p(T1, 0), K.p(T1, 1), LINE, 0.45, 1);
          pen.line(K.p(T1 - 0.008, wall), K.p(T1 + 0.008, wall), wall ? hot : cold, 1, 9);
        }
        // the scale of the temperature stands under the box
        const ya = -h - 0.62,
          ax = new Chart(pen, [X - S, X + S, ya, h, z], [300, 450, 0, 1]);
        ax.axis(
          `${key}x`,
          [300, 350, 400, 450].map((v) => [v, `${v} K`]),
          'temperature at each height',
        );
      }
    }
    if (two) return;
    // the answers of the other descriptions
    const r = this.ref(),
      curve: [Line, ArrayLike<number>, ArrayLike<number>, boolean][] = [];
    curve.push(['ns', this.ns.y, c ? this.ns.u : this.ns.T, false]);
    curve.push(['slip', this.slip.y, c ? this.slip.u : this.slip.T, true]);
    if (this.kin) curve.push(['kin', this.kin.y, c ? this.kin.u : this.kin.T, true]);
    if (r) curve.push(['boltz', r.y, c ? r.u : r.T, false]);
    if (this.net) {
      const o = surrogate(this.net, this.Kn, 61);
      curve.push(['ai', o.y, c ? o.u : o.T, false]);
    }
    const place: Record<Line, [number, 'l' | 'r']> = c
      ? { ns: [nar ? 0.7 : 0.86, 'l'], slip: [0.64, 'l'], boltz: [0.13, 'r'], kin: [0.24, 'r'], ai: [0.35, 'r'] }
      : { ns: [0.2, 'r'], slip: [0.5, 'l'], boltz: [0.8, 'r'], kin: [0.68, 'r'], ai: [0.32, 'l'] };
    for (const [k, y, v, dash] of curve) {
      if (!this.show.has(k)) continue;
      K.curve(v, y, NAMES[k][1], k === 'ai' ? 2 : dash ? 2.2 : 3, { dash });
      const [at, align] = place[k];
      pen.text(
        `${key}n${k}`,
        ink(NAMES[k][1], nar ? NAMES[k][2].replace(' equation', '') : NAMES[k][2]),
        K.p(lerp(y, v, at), at),
        'bk',
        {
          align,
          dx: align === 'l' ? 9 : -9,
        },
      );
    }
    if (this.gap && r) {
      const v = c ? r.u : r.T,
        m = v[v.length - 1],
        W = c ? 0.5 : 1.5,
        a: P3 = [K.X(m), h - 0.13, z],
        b: P3 = [K.X(W), h - 0.13, z];
      if (b[0] - a[0] > 0.3) {
        pen.arrow([(a[0] + b[0]) / 2, a[1], z], a, hot, 1, 1.8, 8);
        pen.arrow([(a[0] + b[0]) / 2, a[1], z], b, hot, 1, 1.8, 8);
        pen.text(`${key}gap`, c ? 'slip' : 'jump', [(a[0] + b[0]) / 2, a[1], z], 'warm bk', { dy: 17 });
      }
    }
  }
  private measure(): void {
    const m = this.md!,
      t = m.time,
      M = this.mdM;
    for (let i = 0; i < m.n; i++) {
      const y = m.y[i] + m.vy[i] * (t - m.tl[i]),
        j = Math.min(NB - 1, Math.max(0, Math.floor((y / this.L) * NB))) * 6;
      M[j]++;
      M[j + 1] += m.vx[i];
      M[j + 2] += m.vy[i];
      M[j + 3] += m.vx[i] ** 2 + m.vy[i] ** 2 + m.vz[i] ** 2;
      M[j + 4] += m.vx[i] * m.vy[i];
      M[j + 5] += (m.vx[i] ** 2 + m.vy[i] ** 2 + m.vz[i] ** 2) * m.vy[i];
    }
    this.mdS++;
  }
  ui(): void {
    if (!this.sim) return;
    const c = this.kind === 'couette',
      S: Series[] = [],
      on = this.show,
      s = this.sim,
      v0 = this.v0,
      r = this.ref(),
      V = this.vals;
    for (const k in V) delete V[k];
    const val = (p: number) => fmt(Math.abs(p), 3);
    const N = this.ns;
    if (on.has('ns'))
      S.push({
        id: 'ns',
        name: METHOD.ns.name,
        mark: 'line',
        color: C.ns,
        x: N.y,
        y: c ? N.u : N.T,
        source: 'analytical',
      });
    V.ns = val(c ? N.pxy : N.qy[50]);
    const Z = this.slip;
    if (on.has('slip'))
      S.push({
        id: 'nss',
        name: `${METHOD.ns.name} with slip`,
        mark: 'line',
        color: C.ns,
        width: 1.3,
        dash: [4, 3],
        x: Z.y,
        y: c ? Z.u : Z.T,
        source: 'analytical',
      });
    V.nss = val(c ? Z.pxy : Z.qy[50]);
    if (this.kin) {
      if (on.has('kin'))
        S.push({
          id: 'kin',
          name: METHOD.kin.name,
          mark: 'line',
          dash: [6, 4],
          color: C.boltz,
          x: this.kin.y,
          y: c ? this.kin.u : this.kin.T,
          source: 'live',
        });
      V.kin = val(c ? this.kin.pxy[40] : this.kin.qy[40]);
    }
    if (r) {
      if (on.has('boltz'))
        S.push({
          id: 'b',
          name: METHOD.boltz.name,
          mark: 'line',
          color: C.boltz,
          x: r.y,
          y: c ? r.u : r.T,
          source: 'precomputed',
        });
      const m = r.y.length >> 1;
      V.boltz = val(c ? r.pxy[m] : r.qy[m]);
    }
    if (this.net) {
      const o = surrogate(this.net, this.Kn, 61);
      if (on.has('ai'))
        S.push({
          id: 'ai',
          name: METHOD.ai.name,
          mark: 'line',
          dash: [2, 4],
          width: 2.6,
          color: C.ai,
          x: o.y,
          y: c ? o.u : o.T,
          source: 'live',
        });
      V.ai = val(o.flux);
    }
    if (this.mdS > 3) {
      const x: number[] = [],
        y: number[] = [],
        M = this.mdM;
      let p = 0,
        n = 0,
        q = 0;
      for (let j = 0; j < NB; j++) {
        const k = j * 6,
          a = M[k];
        if (!a) continue;
        const u = M[k + 1] / a;
        x.push((j + 0.5) / NB);
        y.push(this.mean(j, NB, true));
        n += a;
        p += M[k + 4] - u * M[k + 2];
        q += 0.5 * (M[k + 5] - 2 * u * M[k + 4] + u * u * M[k + 2]);
      }
      S.push({ id: 'md', name: METHOD.md.name, mark: 'dots', size: 6, color: C.md, x, y, source: 'live' });
      V.md = val(c ? p / n / this.vm ** 2 : q / n / this.vm ** 3);
    }
    if (s.samples > 3) {
      const k = Math.min(s.ny, 26),
        x = Array.from(
          { length: k },
          (_, j) => (Math.floor((j * s.ny) / k) + Math.floor(((j + 1) * s.ny) / k)) / 2 / s.ny,
        ),
        y = x.map((_, j) => this.mean(j, k, false));
      let p = 0,
        q = 0;
      for (let z = 0; z < s.ny; z++) {
        const F = s.field(z);
        p += F.sxy;
        q += F.qy;
      }
      const rho = N0 * GAS.m;
      if (this.box !== 'md')
        S.push({ id: 'd', name: METHOD.dsmc.name, mark: 'dots', size: 6, color: C.dsmc, x, y, source: 'live' });
      V.dsmc = val(c ? p / s.ny / rho / v0 ** 2 : q / s.ny / rho / v0 ** 3);
    }
    this.pu.set(S);
  }
  region(): Region | null {
    const h = H / 2,
      b = B / 2,
      X = this.box === 'both' ? 3.6 : 0;
    return {
      min: [-X - b, -h, -h],
      max: [X + b, h, h],
      n: [1, 6, 1],
      boxes: X
        ? [
            { min: [-X - b, -h, -h], max: [-X + b, h, h] },
            { min: [X - b, -h, -h], max: [X + b, h, h] },
          ]
        : undefined,
      pull: 'Pull the layers apart',
    };
  }
  quantity(): string {
    return this.kind === 'couette'
      ? `Friction ${tex('|P_{xy}|/\\rho_0v_0^2')}`
      : `Heat flux ${tex('|q_y|/\\rho_0v_0^3')}`;
  }
  clock(): string {
    return this.warm > 0 ? 'settling' : `${fmt((this.sim.samples * this.sim.dt) / this.tau, 3)} L/v₀`;
  }
  parameters() {
    return {
      flow: this.kind,
      Kn_hard_sphere: this.Kn,
      wall_velocity: this.kind === 'couette' ? '-0.5 and +0.5 sqrt(2RT0)' : 0,
      wall_temperature: this.kind === 'couette' ? 'T0' : 'T0 and 1.5 T0',
      molecular_model: 'hard spheres',
      DSMC_samples: this.sim.samples,
      MD_samples: this.mdS,
    };
  }
}

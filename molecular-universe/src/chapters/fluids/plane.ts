/** Couette flow and heat transfer between plates, by six methods at once. */
import { Problem, METHOD, INK, LINE, lerp, json, type Row } from './problem';
import type { Badge, Level, Region } from '../../app/chapter';
import { choice, group, para, readout, type Readout } from '../../ui/controls';
import { Plot, type Series } from '../../ui/plot';
import { fmt, int } from '../../ui/dom';
import { tex } from '../../ui/tex';
import { C, SPEED, hex } from '../../engine/colors';
import { Edmd, type EdmdWall } from '../../physics/edmd';
import type { Dsmc } from '../../physics/dsmc';
import { GASES, cMean, dHS } from '../../physics/gases';
import { KB } from '../../physics/constants';
import { nsCouette, type NsCouette } from '../../physics/ns';
import { startFrom, slab, N0, T0 } from '../../solvers/cases';
import { run, type Job } from '../../solvers/run';
import { surrogate, type SurrogateFile } from '../../physics/surrogate';

const GAS = GASES.Ar,
  NB = 20;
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

/** Couette flow and heat conduction between two plates, by every method at once. Hard spheres throughout. */
export class PlaneProblem extends Problem {
  readonly name: string;
  readonly text: Record<Level, string>;
  private Kn = 0.5;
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
  private R: Record<string, Readout> = {};
  private vals: Partial<Record<string, string>> = {};
  private vm = 1;
  private wide = 1;
  private tau = 0;
  private note!: HTMLElement;
  constructor(
    app: ConstructorParameters<typeof Problem>[0],
    refresh: () => void,
    readonly kind: 'couette' | 'fourier',
  ) {
    super(app, refresh);
    const c = kind === 'couette';
    this.name = c ? 'Couette flow' : 'Heat between plates';
    this.text = c
      ? {
          1: 'Gas between two plates that slide in opposite directions. The gas drags on the plates. How strongly, and how fast does it move in between? Each method gives its own answer, and here you see them side by side.',
          2: 'Plane Couette flow, plates at $\\mp\\tfrac12\\sqrt{2RT_0}$. Molecular dynamics and DSMC run live. Compare their averages with the Boltzmann equation, and see where Navier–Stokes leaves the others.',
          3: 'Hard spheres with fully diffuse walls. The Boltzmann curve comes from a deterministic solution of the full nonlinear equation by a fast spectral method. The kinetic model is Shakhov’s with $\\mathrm{Pr}=2/3$. Molecular dynamics contains no assumption of molecular chaos.',
        }
      : {
          1: 'Gas between a cold and a hot plate. Heat flows through it, carried by single molecules. In a thin gas they fly straight across, and the gas in the middle hardly shows a gradient.',
          2: 'One-dimensional heat conduction, plates at $T_0$ and $1.5\\,T_0$. Beside each plate the temperature jumps. The jump grows with the Knudsen number until the gas has nearly one temperature.',
          3: 'In the free-molecular limit the gas is a superposition of two half-Maxwellians and $T\\to\\sqrt{T_cT_h}$. Fourier’s law loses its meaning long before.',
        };
  }
  private get w() {
    return this.kind === 'couette'
      ? { a: { T: 1, U: -0.5 }, b: { T: 1, U: 0.5 } }
      : { a: { T: 1, U: 0 }, b: { T: 1.5, U: 0 } };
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
    const f = nsCouette(d, 0.5, a, b, 'maxwell', 61),
      rnd = s.rng,
      put = (y: number, th: number, v: Float64Array[], i: number, sc: number) => {
        const k = Math.min(60, Math.max(0, Math.round(y * 60))),
          c = Math.sqrt(f.T[k] / 2) * sc * th;
        v[0][i] = f.u[k] * sc + c * rnd.normal();
        v[1][i] = c * rnd.normal();
        v[2][i] = c * rnd.normal();
      };
    startFrom(s, S.v0, f);
    this.warm = Math.round((2.5 * s.Ly) / S.v0 / s.dt);
    this.tau = s.Ly / S.v0;
    // molecular dynamics of the same gas: argon spheres, dense enough that the gap is many diameters wide, dilute enough for the ideal-gas limit
    this.md = null;
    this.mdM.fill(0);
    this.mdS = 0;
    this.mdLast = 0;
    if (Kn <= 2) {
      const dn = dHS(GAS, T0) * 1e9,
        eta = Math.min(0.01, 0.2251 / (Kn * 40)),
        lam = (0.2251 / eta) * dn,
        L = lam / Kn,
        N = Math.min(6000, Math.max(1200, q.molecules)),
        n = eta / dn ** 3,
        W = Math.sqrt(N / (n * L)),
        s0 = Math.sqrt(KB * T0 * 1e21),
        vs = Math.sqrt((2 * KB * T0 * 1e21) / (GAS.m * 1e27)),
        wall = (q2: { T: number; U: number }): EdmdWall => ({
          kind: 'diffuse',
          s: s0 * Math.sqrt(q2.T),
          u: [q2.U * vs, 0, 0],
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
      for (let i = 0; i < N; i++) put(md.y[i] / L, 1, [md.vx, md.vy, md.vz], i, vs);
      md.start();
      this.md = md;
      this.pmd = n * KB * T0 * 1e27;
    }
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
  private pmd = 0;
  stop(): void {
    this.job?.stop();
    this.job = null;
  }
  private ref(): Ref | null {
    return this.refs.find((r) => Math.abs(r.Kn / this.Kn - 1) < 0.02) ?? null;
  }
  badge(): Badge {
    return {
      kind: 'simulator',
      text: `**Left: molecules, one sphere each. Right: DSMC simulators**, each standing for many. Both boxes show the same flow at Kn = ${fmt(this.Kn, 2)}.`,
    };
  }
  pose(nar: boolean) {
    return { target: [0, 0.35, 0] as [number, number, number], yaw: 0, pitch: 0.12, dist: nar ? 32 : 17.5 };
  }
  panel(): HTMLElement[] {
    const c = this.kind === 'couette';
    this.pu = new Plot({
      title: c ? 'Velocity across the gap' : 'Temperature across the gap',
      x: { label: 'Position y/L', min: 0, max: 1 },
      y: { label: c ? 'u / v₀' : 'T / T₀' },
      height: 210,
    });
    this.plots = [this.pu];
    this.note = para('', 'hint');
    this.R = {};
    return [
      group(
        null,
        choice({
          label: 'Knudsen number',
          wrap: true,
          options: ['0.1', '0.2', '0.5', '1', '2', '5', '10'].map((k) => ({ id: k, label: k })),
          value: String(this.Kn),
          on: (v) => {
            this.Kn = +v;
            this.start();
            this.refresh();
          },
        }).el,
      ),
      group(null, this.pu.el, this.note),
    ];
  }
  rows(): Row[] {
    const r = this.ref(),
      v = this.vals;
    return [
      {
        m: 'md',
        how: this.md ? 'live' : '',
        note: this.md
          ? `${int(this.md.n)} argon atoms at ${fmt(this.pmd / 101325, 2)} atm in a gap of ${fmt(this.L, 2)} nm`
          : 'not run above Kn = 2: the gap would be thinner than a few dozen atoms, or the box very wide',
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
    const s = this.sim,
      w = this.app.world,
      t0 = performance.now();
    if (playing) {
      const target = dt * 0.5 * this.rate;
      let k = Math.max(1, Math.round((target * this.tau) / s.dt));
      if (this.warm > 0) k = 30;
      while (k-- > 0 && performance.now() - t0 < 6) {
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
      }
      if (this.md) {
        const T = this.L / this.vm,
          end = this.md.time + target * T,
          t1 = performance.now();
        while (this.md.time < end && performance.now() - t1 < 7) this.md.advance(end, 400);
        if (this.md.time - this.mdLast > 0.07 * T && this.md.time > (this.kind === 'fourier' ? 5 : 2.5) * T) {
          this.mdLast = this.md.time;
          this.measure();
        }
      }
    }
    const H = 4.6,
      B = 1.25 * H,
      X0 = -3.55,
      X1 = 3.55,
      tc = w.tc;
    let n = 0;
    const cb = cMean(GAS.m, T0);
    if (this.md) {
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
          SPEED.put(Math.hypot(m.vx[i], m.vy[i], m.vz[i]) / cbm, tc, 4 * n);
          tc[4 * n + 3] = 1;
          n++;
        }
    }
    const show = Math.min(3600, s.n),
      st = s.n / show;
    for (let j = 0; j < show; j++) {
      const i = Math.floor(j * st);
      w.put(n, X1 + (s.x[i] / s.Lx - 0.5) * B, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * H, 0.034);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, tc, 4 * n);
      tc[4 * n + 3] = 1;
      n++;
    }
    w.commit(dt, n);
    w.lines.clear();
    w.over.clear();
    const h = H / 2;
    for (const X of [X0, X1]) {
      w.lines.box(X - B / 2, -h, -h, X + B / 2, h, h, LINE, 0.45, 1);
      const hot = hex(C.hot),
        cold = hex(C.cold),
        four = this.kind === 'fourier';
      w.lines.box(X - B / 2, h, -h, X + B / 2, h + 0.09, h, four ? hot : INK, 0.9, 1.7, true);
      w.lines.box(X - B / 2, -h - 0.09, -h, X + B / 2, -h, h, four ? cold : INK, 0.9, 1.7, true);
    }
    if (this.kind === 'couette') {
      const y = h + 0.34,
        a = (X: number, yy: number, d: number) => {
          w.over.add(X - d * 0.7, yy, h, X + d * 0.7, yy, h, INK, 1, 1, 2.2);
          w.over.add(X + d * 0.7, yy, h, X + d * 0.5, yy + 0.11, h, INK, 1, 1, 2.2);
          w.over.add(X + d * 0.7, yy, h, X + d * 0.5, yy - 0.11, h, INK, 1, 1, 2.2);
        };
      for (const X of [X0, X1]) {
        a(X, y, 1);
        a(X, -y, -1);
      }
    }
    const arrows = (X: number, u: (j: number) => number, on: boolean) => {
      if (on && this.kind === 'couette')
        for (let j = 0; j < NB; j++) {
          const y = ((j + 0.5) / NB - 0.5) * H,
            U = u(j) * 3.6;
          w.over.add(X, y, h, X + U, y, h, INK, 0.95, 0.95, 2);
        }
    };
    arrows(X0, (j) => (this.mdM[j * 6] ? this.mdM[j * 6 + 1] / this.mdM[j * 6] / this.vm : 0), this.mdS > 3);
    arrows(
      X1,
      (j) => {
        const c0 = Math.floor((j * s.ny) / NB),
          c1 = Math.max(c0 + 1, Math.floor(((j + 1) * s.ny) / NB));
        let a = 0,
          b = 0;
        for (let c = c0; c < c1; c++) {
          a += s.M[14 * c];
          b += s.M[14 * c + 1];
        }
        return a ? b / a / this.v0 : 0;
      },
      s.samples > 3,
    );
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tag('a', this.md ? 'Molecular dynamics' : 'No molecular dynamics at this Knudsen number', X0, h + 0.95, 0);
    this.tag('b', 'DSMC', X1, h + 0.95, 0);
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
    const c = this.kind === 'couette',
      S: Series[] = [],
      s = this.sim,
      v0 = this.v0,
      r = this.ref(),
      V = this.vals;
    for (const k in V) delete V[k];
    const val = (p: number) => fmt(Math.abs(p), 3);
    const N = this.ns;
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
        const u = M[k + 1] / a,
          v = M[k + 2] / a,
          e = M[k + 3] / a,
          T = ((e - u * u - v * v) * 2) / 3 / this.vm ** 2;
        x.push((j + 0.5) / NB);
        y.push(c ? u / this.vm : T);
        n += a;
        p += M[k + 4] - u * M[k + 2];
        q += 0.5 * (M[k + 5] - 2 * u * M[k + 4] + u * u * M[k + 2]);
      }
      S.push({ id: 'md', name: METHOD.md.name, mark: 'dots', size: 6, color: C.md, x, y, source: 'live' });
      V.md = val(c ? p / n / this.vm ** 2 : q / n / this.vm ** 3);
    }
    if (s.samples > 3) {
      const x: number[] = [],
        y: number[] = [],
        k = Math.min(s.ny, 26);
      let p = 0,
        q = 0;
      for (let j = 0; j < k; j++) {
        const c0 = Math.floor((j * s.ny) / k),
          c1 = Math.floor(((j + 1) * s.ny) / k);
        let a = 0,
          b = 0,
          e = 0,
          v = 0;
        for (let z = c0; z < c1; z++) {
          const m = 14 * z;
          a += s.M[m];
          b += s.M[m + 1];
          v += s.M[m + 2];
          e += s.M[m + 4] + s.M[m + 5] + s.M[m + 6];
        }
        if (!a) continue;
        const u = b / a;
        x.push((c0 + c1) / 2 / s.ny);
        y.push(c ? u / v0 : ((e / a - u * u - (v / a) ** 2) * 2) / 3 / v0 ** 2);
      }
      for (let z = 0; z < s.ny; z++) {
        const F = s.field(z);
        p += F.sxy;
        q += F.qy;
      }
      S.push({ id: 'd', name: METHOD.dsmc.name, mark: 'dots', size: 6, color: C.dsmc, x, y, source: 'live' });
      const rho = N0 * GAS.m;
      V.dsmc = val(c ? p / s.ny / rho / v0 ** 2 : q / s.ny / rho / v0 ** 3);
    }
    this.pu.set(S);
    void lerp;
  }
  region(): Region | null {
    const h = 2.3,
      b = (1.25 * 4.6) / 2,
      X = 3.55;
    return {
      min: [-X - b, -h, -h],
      max: [X + b, h, h],
      n: [1, 6, 1],
      boxes: [
        { min: [-X - b, -h, -h], max: [-X + b, h, h] },
        { min: [X - b, -h, -h], max: [X + b, h, h] },
      ],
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

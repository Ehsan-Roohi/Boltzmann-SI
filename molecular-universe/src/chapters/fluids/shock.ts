/** Normal shock wave: live DSMC, Navier–Stokes, and published deterministic profiles. */
import { Problem, METHOD, INK, LINE, lerp, json, type Row } from './problem';
import type { Badge, Level, Region } from '../../app/chapter';
import { choice, colorbar, group } from '../../ui/controls';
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
  HALF = 15;

/** Plane shock wave of hard spheres: live DSMC against the published deterministic and learned solutions. */
export class ShockProblem extends Problem {
  readonly name = 'Shock wave';
  readonly text: Record<Level, string> = {
    1: 'Supersonic gas comes in from the left, cold and orderly. Within a few mean free paths it is slowed down, compressed and heated. A shock is not a surface. It is a crowd of collisions, and this is its inside.',
    2: 'In the middle of the shock two populations coexist: fast molecules that have not yet collided and slow, hot ones that have. The landscape below shows it. It is $f(x,v_x)$, and it has two ridges.',
    3: 'Lengths are in upstream mean free paths, and the origin is where the density is halfway. Navier–Stokes makes the shock too thin above a Mach number of about two, because it assumes a distribution close to a Maxwellian. The published curves are from the Boltzmann-SI benchmark for hard spheres.',
  };
  private M = 5;
  private s!: ShockCase;
  private warm = 0;
  private ns: ShockProfile | null = null;
  private pub: ShockFile | null = null;
  private q: Q = 'T';
  private pp!: Plot;
  private hf: HeightField | null = null;
  private F = new Float64Array(96 * 44);
  private W = 0;
  private V: Partial<Record<string, string>> = {};
  private cen = 0;
  start(): void {
    const q = this.app.stage.quality;
    this.s = new ShockCase(
      this.M,
      Math.min(36000, Math.round(q.simulators * 0.7)),
      22,
      1 + Math.floor(Math.random() * 1e6),
    );
    this.warm = 700;
    this.ns = nsShock(this.M, 0.5);
    this.F.fill(0);
    this.W = 0;
    if (!this.hf || !this.hf.mesh.parent) {
      this.hf = new HeightField(96, 44, 2 * HALF * SC, 4.6, { lines: 4 });
      this.hf.mesh.position.set(0, -3.1, 0);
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
  pose(nar: boolean) {
    return {
      target: [0, nar ? -1.1 : -0.55, 0] as [number, number, number],
      yaw: 0.0,
      pitch: 0.42,
      dist: nar ? 34 : 19,
    };
  }
  panel(): HTMLElement[] {
    this.pp = new Plot({
      title: '',
      x: { label: 'Distance (upstream mean free paths)', min: -9, max: 9 },
      y: { label: '' },
      height: 215,
    });
    this.plots = [this.pp];
    return [
      group(
        null,
        choice({
          label: 'Mach number',
          wrap: true,
          options: ['2', '3', '5', '8', '10'].map((k) => ({ id: k, label: k })),
          value: String(this.M),
          on: (v) => {
            this.M = +v;
            this.start();
            this.refresh();
          },
        }).el,
        choice<Q>({
          label: 'Show',
          wrap: true,
          options: (['rho', 'u', 'T', 'sigma', 'q'] as Q[]).map((k) => ({ id: k, label: NAME[k] })),
          value: this.q,
          on: (v) => {
            this.q = v;
            this.ui();
          },
        }).el,
        this.pp.el,
      ),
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
            { p: 0, t: '0' },
            { p: 1, t: 'most' },
          ],
          'Distribution f(x, vx)',
        ),
      ),
    ];
  }
  private det(): string | null {
    const c = this.pub?.cases[String(this.M)];
    return c ? (['fsm', 'dgfs', 'proj'].find((k) => c[k]) ?? null) : null;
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
    const L = HALF * SC;
    return { min: [-L, -0.5, -1.6], max: [L, 2.7, 1.6], n: [10, 1, 1], pull: 'Pull the slabs apart' };
  }
  quantity(): string {
    return `Density thickness ${tex('\\delta/\\lambda_1')}`;
  }
  frame(dt: number, playing: boolean): void {
    const s = this.s,
      S = s.sim,
      w = this.app.world,
      t0 = performance.now();
    if (playing) {
      let k = this.warm > 0 ? 40 : Math.max(1, Math.round(3 * this.rate));
      while (k-- > 0 && performance.now() - t0 < 11) {
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
      }
    }
    const c = s.center();
    this.cen = c;
    const lam = s.lambda,
      cb = Math.sqrt((8 / Math.PI) * (s.s.T2 / 2)) * s.v0,
      n = Math.min(5200, S.n),
      st = S.n / n,
      u1 = s.s.u1 * s.v0,
      u2 = s.s.u2 * s.v0,
      tc = w.tc;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const i = Math.floor(j * st),
        X = (S.x[i] - c) / lam;
      if (Math.abs(X) > HALF) continue;
      w.put(m, X * SC, (S.y[i] / S.Ly - 0.5) * 3.2 + 1.1, (S.z[i] / S.Lz - 0.5) * 3.2, 0.036);
      const u = u1 + (u2 - u1) / (1 + Math.exp(-X * 1.6));
      SPEED.put((1.15 * Math.hypot(S.vx[i] - u, S.vy[i], S.vz[i])) / cb, tc, 4 * m);
      tc[4 * m + 3] = 1;
      m++;
    }
    w.commit(dt, m);
    if (playing && this.hf) {
      const F = this.F,
        dec = this.warm > 0 ? 0.9 : Math.max(0, 1 - dt / 4);
      for (let k = 0; k < F.length; k++) F[k] *= dec;
      this.W = this.W * dec + 1;
      for (let i = 0; i < S.n; i++) {
        const a = Math.floor((((S.x[i] - c) / lam + HALF) / (2 * HALF)) * 96),
          b = Math.floor(((S.vx[i] - s.vMin) / (s.vMax - s.vMin)) * 44);
        if (a >= 0 && a < 96 && b >= 0 && b < 44) F[b * 96 + a]++;
      }
      let mx = 0;
      for (let a = 0; a < 96; a++) for (let b = 0; b < 44; b++) mx = Math.max(mx, F[b * 96 + a]);
      const col = new Float32Array(3);
      for (let b = 0; b < 44; b++)
        for (let a = 0; a < 96; a++) {
          let q = 0,
            ww = 0;
          for (let y = -1; y <= 1; y++)
            for (let x = -1; x <= 1; x++) {
              const A = a + x,
                B = b + y;
              if (A < 0 || A >= 96 || B < 0 || B >= 44) continue;
              const z = x && y ? 1 : x || y ? 2 : 4;
              q += z * F[B * 96 + A];
              ww += z;
            }
          const v = q / ww / Math.max(1e-9, mx);
          DENSITY.put(Math.pow(v, 0.6), col, 0);
          this.hf.set(b * 96 + a, 2.1 * v, col);
        }
      this.hf.commit();
    }
    w.lines.clear();
    w.over.clear();
    const L = HALF * SC;
    w.lines.box(-L, -0.5, -1.6, L, 2.7, 1.6, LINE, 0.45, 1);
    w.lines.add(-L, -3.1, 2.45, L, -3.1, 2.45, INK, 0.6, 0.6, 1.2);
    for (let k = -10; k <= 10; k += 5) {
      w.lines.add(k * SC, -3.1, 2.45, k * SC, -3.1, 2.62, INK, 0.7, 0.7, 1.2);
      this.tag(`x${k}`, String(k).replace('-', '−'), k * SC, -3.35, 2.7, 'dim');
    }
    const ax = -L - 0.45;
    w.over.add(ax - 0.9, 1.1, 0, ax, 1.1, 0, INK, 1, 1, 2.4);
    w.over.add(ax, 1.1, 0, ax - 0.26, 1.24, 0, INK, 1, 1, 2.4);
    w.over.add(ax, 1.1, 0, ax - 0.26, 0.96, 0, INK, 1, 1, 2.4);
    this.tag('lam', tex('x/\\lambda_1'), L + 0.1, -3.35, 2.7, 'dim');
    this.tag('v', tex('v_x'), -L - 0.3, -2.95, -0.9, 'dim');
    this.tag('up', `Mach ${this.M}`, -L + 0.9, 3.15, 0);
    this.tag('dn', `Mach ${s.s.M2.toFixed(2)}, ${fmt(s.s.T2, 3)} times hotter`, L - 1.6, 3.15, 0);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    void hex;
  }
  ui(): void {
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
          R = X.map((x) => 0.5 * (lerp(p.x, p.rho, x - 0.2) + lerp(p.x, p.rho, x + 0.2)));
        V.dsmc = fmt((densityThickness(X, R) * (st.r2 - 1)) / (R[n - 1] - R[0]), 2);
      }
    }
    this.pp.o.title = NAME[q];
    this.pp.el.querySelector('figcaption')!.textContent = NAME[q];
    this.pp.o.y.label = { rho: 'ρ / ρ₁', u: 'u / u₁', T: 'T / T₁', sigma: 'σ / ρ₁u₁²', q: 'q / ρ₁u₁³' }[q];
    this.pp.set(S);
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

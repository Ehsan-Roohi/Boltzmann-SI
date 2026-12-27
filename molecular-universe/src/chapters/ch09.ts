/** Chapter 9. How DSMC works: nine operations one at a time, then a solver whose cells and steps can be spoiled. */
import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { C, SPEED, THERMAL, hex } from '../engine/colors';
import { SHARED, pulledBy } from '../engine/cloud';
import {
  button,
  buttons,
  choice,
  colorbar,
  group,
  para,
  readout,
  slider,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot } from '../ui/plot';
import { clear, fmt, h, int } from '../ui/dom';
import { rich, tex } from '../ui/tex';
import { Dsmc, type PairTrace, type Scheme } from '../physics/dsmc';
import type { CollisionModel } from '../physics/scattering';
import { GASES, cMean } from '../physics/gases';
import { KB } from '../physics/constants';
import { SLIP } from '../physics/ns';
import { deltaFromKn } from '../physics/dvm1d';
import { lambdaOf, N0, slab, T0 } from '../solvers/cases';
import type { LabelHandle } from '../engine/stage';
import FINE from '../data/couette-fine.json';

type Fine = { pxy: number; pxy_standard_error: number; profile: { y: number[]; u: number[]; T: number[] } };
const UW = FINE.Uw,
  fine = (m: CollisionModel) => (FINE.models as unknown as Record<CollisionModel, Fine>)[m];

const TILE = new THREE.Vector3();
const NX = 8,
  NY = 5,
  S = 1.36; // cells of the step-by-step view and the size of one cell in the scene
const NAMES = [
  'Initialization',
  'Movement',
  'Boundaries',
  'Indexing',
  'Candidate pairs',
  'Acceptance',
  'Scattering',
  'Sampling',
  'Averaging',
];
const SAY: [string, string, string][] = [
  [
    'A few hundred particles are placed at random. Each one stands for an enormous number of real molecules.',
    'Positions are uniform, velocities are drawn from a Maxwellian. Each simulator represents $F_N=nV/N$ molecules.',
    'Nothing in the method depends on $F_N$ itself. It enters only through the statistical error and through the collision probability, so that $N$ simulators collide at the rate of $F_NN$ molecules.',
  ],
  [
    'Every particle flies in a straight line for one short time step. Collisions are ignored meanwhile.',
    '$\\mathbf x\\leftarrow\\mathbf x+\\mathbf v\\,\\Delta t$. Flight and collisions are done one after the other. This splitting is allowed when $\\Delta t$ is well below the mean time between collisions.',
    'This is the left side of the Boltzmann equation, solved exactly along characteristics. Splitting it from the collision step leaves an error of second order in $\\Delta t$ in the transport coefficients.',
  ],
  [
    'Those that reached a wall bounce off it. Here the walls are rough and give the particle a new velocity with the temperature of the wall. The upper wall is hot and slides.',
    'The flight is cut at the wall, a new velocity is drawn from the wall model, and the rest of the time step is flown with it.',
    'Fully diffuse reflection here. Momentum and energy exchanged with the wall are recorded; they give drag and heat flux without any velocity gradient.',
  ],
  [
    'The space is divided into cells. Each particle is entered in the list of its cell, because it may only collide with a neighbour.',
    'Sorting the particles by cell costs a time proportional to $N$. This is why the method is so much cheaper than molecular dynamics, which must look for the next encounter of each pair.',
    'Cells select partners. They must be smaller than the mean free path, otherwise momentum and energy hop too far in one collision. Pairs are chosen regardless of their distance within the cell.',
  ],
  [
    'In each cell some pairs are picked at random. It does not matter whether they are really about to hit each other.',
    'Testing every pair would cost $N_c^2$. The **no-time-counter** scheme picks only as many candidates as could collide at most: $$\\tfrac12N_c(N_c-1)\\,F_N\\,(\\sigma_Tc_r)_{\\max}\\Delta t/V_c$$',
    'NTC: a fixed number of candidates with the remainder carried over. The majorant frequency scheme draws exponential waiting times and gives a Poisson number of trials. Simplified Bernoulli trials (Stefanov 2011) test each particle once against a random later member of the list and avoid repeated collisions, which helps when $N_c$ is very small. Roohi and Stefanov (2016) review these schemes.',
  ],
  [
    'Fast pairs meet more often than slow ones. So each pair is accepted with a probability that depends on its relative speed. The rest is dismissed.',
    'A candidate collides with probability $\\sigma_Tc_r/(\\sigma_Tc_r)_{\\max}$, compared with a random number.',
    'Acceptance–rejection reproduces the kernel $\\sigma_Tc_r$ of the collision integral. The mean number of collisions is independent of the majorant, which only sets the cost.',
  ],
  [
    'Accepted pairs get new directions at random. Their total momentum and energy stay exactly the same.',
    'The relative velocity keeps its length and gets a new random direction. The velocity of the centre of mass does not change, so momentum and energy are conserved in each collision.',
    'VHS scatters isotropically in the centre-of-mass frame. Positions are untouched. Angular momentum is therefore not conserved in a single collision, only on average as cells shrink.',
  ],
  [
    'Now the particles in each cell are counted and their velocities added up. One picture alone is very noisy.',
    'Density, velocity, temperature, stress and heat flux are moments of the particles in the cell, as in the previous chapters.',
    'With $N_c\\approx10$ the temperature of one sample has a relative error of $\\sqrt{2/(3N_c)}\\approx26\\,\\%$. Low-speed flows are worse: the noise in the mean velocity is of the order of the thermal speed divided by $\\sqrt{N_c}$.',
  ],
  [
    'The whole cycle is repeated thousands of times. In a steady flow the averages settle, slowly: four times the work halves the noise.',
    'The statistical error falls as $1/\\sqrt{N_cM}$ for $M$ independent samples. Consecutive steps are correlated, so the gain per step is smaller at first.',
    'In an unsteady flow time averages are not available, and ensembles of runs replace them. Variance reduction, or a learned surrogate, attacks the same bottleneck.',
  ],
];

/** Chapter 9: one DSMC time step taken apart, and the method at work with its errors in view. */
export class DsmcChapter extends Chapter {
  readonly id = 'dsmc';
  readonly title = 'How DSMC works';
  readonly short = 'DSMC';
  readonly blurb =
    'The direct simulation Monte Carlo method, one operation at a time, and then as a working solver with adjustable errors.';
  readonly story: Record<Level, string> = {
    1: `A thimble of air holds more molecules than anyone can ever compute. Graeme Bird’s idea of 1963 was to follow a small crowd of representatives and to let chance decide which of them collide.

Step through one time step on the right. Then let the method run, and see what happens when the particles are too few, the cells too large or the time step too long.`,
    2: `**Direct simulation Monte Carlo** splits each time step into flight and collisions. Flight is exact. Collisions are drawn at random inside cells, with the rate and the scattering law that kinetic theory prescribes.

It is not molecular dynamics. No simulator meets the partner that a real molecule would have met. The method reproduces probabilities, not trajectories.`,
    3: `Wagner (1992) proved that the empirical measure of Bird’s scheme converges to a solution of the Boltzmann equation as the number of simulators grows and cell size and time step vanish.

For finite cells and steps the leading errors in the viscosity are known, for hard spheres near equilibrium: $1+\\tfrac{16}{45\\pi}(\\Delta x/\\lambda)^2$ and $1+\\tfrac{16}{75\\pi}(c_0\\Delta t/\\lambda)^2$ with $c_0=\\sqrt{2kT/m}$ (Alexander, Garcia and Alder 1998; Hadjiconstantinou 2000). The second view measures them.`,
  };
  readonly compact = true;
  lead = 330;
  private mode: 'steps' | 'run' = 'steps';
  private playing = false;
  private rate = 1;
  private body!: HTMLElement;
  private lab: Record<string, LabelHandle> = {};
  private R: Record<string, Readout> = {};
  private tUI = 0;
  // step-by-step view
  private s!: Dsmc;
  private stage = 0;
  private f = 0;
  private px!: Float64Array;
  private py!: Float64Array;
  private pz!: Float64Array;
  private vx!: Float64Array;
  private vy!: Float64Array;
  private vz!: Float64Array;
  private wx!: Float64Array;
  private th!: Float64Array;
  private pairs: PairTrace[] = [];
  private sel = 19;
  private nSamp = 0;
  private hist: { m: number[]; e: number[] } = { m: [], e: [] };
  private stepBtns: HTMLButtonElement[] = [];
  private say!: HTMLElement;
  private info!: HTMLElement;
  private lam = 1;
  private tau = 1;
  private pe: Plot | null = null;
  private carry: Float64Array | null = null;
  // running solver
  private run!: { sim: Dsmc; v0: number; warm: number };
  private par = { dx: 0.5, dt: 0.2, nc: 60, scheme: 'NTC' as Scheme, model: 'VHS' as CollisionModel };
  private pp!: Plot;
  private pf!: Plot;
  private pn!: Plot;
  private done: { dx: number; dt: number; P: number; e: number; nc: number }[] = [];
  private err: { m: number[]; e: number[] } = { m: [], e: [] };
  private vary: 'dx' | 'dt' = 'dx';

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      if (this.mode === 'steps') {
        this.playing = false;
        this.next();
      } else {
        this.playing = false;
        this.run.sim.step(true);
      }
    },
    stepTitle: 'Next operation',
    rate: {
      min: 0.2,
      max: 8,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
    clock: () => (this.mode === 'steps' ? `time step ${this.s ? this.s.steps + (this.stage === 0 ? 0 : 1) : 0}` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'Four hundred particles between a cold wall and a hot, moving one. Each of them stands for about three million million molecules.',
      do: () => {
        this.setMode('steps');
        this.jump(0);
      },
    },
    { say: 'They fly for one short time step, straight ahead.', do: () => this.jump(1) },
    { say: 'They are sorted into cells, and in each cell some pairs are picked at random.', do: () => this.jump(4) },
    {
      say: 'Fast pairs are more likely to be accepted. White lines are collisions, faint ones were dismissed.',
      do: () => this.jump(5),
    },
    {
      say: 'The accepted pairs receive new directions. Momentum and energy are conserved in each collision.',
      do: () => this.jump(6),
    },
    {
      say: 'After many repetitions the averages settle, and the temperature of the gas appears out of the noise.',
      do: () => {
        this.jump(8);
        this.playing = true;
      },
    },
    {
      say: 'The same method as a working solver. Cells larger than the mean free path make the gas too viscous. Each setting that you run leaves a point in the plot.',
      do: () => {
        this.setMode('run');
        this.par.dx = 3;
        this.par.nc = 60;
        this.build();
        this.runPanel();
        this.playing = true;
      },
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    void root;
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 50;
    SHARED.uFog0.value = 26;
    r.onTap = (x, y) => this.tap(x, y);
    this.body = h('div');
    const m = choice<'steps' | 'run'>({
      options: [
        { id: 'steps', label: 'Step by step' },
        { id: 'run', label: 'Run the solver' },
      ],
      value: this.mode,
      on: (v) => this.setMode(v),
    });
    this.cm = m;
    panel.append(group(null, m.el), this.body);
    this.setMode(this.mode);
  }
  private cm!: { set: (v: 'steps' | 'run', s?: boolean) => void };
  exit(): void {
    this.lab = {};
    this.stepBtns = [];
  }
  onLevel(): void {
    if (this.body) this.setMode(this.mode, true);
  }
  reset(): void {
    if (this.mode === 'steps') {
      this.start();
      this.jump(0);
    } else {
      this.par = { dx: 0.5, dt: 0.2, nc: 60, scheme: 'NTC', model: 'VHS' };
      this.done = [];
      this.build();
      this.runPanel();
    }
  }
  private tap(cx: number, cy: number): void {
    if (this.mode !== 'steps') return;
    const p = new THREE.Vector3();
    if (!this.app.stage.ray(cx, cy).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return;
    const a = Math.floor(p.x / S + NX / 2),
      b = Math.floor(p.y / S + NY / 2);
    if (a >= 0 && a < NX && b >= 0 && b < NY) {
      this.sel = b * NX + a;
      this.detail();
    }
  }
  private setMode(m: 'steps' | 'run', keep = false): void {
    this.mode = m;
    this.cm.set(m, true);
    for (const k in this.lab) this.lab[k].remove();
    this.lab = {};
    for (const p of this.plots) p.dispose();
    this.plots = [];
    this.pe = null;
    clear(this.body);
    const nar = this.app.stage.width < this.app.stage.height,
      r = this.app.stage.rig;
    if (!keep) this.app.world.depart(1.2);
    if (m === 'steps') {
      r.flyTo({ target: [0, nar ? 0.8 : 0.15, 0], yaw: -0.24, pitch: 0.15, dist: nar ? 25 : 17 }, 1.4);
      if (!this.s) this.start();
      this.stepPanel();
      this.jump(this.stage, true);
    } else {
      r.flyTo({ target: [0.4, 0, 0], yaw: 0.42, pitch: 0.14, dist: nar ? 25 : 17 }, 1.4);
      if (!this.run) this.build();
      this.runPanel();
      if (!keep) this.playing = true;
    }
    this.app.syncTransport();
  }

  // ---- one time step taken apart ------------------------------------------------------------------
  private start(): void {
    const g = GASES.Ar;
    this.lam = lambdaOf(g, 'VHS', N0, T0);
    this.tau = this.lam / cMean(g.m, T0);
    const D = 0.5 * this.lam;
    this.s = new Dsmc({
      gas: g,
      model: 'VHS',
      scheme: this.par.scheme,
      L: [NX * D, NY * D],
      depth: D,
      cells: [NX, NY],
      particles: NX * NY * 10,
      n0: N0,
      T0,
      dt: 0.24 * this.tau,
      seed: 21,
      sides: { y0: { kind: 'wall', T: 0.7 * T0 }, y1: { kind: 'wall', T: 1.9 * T0, u: [320, 0, 0] } },
    });
    const n = this.s.cap;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.vz = new Float64Array(n);
    this.wx = new Float64Array(n);
    this.th = new Float64Array(n);
    this.stage = 0;
    this.f = 0;
    this.pairs = [];
    this.nSamp = 0;
    this.hist = { m: [], e: [] };
    this.save();
  }
  private save(): void {
    const s = this.s,
      n = s.n;
    for (let i = 0; i < n; i++) {
      this.px[i] = s.x[i];
      this.py[i] = s.y[i];
      this.pz[i] = s.z[i];
      this.vx[i] = s.vx[i];
      this.vy[i] = s.vy[i];
      this.vz[i] = s.vz[i];
    }
  }
  /** Perform the operation that belongs to stage k. */
  private act(k: number): void {
    const s = this.s;
    if (k === 1) {
      this.save();
      s.move();
      for (let i = 0; i < s.n; i++) {
        if (s.lastWall[i] === s.steps) {
          const v = this.vy[i],
            t = v < 0 ? -this.py[i] / v : (s.Ly - this.py[i]) / v;
          this.th[i] = Math.max(0, Math.min(1, t / s.dt));
        } else this.th[i] = 2;
      }
    } else if (k === 3) s.index();
    else if (k === 4) {
      this.save();
      s.trace = [];
      s.collide();
      this.pairs = s.trace;
      s.trace = null;
    } else if (k === 7) {
      s.sample();
      this.nSamp++;
      s.steps++;
      s.time += s.dt;
    }
  }
  private next(): void {
    let k = this.stage + 1;
    if (k > 8) k = 1;
    if (k === 1 && this.stage === 8) this.nSamp = this.s.samples;
    this.stage = k;
    this.f = 0;
    this.act(k);
    this.mark();
  }
  /** Bring the calculation to a chosen operation, doing whatever comes before it. */
  private jump(k: number, stay = false): void {
    if (stay) {
      this.mark();
      return;
    }
    if (k === 0) this.start();
    else {
      let guard = 0;
      do {
        this.next();
      } while (this.stage !== k && guard++ < 12);
    }
    this.f = 0;
    this.mark();
  }
  private stepPanel(): void {
    this.stepBtns = NAMES.map((n, i) =>
      h(
        'button',
        {
          type: 'button',
          class: 'stepb',
          onclick: () => {
            this.playing = false;
            this.jump(i);
          },
        },
        h('b', null, String(i + 1)),
        n,
      ),
    );
    this.say = h('div', { class: 'saybox', 'aria-live': 'polite' });
    this.info = h('div');
    this.body.append(
      group(null, h('div', { class: 'steps' }, this.stepBtns)),
      group(null, this.say, this.info),
      group(
        null,
        buttons(
          button(
            'Next operation',
            () => {
              this.playing = false;
              this.next();
            },
            'main',
          ),
          button('New gas', () => {
            this.playing = false;
            this.jump(0);
          }),
        ),
        choice<Scheme>({
          label: 'Pair selection',
          options: [
            { id: 'NTC', label: 'NTC' },
            { id: 'MFS', label: 'MFS' },
            { id: 'SBT', label: 'SBT' },
          ],
          value: this.s.scheme,
          on: (v) => {
            this.s.scheme = v;
            this.par.scheme = v;
          },
        }).el,
      ),
    );
    (this.body.lastElementChild!.querySelector('.choice') as HTMLElement).dataset.min = '3';
    this.body.append(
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
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: '0.6 T₀' },
            { p: 1, t: '2 T₀' },
          ],
          'Temperature of a cell',
        ),
      ),
    );
    const F = this.s.Fnum;
    this.badge = {
      kind: 'simulator',
      text: `**Each sphere is a simulator** that stands for ${fmt(F, 2)} argon molecules. No real molecule follows its path.`,
    };
    this.app.setBadge(this.badge);
    this.mark();
  }
  private mark(): void {
    if (this.mode !== 'steps' || !this.say) return;
    this.stepBtns.forEach((b, i) => {
      b.classList.toggle('on', i === this.stage);
      b.setAttribute('aria-pressed', String(i === this.stage));
    });
    const t = SAY[this.stage][this.app.level.value - 1];
    clear(this.say).append(...(t.split(/(?=\$\$)|(?<=\$\$)(?!\\)/).filter(Boolean).length ? this.pieces(t) : []));
    this.detail();
  }
  private pieces(t: string): HTMLElement[] {
    return t
      .split(/(\$\$[^$]+\$\$)/)
      .filter((q) => q.trim())
      .map((q) => (q.startsWith('$$') ? h('div', { class: 'eq', html: rich(q) }) : para(q.trim())));
  }
  /** Numbers of the chosen cell for the present operation. */
  private detail(): void {
    const s = this.s,
      k = this.stage,
      c = this.sel,
      N = s.start[c + 1] - s.start[c];
    clear(this.info);
    if (this.pe) {
      this.pe.dispose();
      this.plots = this.plots.filter((p) => p !== this.pe);
      this.pe = null;
    }
    const row = (a: string, b: string, n = '') => {
      const r = readout(a, '', { note: n });
      r.set(b);
      return r.el;
    };
    if (k === 0)
      this.info.append(
        row('Simulators', int(s.n)),
        row('Molecules per simulator', fmt(s.Fnum, 3)),
        row('Cell size', '0.5 λ'),
        row('Time step', '0.24 mean collision times'),
      );
    else if (k === 2) {
      let w = 0;
      for (let i = 0; i < s.n; i++) if (this.th[i] <= 1) w++;
      this.info.append(row('Wall collisions in this step', int(w)));
    } else if (k === 3)
      this.info.append(row('Particles in the marked cell', int(N)), row('Average per cell', fmt(s.n / s.nc)));
    else if (k === 4 || k === 5) {
      const P = this.pairs.filter((q) => q.cell === c),
        A = this.pairs.filter((q) => q.hit).length,
        nu = (0.5 * N * (N - 1) * s.Fnum * s.dt * s.scrMax[c]) / s.Vc;
      this.info.append(row('Candidates in all cells', int(this.pairs.length)));
      if (k === 5)
        this.info.append(row('Accepted', `${int(A)}, ${((100 * A) / Math.max(1, this.pairs.length)).toFixed(0)} %`));
      if (s.scheme === 'NTC') this.info.append(row('Marked cell, expected candidates', fmt(nu), `${N} particles`));
      if (P.length === 0)
        this.info.append(
          para('No pair was picked in the marked cell this time. Tap another cell to mark it.', 'hint'),
        );
      else
        this.info.append(
          h(
            'table',
            { class: 'tab' },
            h(
              'tr',
              null,
              ['Pair in the marked cell', 'Probability', k === 5 ? 'Result' : ''].map((q) =>
                h('th', { scope: 'col' }, q),
              ),
            ),
            P.slice(0, 9).map((q) =>
              h(
                'tr',
                null,
                h('td', null, `${q.i} and ${q.j}`),
                h('td', null, q.p.toFixed(2)),
                h('td', null, k === 5 ? (q.hit ? 'collides' : 'dismissed') : ''),
              ),
            ),
          ),
          para('Tap a cell to mark it.', 'hint'),
        );
    } else if (k === 6) {
      let dp = 0,
        de = 0,
        e = 0,
        p = 0;
      for (let i = 0; i < s.n; i++) {
        dp += s.vx[i] - this.vx[i];
        p += Math.abs(this.vx[i]);
        de += s.vx[i] ** 2 + s.vy[i] ** 2 + s.vz[i] ** 2 - this.vx[i] ** 2 - this.vy[i] ** 2 - this.vz[i] ** 2;
        e += this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2;
      }
      this.info.append(
        row('Collisions in this step', int(this.pairs.filter((q) => q.hit).length)),
        row('Change of total momentum', fmt(dp / p, 2), 'relative, round-off only'),
        row('Change of total energy', fmt(de / e, 2), 'relative, round-off only'),
      );
    } else if (k >= 7) {
      this.pe = new Plot({
        title: 'Scatter of the cell temperatures',
        x: { label: 'Samples', log: true, min: 1 },
        y: { label: 'Relative error', log: true, min: 0.002, max: 0.6 },
        height: 150,
      });
      this.plots.push(this.pe);
      this.R = { n: readout('Samples taken') };
      this.info.append(this.pe.el, this.R.n.el);
      this.errPlot();
    }
  }
  private errPlot(): void {
    const h0 = this.hist;
    if (!this.pe) return;
    this.R.n?.set(int(this.s.samples));
    const a = Math.sqrt(2 / (3 * 10)),
      X = [1, 10, 100, 1000, 10000, 50000];
    this.pe.set([
      {
        id: 'e',
        name: 'Between cells of equal height',
        mark: 'dots',
        size: 6,
        color: C.dsmc,
        x: h0.m,
        y: h0.e,
        source: 'live DSMC',
      },
      {
        id: 't',
        name: 'Independent samples, 1/√M',
        mark: 'line',
        dash: [5, 4],
        color: C.boltz,
        x: X,
        y: X.map((m) => a / Math.sqrt(m)),
        source: 'analytical',
      },
    ]);
  }
  private scatterOfCells(): number {
    const s = this.s;
    let v = 0,
      n = 0;
    for (let b = 0; b < NY; b++) {
      const T: number[] = [];
      for (let a = 0; a < NX; a++) T.push(s.field(b * NX + a).T);
      const m = T.reduce((p, q) => p + q, 0) / NX;
      for (const q of T) {
        v += ((q - m) / m) ** 2;
        n++;
      }
    }
    return Math.sqrt((v / n) * (NX / (NX - 1)));
  }
  private averaging(dt: number): void {
    const s = this.s,
      t0 = performance.now();
    let k = Math.max(1, Math.round((2 + s.samples * 0.06) * this.rate * dt * 60 * 0.5));
    while (k-- > 0 && performance.now() - t0 < 9) {
      s.step(true);
    }
    const L = this.hist,
      last = L.m[L.m.length - 1] ?? 0;
    if (s.samples >= last * 1.35 + 1) {
      L.m.push(s.samples);
      L.e.push(this.scatterOfCells());
      this.errPlot();
    }
  }

  private drawSteps(dt: number): void {
    const s = this.s,
      w = this.app.world,
      k = this.stage,
      D = s.dx,
      X = (x: number) => (x / D - NX / 2) * S,
      Y = (y: number) => (y / D - NY / 2) * S,
      Z = (z: number) => (z / D - 0.5) * S;
    const dur = [1.4, 2.2, 1.8, 2.4, 1.6, 1.6, 1.8, 1.8, 1e9][k];
    const moving = this.playing || this.f < 1;
    if (moving) this.f = Math.min(1, this.f + (dt * Math.max(0.6, this.rate)) / dur);
    const f = this.f,
      e = f * f * (3 - 2 * f);
    if (this.playing && this.f >= 1 && k !== 8) this.next();
    if (k === 8 && this.playing) this.averaging(dt);
    w.lines.clear();
    w.over.clear();
    const ink = [0.93, 0.96, 0.98],
      dim = [0.6, 0.71, 0.83],
      cb = cMean(s.gas.m, 1.2 * T0),
      R = 0.085;
    const accepted = new Set<number>(),
      cand = new Set<number>();
    for (const q of this.pairs) {
      cand.add(q.i);
      cand.add(q.j);
      if (q.hit) {
        accepted.add(q.i);
        accepted.add(q.j);
      }
    }
    const pos = new Float64Array(3),
      Lx = s.Lx;
    const at = (i: number, t: number) => {
      const th = this.th[i];
      if (t <= th || th > 1) {
        pos[0] = this.px[i] + this.vx[i] * s.dt * Math.min(t, th > 1 ? 1 : th);
        pos[1] = this.py[i] + this.vy[i] * s.dt * Math.min(t, th > 1 ? 1 : th);
        pos[2] = this.pz[i] + this.vz[i] * s.dt * Math.min(t, 1);
      } else {
        const g = t - th;
        pos[0] = this.px[i] + this.vx[i] * s.dt * th + s.vx[i] * s.dt * g;
        pos[1] = (this.vy[i] < 0 ? 0 : s.Ly) + s.vy[i] * s.dt * g;
        pos[2] = this.pz[i] + this.vz[i] * s.dt * t;
      }
      pos[0] -= Lx * Math.floor(pos[0] / Lx);
      pos[2] -= s.Lz * Math.floor(pos[2] / s.Lz);
    };
    const wall = k === 2;
    for (let i = 0; i < s.n; i++) {
      let x = s.x[i],
        y = s.y[i],
        z = s.z[i],
        r = R,
        a = 1,
        vx = s.vx[i],
        vy = s.vy[i],
        vz = s.vz[i];
      const hitw = this.th[i] <= 1;
      if (k === 1 || k === 2) {
        const t = k === 1 ? e : 1;
        if (k === 1) {
          at(i, hitw ? Math.min(t, this.th[i]) : t);
          x = pos[0];
          y = pos[1];
          z = pos[2];
        } else if (hitw) {
          at(i, this.th[i] + (1 - this.th[i]) * e);
          x = pos[0];
          y = pos[1];
          z = pos[2];
          r = R * 1.5;
        }
        if (k === 1 || (hitw && f < 0.06)) {
          vx = this.vx[i];
          vy = this.vy[i];
          vz = this.vz[i];
        }
        if (wall && !hitw) a = 0.28;
      }
      if (k === 0) {
        const u = Math.max(0, Math.min(1, f * 1.7 - ((i % 97) / 97) * 0.7));
        r *= u;
      }
      if (k >= 4 && k <= 6) {
        const act = k === 4 ? cand.has(i) : accepted.has(i);
        if (!act) a = 0.2;
        if (k === 4 || k === 5 || (k === 6 && e < 0.02)) {
          vx = this.vx[i];
          vy = this.vy[i];
          vz = this.vz[i];
        } else if (k === 6) {
          vx = this.vx[i] + (vx - this.vx[i]) * e;
          vy = this.vy[i] + (vy - this.vy[i]) * e;
          vz = this.vz[i] + (vz - this.vz[i]) * e;
        }
      }
      if (k >= 7) {
        a = 0.5;
        r = R * 0.8;
      }
      w.put(i, X(x), Y(y), Z(z), r);
      SPEED.put(Math.sqrt(vx * vx + vy * vy + vz * vz) / cb, w.tc, 4 * i);
      if (k === 3) {
        const c = s.cell[i],
          on = f * s.nc > c;
        if (on) {
          const alt = ((c % NX) + Math.floor(c / NX)) % 2;
          const q = alt ? [0.93, 0.96, 0.98] : [0.27, 0.75, 0.9];
          w.tc[4 * i] = q[0];
          w.tc[4 * i + 1] = q[1];
          w.tc[4 * i + 2] = q[2];
        } else a = 0.35;
      }
      w.tc[4 * i + 3] = a;
      const show = k === 1 || (k === 2 && hitw) || (k === 6 && accepted.has(i));
      if (show) {
        const c = k === 6 ? 0.0011 * S : (s.dt / D) * S * (k === 1 ? 1 - e * 0.9 : 0.9),
          px = X(x),
          py = Y(y),
          pz = Z(z);
        w.lines.add(px, py, pz, px + vx * c, py + vy * c, pz + vz * c, ink, 0.75, 0.15, 1.7, 1);
        if (k === 6)
          w.lines.add(
            px,
            py,
            pz,
            px + this.vx[i] * c,
            py + this.vy[i] * c,
            pz + this.vz[i] * c,
            dim,
            0.3,
            0.1,
            1.2,
            1,
          );
      }
    }
    w.commit(dt, s.n);
    const x0 = (-NX / 2) * S,
      x1 = -x0,
      y0 = (-NY / 2) * S,
      y1 = -y0,
      zb = -S / 2,
      zf = S / 2,
      g = k >= 3 ? 0.4 : 0.2;
    for (let i = 0; i <= NX; i++) {
      const x = x0 + i * S;
      w.lines.add(x, y0, zb, x, y1, zb, dim, g, g, -1);
      if (k >= 3) w.lines.add(x, y0, zf, x, y1, zf, dim, 0.14, 0.14, -1);
    }
    for (let j = 0; j <= NY; j++) {
      const y = y0 + j * S;
      w.lines.add(x0, y, zb, x1, y, zb, dim, g, g, -1);
      if (k >= 3) w.lines.add(x0, y, zf, x1, y, zf, dim, 0.14, 0.14, -1);
    }
    for (let i = 0; i < NX; i++) {
      w.lines.box(x0 + i * S, y1, zb, x0 + (i + 1) * S, y1 + 0.1, zf, hex(C.hot), 0.95, 1.8, true);
      w.lines.box(x0 + i * S, y0 - 0.1, zb, x0 + (i + 1) * S, y0, zf, hex(C.cold), 0.95, 1.8, true);
    }
    if (k >= 3 && k <= 6) {
      const a = this.sel % NX,
        b = Math.floor(this.sel / NX);
      w.over.box(x0 + a * S, y0 + b * S, zb, x0 + (a + 1) * S, y0 + (b + 1) * S, zf, ink, 0.95, 1.8, true);
    }
    if (k === 4 || k === 5)
      for (const q of this.pairs) {
        const al = k === 4 ? 0.65 * e : q.hit ? 1 : 0.65 * (1 - e) + 0.05,
          c = k === 5 && q.hit ? ink : hex(C.cold);
        w.lines.add(
          X(s.x[q.i]),
          Y(s.y[q.i]),
          Z(s.z[q.i]),
          X(s.x[q.j]),
          Y(s.y[q.j]),
          Z(s.z[q.j]),
          c,
          al,
          al,
          k === 5 && q.hit ? 2.2 : 1.3,
        );
      }
    this.tiles(k, e);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    for (let c = 0; c < s.nc; c++) {
      const key = `c${c}`,
        on = (k === 3 && f * s.nc > c) || k === 7 || k === 8;
      if (!on && !this.lab[key]) continue;
      const l = this.L(key, '', x0 + ((c % NX) + 0.5) * S, y0 + (Math.floor(c / NX) + 0.86) * S, zf, 'cellno');
      l.cell = true;
      l.show = on;
      if (on) {
        const t = k === 3 ? String(s.start[c + 1] - s.start[c]) : `${Math.round(s.field(c).T)} K`;
        if (l.el.textContent !== t) l.el.textContent = t;
      }
    }
    this.L('hot', 'Hot wall, sliding to the right', 0, y1 + 0.45, 0, 'wall');
    this.L('cold', 'Cold wall', 0, y0 - 0.5, 0, 'wall');
  }
  region(): Region | null {
    if (this.mode === 'steps')
      return {
        min: [(-NX / 2) * S, (-NY / 2) * S, -S / 2],
        max: [(NX / 2) * S, (NY / 2) * S, S / 2],
        n: [NX, NY, 1],
        pull: 'Pull the cells apart',
      };
    return {
      min: [-4, -2.5, -2.5],
      max: [4, 2.5, 2.5],
      n: [1, Math.min(20, this.run?.sim.ny ?? 1), 1],
      pull: 'Pull the cells apart',
    };
  }
  private tile: THREE.Mesh[] = [];
  /** Coloured back faces of the cells: the sampled temperature. */
  private tiles(k: number, e: number): void {
    const g = this.app.stage.root,
      s = this.s;
    if (!this.tile.length || !this.tile[0].parent) {
      this.tile = Array.from({ length: NX * NY }, (_, c) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(S * 0.965, S * 0.965),
          new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
        );
        m.position.set((-NX / 2 + (c % NX) + 0.5) * S, (-NY / 2 + Math.floor(c / NX) + 0.5) * S, -S / 2 - 0.01);
        g.children[0].add(m);
        return m;
      });
    }
    const on = k >= 7 && this.mode === 'steps';
    const q = new Float32Array(3);
    this.tile.forEach((m, c) => {
      m.visible = on;
      if (!on) return;
      const at = TILE.set((-NX / 2 + (c % NX) + 0.5) * S, (-NY / 2 + Math.floor(c / NX) + 0.5) * S, 0);
      m.position.set(at.x, at.y, -S / 2 - 0.01);
      if (SHARED.uPull.value.x > 0) m.position.add(pulledBy(at));
      THERMAL.put((s.field(c).T / T0 - 0.6) / 1.4, q, 0);
      const M = m.material as THREE.MeshBasicMaterial;
      M.color.setRGB(q[0], q[1], q[2]);
      M.opacity = 0.62 * (k === 7 ? e : 1);
    });
  }
  private L(k: string, html: string, x: number, y: number, z: number, cls = ''): LabelHandle {
    let l = this.lab[k];
    if (!l || !l.el.isConnected) l = this.lab[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
    l.at.set(x, y, z);
    return l;
  }

  // ---- the solver at work ---------------------------------------------------------------------------
  private build(): void {
    const p = this.par,
      ny = Math.max(2, Math.round(20 / p.dx)),
      N = Math.min(this.app.stage.quality.simulators * 1.2, ny * p.nc),
      S0 = slab({
        Kn: 0.05,
        Uw: UW,
        Tl: T0,
        Th: T0,
        N: Math.round(N),
        cells: ny,
        model: p.model,
        scheme: p.scheme,
        seed: 5 + Math.floor(Math.random() * 1e6),
        aspect: 1.6,
      }),
      s = S0.sim;
    s.dt = (p.dt * S0.lambda) / cMean(s.gas.m, T0);
    const r = fine(p.model).profile;
    for (let i = 0; i < s.n; i++) {
      const y = s.y[i] / s.Ly,
        k = Math.min(r.y.length - 2, Math.floor(y * r.y.length)),
        th = Math.sqrt((KB * r.T[k] * T0) / s.gas.m);
      s.vx[i] = r.u[k] * S0.v0 + th * s.rng.normal();
      s.vy[i] = th * s.rng.normal();
      s.vz[i] = th * s.rng.normal();
    }
    this.run = { sim: s, v0: S0.v0, warm: Math.round(Math.min(1500, (1.2 * s.Ly) / S0.v0 / s.dt)) };
    this.err = { m: [], e: [] };
    this.app.world.depart(0.7);
    this.badge = {
      kind: 'simulator',
      text: `**Each sphere is a simulator.** ${int(s.n)} of them in ${ny} cells across the gap, ${fmt(s.n / ny, 2)} per cell.`,
    };
    if (this.mode === 'run') this.app.setBadge(this.badge);
  }
  private runPanel(): void {
    for (const p of this.plots) p.dispose();
    this.plots = [];
    clear(this.body);
    const p = this.par,
      set = () => {
        this.build();
      };
    const a: Control = slider({
        label: 'Cell size',
        sym: '\\Delta x/\\lambda',
        min: 0.1,
        max: 8,
        value: p.dx,
        log: true,
        live: false,
        on: (v) => {
          p.dx = v;
          this.vary = 'dx';
          set();
        },
      }),
      b = slider({
        label: 'Time step',
        sym: '\\Delta t/\\tau',
        min: 0.05,
        max: 8,
        value: p.dt,
        log: true,
        live: false,
        on: (v) => {
          p.dt = v;
          this.vary = 'dt';
          set();
        },
      }),
      c = slider({
        label: 'Particles per cell',
        sym: 'N_c',
        min: 3,
        max: 400,
        value: p.nc,
        log: true,
        live: false,
        format: int,
        on: (v) => {
          p.nc = Math.round(v);
          set();
        },
      });
    this.pp = new Plot({
      title: 'Velocity across the gap',
      x: { label: 'Position y/L', min: 0, max: 1 },
      y: { label: 'Velocity (m/s)' },
      height: 170,
    });
    this.pn = new Plot({
      title: 'Noise in the velocity',
      x: { label: 'Samples', log: true, min: 1 },
      y: { label: 'Error (m/s)', log: true },
      height: 145,
    });
    this.pf = new Plot({
      title: 'Friction on the wall',
      x: { label: 'Cell size or time step', log: true, min: 0.05, max: 10 },
      y: { label: 'Relative to a fine run', min: 0.8 },
      height: 170,
    });
    this.plots.push(this.pp, this.pn, this.pf);
    this.R = {
      P: readout('Friction, compared with a fine run', '', { big: true }),
      s: readout('Samples'),
      t: readout('Time for one step'),
    };
    const sc = choice<Scheme>({
        label: 'Pair selection',
        options: [
          { id: 'NTC', label: 'NTC' },
          { id: 'MFS', label: 'MFS' },
          { id: 'SBT', label: 'SBT' },
        ],
        value: p.scheme,
        on: (v) => {
          p.scheme = v;
          set();
        },
      }),
      mo = choice<CollisionModel>({
        label: 'Molecular model',
        options: [
          { id: 'HS', label: 'HS' },
          { id: 'VHS', label: 'VHS' },
          { id: 'VSS', label: 'VSS' },
        ],
        value: p.model,
        on: (v) => {
          p.model = v;
          set();
        },
      });
    sc.el.dataset.min = '2';
    mo.el.dataset.min = '3';
    this.body.append(
      group(
        null,
        para('Argon between two plates that slide past each other, twenty mean free paths apart.'),
        a.el,
        b.el,
        c.el,
        sc.el,
        mo.el,
        buttons(
          button('Coarse cells', () => {
            Object.assign(p, { dx: 4, dt: 0.2, nc: 80 });
            this.vary = 'dx';
            set();
            this.runPanel();
          }),
          button('Long steps', () => {
            Object.assign(p, { dx: 0.4, dt: 5, nc: 40 });
            this.vary = 'dt';
            set();
            this.runPanel();
          }),
          button('Few particles', () => {
            Object.assign(p, { dx: 0.5, dt: 0.2, nc: 4 });
            set();
            this.runPanel();
          }),
          button('Well resolved', () => {
            Object.assign(p, { dx: 0.25, dt: 0.2, nc: 60 });
            set();
            this.runPanel();
          }),
        ),
      ),
      group(null, this.pp.el),
      group(
        null,
        this.R.P.el,
        this.pf.el,
        para(
          'Each setting that you run for long enough leaves a point. The curves follow from the leading errors in the viscosity of hard spheres, with slip at the walls. They hold for small cells and short steps.',
          'hint',
        ),
      ),
      group(null, this.pn.el, this.R.s.el, this.R.t.el),
    );
    this.app.setBadge(this.badge);
  }
  private drawRun(dt: number): void {
    const r = this.run,
      s = r.sim,
      w = this.app.world,
      t0 = performance.now();
    if (this.playing) {
      let k = Math.max(1, Math.round((r.warm > 0 ? 30 : 5) * this.rate));
      while (k-- > 0 && performance.now() - t0 < 10) {
        if (r.warm > 0) {
          s.step(false);
          if (--r.warm === 0) s.resetSampling();
        } else s.step(true);
      }
    }
    this.cost = performance.now() - t0;
    for (const t of this.tile) t.visible = false;
    const show = Math.min(5000, s.n),
      st = s.n / show,
      cb = cMean(s.gas.m, T0),
      ink = [0.93, 0.96, 0.98],
      dim = [0.6, 0.71, 0.83];
    for (let j = 0; j < show; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * 8, (s.y[i] / s.Ly - 0.5) * 5, (s.z[i] / s.Lz - 0.5) * 5, 0.036);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, show);
    w.lines.clear();
    w.over.clear();
    w.lines.box(-4, -2.5, -2.5, 4, 2.5, 2.5, dim, 0.45, 1);
    const ny = s.ny,
      al = Math.min(0.6, 14 / ny);
    for (let j = 1; j < ny; j++) {
      const y = (j / ny - 0.5) * 5;
      w.lines.add(-4, y, 2.5, 4, y, 2.5, dim, al, al, 1);
      w.lines.add(4, y, 2.5, 4, y, -2.5, dim, al, al, 1);
    }
    const lam = 5 * 0.05;
    w.over.add(4.35, -2.5, 2.5, 4.35, -2.5 + lam, 2.5, hex(C.hot), 1, 1, 3);
    this.L('lam', tex('\\lambda'), 4.65, -2.5 + lam / 2, 2.5, 'big');
    this.L('dx', tex('\\Delta x'), 4.45, 2.5 - 2.5 / ny, 2.5).show = ny < 40;
    w.over.add(4.12, 2.5, 2.5, 4.12, 2.5 - 5 / ny, 2.5, ink, 0.9, 0.9, 2.4);
    if (s.samples > 2) {
      const f = 2.3 / UW,
        nb = Math.min(ny, 20);
      for (let b = 0; b < nb; b++) {
        let n = 0,
          u = 0;
        const a0 = Math.floor((b * ny) / nb),
          a1 = Math.floor(((b + 1) * ny) / nb);
        for (let c = a0; c < a1; c++) {
          n += s.M[c * 14];
          u += s.M[c * 14 + 1];
        }
        const y = ((a0 + a1) / 2 / ny - 0.5) * 5;
        w.over.add(0, y, 2.5, (u / Math.max(1, n)) * f, y, 2.5, ink, 0.95, 0.95, 2);
      }
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private cost = 0;
  private friction(): { P: number; e: number } {
    const s = this.run.sim,
      A = s.Lx * s.Lz,
      a = s.surf[2],
      b = s.surf[3];
    let p = 0;
    for (let k = 0; k < a.length; k += 5) p += a[k + 1];
    for (let k = 0; k < b.length; k += 5) p -= b[k + 1];
    const P = (p * s.Fnum) / (2 * A * s.surfTime) / (N0 * s.gas.m * this.run.v0 ** 2);
    return { P: Math.abs(P) / fine(this.par.model).pxy, e: 0 };
  }
  private runUI(): void {
    const r = this.run,
      s = r.sim,
      ny = s.ny;
    this.R.t.set(`${fmt(this.cost, 2)} ms`, 'used for the calculation in this frame');
    if (r.warm > 0) {
      this.R.P.set('–', `settling, ${r.warm} steps to go`);
      return;
    }
    const x: number[] = [],
      y: number[] = [];
    let e = 0;
    const FP = fine(this.par.model).profile,
      ref = (q: number) => {
        const R = FP,
          k = Math.max(0, Math.min(R.y.length - 2, Math.floor(q * R.y.length - 0.5))),
          t = (q - R.y[k]) / (R.y[k + 1] - R.y[k]);
        return (R.u[k] + t * (R.u[k + 1] - R.u[k])) * r.v0;
      };
    for (let j = 0; j < ny; j++) {
      const n = s.M[14 * j];
      if (!n) continue;
      const q = (j + 0.5) / ny,
        u = s.M[14 * j + 1] / n;
      x.push(q);
      y.push(u);
      e += (u - ref(q)) ** 2;
    }
    this.pp.set([
      {
        id: 'r',
        name: 'Fine run',
        mark: 'line',
        color: C.md,
        x: FP.y,
        y: FP.u.map((v) => v * r.v0),
        source: 'precomputed DSMC',
      },
      { id: 'd', name: 'This run', mark: 'dots', size: 5, color: C.dsmc, x, y, source: 'live' },
    ]);
    const M = s.samples,
      E = this.err;
    if (M >= (E.m[E.m.length - 1] ?? 0) * 1.25 + 1) {
      E.m.push(M);
      E.e.push(Math.sqrt(e / Math.max(1, x.length)));
    }
    const c0 = Math.sqrt((KB * T0) / s.gas.m),
      Nc = s.n / ny,
      X = [1, 10, 100, 1e3, 1e4, 1e5];
    this.pn.set([
      {
        id: 'e',
        name: 'Distance from the fine run',
        mark: 'dots',
        size: 5,
        color: C.dsmc,
        x: E.m,
        y: E.e,
        source: 'live',
      },
      {
        id: 't',
        name: 'Independent samples',
        mark: 'line',
        dash: [5, 4],
        color: C.boltz,
        x: X,
        y: X.map((m) => c0 / Math.sqrt(m * Nc)),
        source: 'analytical',
      },
    ]);
    this.R.s.set(int(M));
    const F = this.friction(),
      tot = M * Nc * ny;
    if (M > 20)
      this.R.P.set(
        `${(F.P - 1) * 100 >= 0 ? '+' : '−'}${Math.abs((F.P - 1) * 100).toFixed(1)} %`,
        M < 300 ? 'still noisy' : '',
      );
    if (tot > 4e6 || M > 2500) {
      const p = this.par,
        k = this.done.findIndex((q) => Math.abs(q.dx - p.dx) < 1e-9 && Math.abs(q.dt - p.dt) < 1e-9);
      const o = { dx: p.dx, dt: p.dt, P: F.P, e: 0, nc: p.nc };
      if (k >= 0) this.done[k] = o;
      else this.done.push(o);
    }
    const G = Array.from({ length: 41 }, (_, i) => 0.05 * Math.pow(10, i * 0.0575)),
      sl = (2 * SLIP.kinetic.u) / deltaFromKn(0.05, this.par.model === 'HS' ? 0.5 : GASES.Ar.omega),
      fr = (f: number) => (1 + sl) / (1 / f + sl),
      cx = (q: number) => fr(1 + (16 / (45 * Math.PI)) * q * q),
      ct = (q: number) => fr(1 + (16 / (75 * Math.PI)) * (Math.PI / 4) * q * q);
    const dx = this.done.filter((q) => q.dt <= 0.5),
      dtt = this.done.filter((q) => q.dx <= 0.6);
    this.pf.set([
      { id: 'a', name: 'Cell size, theory', mark: 'line', color: C.boltz, x: G, y: G.map(cx), source: 'analytical' },
      {
        id: 'b',
        name: 'Time step, theory',
        mark: 'line',
        dash: [5, 4],
        color: C.boltz,
        x: G,
        y: G.map(ct),
        source: 'analytical',
      },
      {
        id: 'c',
        name: 'Runs with other cells',
        mark: 'dots',
        size: 8,
        color: C.dsmc,
        x: dx.map((q) => q.dx),
        y: dx.map((q) => q.P),
        source: 'live DSMC',
      },
      {
        id: 'd',
        name: 'Runs with other steps',
        mark: 'dots',
        size: 8,
        color: C.md,
        x: dtt.map((q) => q.dt),
        y: dtt.map((q) => q.P),
        source: 'live DSMC',
      },
    ]);
    void this.vary;
  }

  frame(dt: number): void {
    if (this.mode === 'steps') {
      this.drawSteps(dt);
      if (this.stage === 8) {
        this.tUI += dt;
        if (this.tUI > 0.25) {
          this.tUI = 0;
          this.R.n?.set(int(this.s.samples));
        }
      }
    } else {
      this.drawRun(dt);
      this.tUI += dt;
      if (this.tUI > 0.25) {
        this.tUI = 0;
        this.runUI();
      }
    }
  }
  parameters(): Record<string, number | string | boolean> {
    const p = this.par;
    return this.mode === 'steps'
      ? {
          view: 'step by step',
          simulators: this.s.n,
          cells: `${NX} x ${NY}`,
          operation: NAMES[this.stage],
          samples: this.s.samples,
        }
      : {
          view: 'solver',
          Kn: 0.05,
          cell_over_mfp: p.dx,
          dt_over_tau: p.dt,
          particles_per_cell: p.nc,
          scheme: p.scheme,
          model: p.model,
          samples: this.run.sim.samples,
        };
  }
}

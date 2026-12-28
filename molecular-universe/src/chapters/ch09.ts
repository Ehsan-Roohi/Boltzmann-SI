/** Chapter 9. How DSMC works: nine operations one at a time, then a solver whose cells and steps can be spoiled. */
import * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { INK, LINE, Pen, type P3 } from '../app/pen';
import { C, SPEED, THERMAL, hex } from '../engine/colors';
import { SHARED, pulledBy } from '../engine/cloud';
import {
  button,
  buttons,
  choice,
  colorbar,
  group,
  only,
  para,
  readout,
  slider,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot } from '../ui/plot';
import { clear, fmt, h, int } from '../ui/dom';
import { Dsmc, type PairTrace, type Scheme } from '../physics/dsmc';
import type { CollisionModel } from '../physics/scattering';
import { GASES, cMean } from '../physics/gases';
import { KB } from '../physics/constants';
import { SLIP } from '../physics/ns';
import { deltaFromKn } from '../physics/dvm1d';
import { lambdaOf, N0, slab, T0 } from '../solvers/cases';
import FINE from '../data/couette-fine.json';

type Fine = { pxy: number; pxy_standard_error: number; profile: { y: number[]; u: number[]; T: number[] } };
const UW = FINE.Uw,
  fine = (m: CollisionModel) => (FINE.models as unknown as Record<CollisionModel, Fine>)[m];

/** where along the line of a pair its number stands */
const WHERE = [0.5, 0.3, 0.72, 0.4, 0.62];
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
/** where each operation is explained: topic and step */
const PLACE: [string, number][] = [
  ['idea', 0],
  ['cycle', 0],
  ['cycle', 1],
  ['cycle', 2],
  ['cycle', 3],
  ['cycle', 4],
  ['cycle', 5],
  ['cycle', 6],
  ['average', 1],
];

/** Chapter 9: one DSMC time step taken apart, and the method at work with its errors in view. */
export class DsmcChapter extends Chapter {
  readonly id = 'dsmc';
  readonly title = 'How DSMC works';
  readonly short = 'DSMC';
  readonly blurb =
    'The direct simulation Monte Carlo method, one operation at a time, and then as a working solver with adjustable errors.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 12.4, h: 9, dist: 17 };
  topics: Topic[] = [
    {
      id: 'idea',
      name: 'The idea',
      title: 'A small crowd stands for the gas',
      steps: [
        {
          title: 'Too many to count',
          say: 'A thimble of air holds more molecules than any computer can follow. In 1963 Graeme Bird had a simple idea: follow a small crowd, and let each member stand for very many molecules. Here are 400 such **simulators** between two walls. Each stands for about three million million argon atoms. The lower wall is cold, the upper one is hot and slides to the right.',
          more: 'One simulator represents $F_N=nV/N$ molecules. The positions are drawn at random, the velocities from a Maxwellian.',
          deep: 'Nothing in the method depends on $F_N$ itself. It enters through the statistical error and through the collision probability, so that $N$ simulators collide at the rate of $F_NN$ molecules.',
          do: () => this.at(0),
        },
        {
          title: 'Chance decides who collides',
          say: 'So few simulators would hardly ever hit each other. The method does not wait for that. It picks pairs that are close together and lets chance decide whether they collide, as often as it happens in the real gas. No single collision is real, but the averages are. The method is called **direct simulation Monte Carlo**, DSMC.',
          more: 'It is not molecular dynamics. No simulator meets the partner that a real molecule would have met. The method reproduces probabilities, not trajectories.',
          deep: 'Wagner (1992) proved that the empirical measure of Bird’s scheme converges to a solution of the Boltzmann equation as the number of simulators grows and cell size and time step vanish.',
          do: () => this.at(5),
        },
      ],
    },
    {
      id: 'cycle',
      name: 'One time step',
      title: 'One time step, taken apart',
      steps: [
        {
          title: 'Fly straight ahead',
          say: 'Every time step begins with flight. Each simulator flies straight ahead for a short moment, as if there were no others. The white lines show the way that is still to go. Collisions come later. This separation is allowed if the time step is much shorter than the time between two collisions.',
          more: '$\\mathbf x\\leftarrow\\mathbf x+\\mathbf v\\,\\Delta t$',
          deep: 'This is the left side of the Boltzmann equation, solved exactly along characteristics. Splitting it from the collisions leaves an error of second order in $\\Delta t$ in the transport coefficients.',
          do: () => this.at(1),
        },
        {
          title: 'Bounce off the walls',
          say: 'Some of them have reached a wall on their way. They take up its temperature and leave with a new velocity. At the hot upper wall most leave faster than they came, and they are carried to the right, because this wall slides. At the cold lower wall most leave slower. All others are shown faintly.',
          more: 'The flight is cut at the wall, a new velocity is drawn from the Maxwellian of the wall, and the rest of the time step is flown with it.',
          deep: 'Momentum and energy exchanged with the wall are recorded. They give drag and heat flux without any velocity gradient.',
          do: () => this.at(2),
        },
        {
          title: 'Sort into cells',
          say: 'The space is divided into small cells. Now the program notes who is in which cell. The number in a cell is its count. This list is important, because a simulator may collide only with somebody from its own cell. The cells are not walls. They only help to find neighbours quickly.',
          more: 'The sorting takes a time proportional to the number of particles $N$. This is why the method is so much faster than molecular dynamics, which must look for the next encounter of each pair.',
          deep: 'Cells must be smaller than the mean free path, otherwise momentum and energy hop too far in one collision. Within a cell the pairs are chosen regardless of their distance.',
          do: () => this.at(3),
        },
        {
          title: 'Pick some pairs',
          say: 'Now we look closely at one cell. The program picks a few pairs at random. The lines join them. It does not ask whether the two are really about to hit each other, and not even whether they fly towards each other. To test every possible pair would take far too long.',
          more: 'The **no-time-counter** scheme picks as many candidates as could collide at most: $$\\tfrac12N_c(N_c-1)\\,F_N\\,(\\sigma_Tc_r)_{\\max}\\Delta t/V_c$$',
          deep: 'NTC carries the remainder over to the next step. The majorant frequency scheme, MFS, draws exponential waiting times and gives a Poisson number of trials. Simplified Bernoulli trials, SBT (Stefanov 2011), test each particle once against a random later member of the list and avoid repeated collisions, which helps when $N_c$ is very small. Roohi and Stefanov (2016) review these schemes.',
          do: () => this.at(4, true),
        },
        {
          title: 'Accept or dismiss',
          say: 'Fast pairs meet more often than slow ones. So each pair gets a probability that grows with its relative speed: the number at the line. Then a random number between 0 and 1 is drawn. If it is smaller, the pair collides, and its line turns white. If not, the pair is dismissed, and nothing happens to it.',
          more: 'The probability is $\\sigma_Tc_r/(\\sigma_Tc_r)_{\\max}$.',
          deep: 'Acceptance and rejection reproduce the kernel $\\sigma_Tc_r$ of the collision integral. The mean number of collisions does not depend on the majorant, which only sets the cost.',
          do: () => this.at(5, true),
        },
        {
          title: 'Collide',
          say: 'The accepted pairs get new directions at random, as in the chapter on collisions. The faint arrow is the velocity before, the bright one the velocity after. Every pair keeps its momentum and its energy exactly. Nobody changes place in this operation. Only the velocities change.',
          more: 'The relative velocity keeps its length and gets a new random direction. The velocity of the centre of mass stays as it is.',
          deep: 'VHS scatters isotropically in the centre-of-mass frame. Angular momentum is not conserved in a single collision, only on average as the cells shrink.',
          do: () => this.at(6, true),
        },
        {
          title: 'Count and add up',
          say: 'At the end the program looks into every cell, counts the simulators and adds up their velocities. From this follow the density, the flow velocity and the temperature of the cell. The colours show the temperature, from [[#45bfe6|cold]] to [[#ffb23e|hot]]. With only ten particles in a cell the numbers are still very rough. Then the next time step begins.',
          more: 'Density, velocity, temperature, stress and heat flux are moments of the particles in the cell.',
          do: () => this.at(7),
        },
      ],
    },
    {
      id: 'average',
      name: 'Averaging',
      title: 'Order out of noise',
      steps: [
        {
          title: 'One picture is not enough',
          say: 'Ten particles are a poor thermometer. All cells of one row should have the same temperature, but their numbers differ by a quarter or more. This is not a fault of the method. A real gas fluctuates as well. But a real cell of this size holds so many molecules that nobody notices.',
          more: 'With $N_c\\approx10$ particles the temperature of one sample has a relative error of $\\sqrt{2/(3N_c)}\\approx26$ %.',
          deep: 'Low-speed flows are worse: the noise in the mean velocity is of the order of the thermal speed divided by $\\sqrt{N_c}$.',
          do: () => this.at(7),
        },
        {
          title: 'Again and again',
          say: 'Now the whole cycle runs on and on, and the program takes the mean over all time steps. The numbers in a row come closer together, and the true picture appears: warm above, cold below. But it is slow work. Half the noise needs four times as many steps. The plot shows how the scatter falls.',
          more: 'The statistical error falls as $1/\\sqrt{N_cM}$ for $M$ independent samples. Consecutive steps are correlated, so the gain per step is smaller at first.',
          deep: 'In an unsteady flow time averages are not available, and ensembles of runs replace them. Variance reduction, or a learned surrogate, attacks the same bottleneck.',
          do: () => this.at(8),
        },
      ],
    },
    {
      id: 'errors',
      name: 'What can go wrong?',
      title: 'What can go wrong?',
      steps: [
        {
          title: 'The method at work',
          say: 'The same operations as a working program: argon between two plates that slide in opposite directions. The arrows show the mean velocity at each height, the [[#e2941c|amber]] line the correct result. The bars below compare the free path with the size of a cell and with the way that a particle flies in one time step. Both should be shorter than the free path.',
          more: 'The plates are twenty mean free paths apart, Kn = 0.05. The correct result comes from a run with very fine cells and very short steps.',
          do: () => this.solver(0.5, 0.2, 300),
        },
        {
          title: 'Cells that are too large',
          say: 'Here a cell is four free paths high. Two partners in one cell can be far apart, and their collision carries momentum over the whole distance at once, much farther than in the real gas. The gas behaves as if it were more viscous, and the friction on the plates comes out too high.',
          more: 'For hard spheres near equilibrium the viscosity is too large by the factor $1+\\tfrac{16}{45\\pi}(\\Delta x/\\lambda)^2$ (Alexander, Garcia and Alder 1998).',
          do: () => this.solver(4, 0.2, 800),
        },
        {
          title: 'Time steps that are too long',
          say: 'Now the particles fly about five free paths before anybody may collide. In the real gas they would have been stopped on the way. Again momentum travels too far in one go, and the friction comes out too high. The time step must be clearly shorter than the time between two collisions.',
          more: 'The factor is $1+\\tfrac{16}{75\\pi}(c_0\\Delta t/\\lambda)^2$ with $c_0=\\sqrt{2kT/m}$ (Hadjiconstantinou 2000).',
          do: () => this.solver(0.4, 5, 100),
        },
        {
          title: 'Too few particles',
          say: 'Only four particles in a cell. Cells and steps are fine, but the noise is large: the arrows tremble and settle slowly. Only patience helps here, with more particles or more time steps. In very slow flows the noise can bury the whole signal. That is the weak point of the method.',
          more: 'The noise of the velocity is about $\\sqrt{kT/m}/\\sqrt{N_cM}$ after $M$ samples. The lower plot compares it with the run.',
          do: () => this.solver(0.5, 0.2, 4),
        },
        {
          title: 'Now it is your turn',
          say: 'Set the size of the cells, the time step and the number of particles yourself. Every setting that runs long enough leaves a point in the plot of the friction. Try to find the coarsest setting that is still right within two percent. Everybody who works with this method has to find this balance.',
          more: 'The curves in the plot follow from the leading errors in the viscosity, with slip at the walls. They hold for small cells and short steps.',
          do: () => this.solver(1, 0.5, 300),
        },
      ],
    },
  ];
  private mode: 'steps' | 'run' = 'steps';
  private playing = false;
  private rate = 1;
  private body!: HTMLElement;
  private pen!: Pen;
  private hold = 0;
  /** look closely at the marked cell */
  private close = false;
  /** result of the run, compared with the fine one */
  private verdict = '';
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
  private info!: HTMLElement;
  private lam = 1;
  private tau = 1;
  private pe: Plot | null = null;
  private carry: Float64Array | null = null;
  // running solver
  private run!: { sim: Dsmc; v0: number; warm: number };
  private par = { dx: 0.5, dt: 0.2, nc: 300, scheme: 'NTC' as Scheme, model: 'VHS' as CollisionModel };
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
      if (this.mode === 'steps') this.app.openTopic(...PLACE[this.stage >= 8 ? 1 : this.stage + 1]);
      else {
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
      do: () => this.app.openTopic('idea', 0),
    },
    { say: 'They fly for one short time step, straight ahead.', do: () => this.app.openTopic('cycle', 0) },
    {
      say: 'They are sorted into cells. Only neighbours in one cell may collide.',
      do: () => this.app.openTopic('cycle', 2),
    },
    {
      say: 'In each cell some pairs are picked at random. Fast pairs are more likely to be accepted. White lines are collisions, the others are dismissed.',
      do: () => this.app.openTopic('cycle', 4),
    },
    {
      say: 'The accepted pairs receive new directions. Momentum and energy are conserved in each collision.',
      do: () => this.app.openTopic('cycle', 5),
    },
    {
      say: 'After many repetitions the averages settle, and the temperature of the gas appears out of the noise.',
      do: () => this.app.openTopic('average', 1),
    },
    {
      say: 'The same method as a working solver. Cells larger than the mean free path carry momentum too far. The gas becomes too viscous.',
      do: () => this.app.openTopic('errors', 1),
    },
  ];
  /** Show one of the operations, with everything that comes before it. */
  private at(k: number, close = false): void {
    if (this.mode !== 'steps' || !this.stepBtns.length) this.setMode('steps');
    this.close = close;
    if (k === 7) this.s.resetSampling();
    this.jump(k);
    this.playing = true;
    this.aim();
  }
  /** Run the solver with cells and steps in units of the mean free path and the mean collision time. */
  private solver(dx: number, dt: number, nc: number): void {
    Object.assign(this.par, { dx, dt, nc });
    this.vary = dt > 1 ? 'dt' : 'dx';
    this.verdict = '';
    if (this.mode !== 'run' || !this.run) this.setMode('run');
    this.build();
    this.runPanel();
    this.playing = true;
    this.aim();
  }
  /** Turn the camera to what the step is about. */
  private aim(): void {
    const r = this.app.stage.rig,
      nar = this.app.narrow;
    if (this.mode === 'run') {
      [this.frame3.w, this.frame3.h] = [nar ? 11.2 : 12, 10];
      r.flyTo({ target: [0, -0.85, 0], yaw: nar ? 0.1 : 0.2, pitch: 0.08, dist: 17 }, 1.2);
    } else if (this.close) {
      const a = this.sel % NX,
        b = Math.floor(this.sel / NX);
      [this.frame3.w, this.frame3.h] = [3.4 * S, 2.5 * S];
      r.flyTo({ target: [(a + 0.5 - NX / 2) * S, (b + 0.5 - NY / 2) * S, 0], yaw: -0.1, pitch: 0.06, dist: 17 }, 1.2);
    } else {
      [this.frame3.w, this.frame3.h] = [12.4, 9];
      r.flyTo({ target: [0, 0, 0], yaw: -0.2, pitch: 0.12, dist: 17 }, 1.2);
    }
    this.app.layout();
  }

  enter(root: THREE.Group, panel: HTMLElement): void {
    void root;
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 50;
    SHARED.uFog0.value = 26;
    r.onTap = (x, y) => this.tap(x, y);
    this.pen = new Pen(this.app);
    this.body = h('div');
    this.stepBtns = [];
    panel.append(this.body);
  }
  exit(): void {
    this.pen.clear();
    this.stepBtns = [];
  }
  onLevel(): void {
    if (this.body) this.setMode(this.mode, true);
  }
  reset(): void {
    if (this.mode === 'steps') {
      this.at(this.stage, this.close);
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
      if (this.close) this.aim();
    }
  }
  private setMode(m: 'steps' | 'run', keep = false): void {
    this.mode = m;
    for (const p of this.plots) p.dispose();
    this.plots = [];
    this.pe = null;
    this.stepBtns = [];
    clear(this.body);
    if (!keep) this.app.world.depart(1.2);
    if (m === 'steps') {
      if (!this.s) this.start();
      this.stepPanel();
    } else {
      if (!this.run) this.build();
      this.runPanel();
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
      this.sel = this.telling();
    } else if (k === 7) {
      s.sample();
      this.nSamp++;
      s.steps++;
      s.time += s.dt;
    }
  }
  /** A cell in which some pairs were accepted and some dismissed, with lines that can be told apart. */
  private telling(): number {
    const s = this.s,
      n = new Map<number, PairTrace[]>();
    for (const q of this.pairs) {
      const a = q.cell % NX,
        b = Math.floor(q.cell / NX);
      if (a > 0 && a < NX - 1 && b > 0 && b < NY - 1) n.set(q.cell, [...(n.get(q.cell) ?? []), q]);
    }
    let best = this.sel,
      top = -1e9;
    for (const [c, P] of n) {
      const h = P.filter((q) => q.hit).length,
        m = P.length - h,
        mid = P.map((q, j) => {
          const t = WHERE[j % 5];
          return [s.x[q.i] + (s.x[q.j] - s.x[q.i]) * t, s.y[q.i] + (s.y[q.j] - s.y[q.i]) * t];
        });
      let near = 1;
      for (let i = 0; i < mid.length; i++)
        for (let k = 0; k < i; k++)
          near = Math.min(near, Math.hypot((mid[i][0] - mid[k][0]) * 0.4, mid[i][1] - mid[k][1]) / s.dx);
      const v = Math.min(h, 2) * 3 + Math.min(m, 2) * 2 - Math.max(0, h + m - 4) - (near < 0.13 ? 4 : 0);
      if (v > top) {
        top = v;
        best = c;
      }
    }
    return best;
  }
  private next(): void {
    let k = this.stage + 1;
    if (k > 8) k = 1;
    if (k === 1 && this.stage === 8) this.nSamp = this.s.samples;
    this.stage = k;
    this.f = this.hold = 0;
    this.act(k);
  }
  /** Bring the calculation to a chosen operation, doing whatever comes before it. */
  private jump(k: number): void {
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
        { type: 'button', class: 'stepb', onclick: () => this.app.openTopic(...PLACE[i]) },
        h('b', null, String(i + 1)),
        n,
      ),
    );
    this.info = h('div');
    const sc = choice<Scheme>({
      label: 'How pairs are picked',
      options: [
        { id: 'NTC', label: 'NTC', title: 'No time counter' },
        { id: 'MFS', label: 'MFS', title: 'Majorant frequency scheme' },
        { id: 'SBT', label: 'SBT', title: 'Simplified Bernoulli trials' },
      ],
      value: this.s.scheme,
      on: (v) => {
        this.s.scheme = v;
        this.par.scheme = v;
        this.at(this.stage, this.close);
      },
    });
    sc.el.dataset.min = '2';
    this.body.append(
      group(null, this.info),
      group('The nine operations', h('div', { class: 'steps' }, this.stepBtns)),
      group(null, buttons(button('Another time step', () => this.at(this.stage, this.close), 'main')), sc.el),
    );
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
    if (this.mode !== 'steps' || !this.info) return;
    this.stepBtns.forEach((b, i) => {
      b.classList.toggle('on', i === this.stage);
      b.setAttribute('aria-pressed', String(i === this.stage));
    });
    this.detail();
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
        this.info.append(row('Accepted', `${int(A)} (${((100 * A) / Math.max(1, this.pairs.length)).toFixed(0)} %)`));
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
    const dur = [1.6, 2.8, 2.4, 2.4, 1.6, 2, 2.4, 1.6, 1e9][k],
      pen = this.pen;
    if (this.playing && !w.travelling) {
      // an operation is shown again and again until the reader goes on
      if (this.f < 1) this.f = Math.min(1, this.f + (dt * Math.max(0.3, this.rate)) / dur);
      else if (k > 0 && k < 7 && (this.hold += dt) > (this.close ? 3 : 1.6)) this.f = this.hold = 0;
    }
    const f = this.f,
      e = f * f * (3 - 2 * f);
    if (k === 8 && this.playing) this.averaging(dt);
    pen.begin();
    const ink = INK,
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
        if (!act || (this.close && s.cell[i] !== this.sel)) a = 0.2;
        if (this.close) {
          const c = s.cell[i],
            far = Math.max(
              Math.abs((c % NX) - (this.sel % NX)),
              Math.abs(Math.floor(c / NX) - Math.floor(this.sel / NX)),
            );
          if (far > 1) r = 0;
          else if (c === this.sel) a = Math.max(a, act ? 1 : 0.55);
        }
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
      const show = k === 1 || (k === 2 && hitw) || (k === 6 && !this.close && accepted.has(i));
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
    if (this.close) {
      // the marked cell and its neighbours
      const a = this.sel % NX,
        b = Math.floor(this.sel / NX);
      for (let q = Math.max(0, b - 1); q <= Math.min(NY - 1, b + 1); q++)
        for (let p = Math.max(0, a - 1); p <= Math.min(NX - 1, a + 1); p++)
          w.lines.box(x0 + p * S, y0 + q * S, zb, x0 + (p + 1) * S, y0 + (q + 1) * S, zf, dim, 0.3, 1);
    } else {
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
    }
    if (k >= 3 && k <= 6) {
      const a = this.sel % NX,
        b = Math.floor(this.sel / NX);
      w.over.box(x0 + a * S, y0 + b * S, zb, x0 + (a + 1) * S, y0 + (b + 1) * S, zf, ink, 0.95, 1.8, true);
    }
    if (k === 4 || k === 5)
      for (const q of this.pairs) {
        if (this.close && q.cell !== this.sel) continue;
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
          k === 5 && q.hit ? (this.close ? 3.4 : 2.2) : this.close ? 2.2 : 1.3,
        );
      }
    this.tiles(k, e);
    if (this.close && !w.travelling) this.drawPairs(k, e, X, Y, Z);
    for (let c = 0; c < s.nc; c++) {
      if (!((k === 3 && f * s.nc > c) || k === 7 || k === 8)) continue;
      const t =
        k === 3 ? String(s.start[c + 1] - s.start[c]) : `${Math.round(s.field(c).T)}${this.app.narrow ? '' : ' K'}`;
      pen.text(`c${c}`, t, [x0 + ((c % NX) + 0.5) * S, y0 + (Math.floor(c / NX) + 0.86) * S, zf], 'cellno', {
        cell: true,
      });
    }
    if (!this.close) {
      pen.text('hot', '<b>hot wall</b>, slides to the right', [0, y1 + 0.42, 0], 'warm');
      pen.arrow([2.9, y1 + 0.42, 0], [4.5, y1 + 0.42, 0], hex(C.hot), 1, 3, 13);
      pen.text('cold', '<b>cold wall</b>', [0, y0 - 0.42, 0], 'cool');
    }
    pen.end();
    w.ghost.commit(0);
  }
  /** The pairs of the marked cell, with their probabilities or with their velocities before and after. */
  private drawPairs(
    k: number,
    e: number,
    X: (x: number) => number,
    Y: (y: number) => number,
    Z: (z: number) => number,
  ): void {
    const s = this.s,
      pen = this.pen,
      P = this.pairs.filter((q) => q.cell === this.sel),
      a = this.sel % NX,
      b = Math.floor(this.sel / NX),
      at = (i: number): P3 => [X(s.x[i]), Y(s.y[i]), Z(s.z[i])];
    pen.text(
      'cell',
      k === 4
        ? `<b>${P.length} ${P.length === 1 ? 'pair' : 'pairs'}</b> picked among ${s.start[this.sel + 1] - s.start[this.sel]} particles`
        : k === 5
          ? `<b>${P.filter((q) => q.hit).length}</b> of ${P.length} pairs collide`
          : 'faint: <b>before</b>, bright: <b>after</b>',
      [(a + 0.5 - NX / 2) * S, (b + 1 - NY / 2) * S, S / 2],
      '',
      { dy: -15 },
    );
    P.slice(0, 7).forEach((q, j) => {
      const u = at(q.i),
        v = at(q.j),
        t = WHERE[j % 5],
        m: P3 = [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
      if (k === 5)
        pen.text(
          `p${j}`,
          e > 0.75 ? (q.hit ? `<b>${q.p.toFixed(2)}: collides</b>` : `${q.p.toFixed(2)}: no`) : q.p.toFixed(2),
          m,
          `num${q.hit || e < 0.75 ? '' : ' dim'}`,
        );
      if (k === 6 && q.hit)
        for (const [i, p] of [
          [q.i, u],
          [q.j, v],
        ] as [number, P3][]) {
          const c = 0.0014 * S;
          pen.arrow(p, [p[0] + this.vx[i] * c, p[1] + this.vy[i] * c, p[2] + this.vz[i] * c], LINE, 0.55, 2.2, 11);
          if (e > 0.02)
            pen.arrow(
              p,
              [
                p[0] + (this.vx[i] + (s.vx[i] - this.vx[i]) * e) * c,
                p[1] + (this.vy[i] + (s.vy[i] - this.vy[i]) * e) * c,
                p[2] + (this.vz[i] + (s.vz[i] - this.vz[i]) * e) * c,
              ],
              INK,
              1,
              3.4,
              14,
            );
        }
    });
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
    this.given = [];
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
        max: 1000,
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
      group(null, this.R.P.el, this.pf.el),
      group(null, a.el, b.el, c.el, sc.el, mo.el),
      group(null, this.pp.el),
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
      let k = Math.max(1, Math.round((r.warm > 0 ? 30 : 12) * this.rate));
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
      cb = cMean(s.gas.m, T0);
    for (let j = 0; j < show; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * 8, (s.y[i] / s.Ly - 0.5) * 5, (s.z[i] / s.Lz - 0.5) * 5, 0.036);
      SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
      w.tc[4 * j + 3] = 1;
    }
    w.commit(dt, show);
    w.ghost.commit(0);
    const pen = this.pen,
      ny = s.ny,
      al = Math.min(0.75, 16 / ny),
      Y = (q: number) => (q - 0.5) * 5,
      Z = 2.5,
      f = 2.6 / UW;
    pen.begin();
    w.lines.box(-4, -2.5, -2.5, 4, 2.5, 2.5, LINE, 0.45, 1);
    for (let j = 1; j < ny; j++) {
      pen.line([-4, Y(j / ny), Z], [4, Y(j / ny), Z], LINE, al, 1.1, pen.lines);
      pen.line([4, Y(j / ny), Z], [4, Y(j / ny), -Z], LINE, al, 1.1, pen.lines);
    }
    for (const sg of [1, -1]) {
      pen.line([-4.2, sg * 2.56, Z], [4.2, sg * 2.56, Z], INK, 0.95, 3);
      pen.arrow([sg * 1.2, sg * 2.86, Z], [sg * 3, sg * 2.86, Z], hex(C.hot), 1, 3, 13);
    }
    // the correct profile and the measured one
    const FP = fine(this.par.model).profile,
      ref: P3[] = [];
    for (let j = 0; j < FP.y.length; j++) ref.push([FP.u[j] * r.v0 * f, Y(FP.y[j]), Z]);
    pen.path(ref, hex(C.boltz), 1, 2.4);
    if (s.samples > 2) {
      const nb = Math.min(ny, 20);
      for (let b = 0; b < nb; b++) {
        let n = 0,
          u = 0;
        const a0 = Math.floor((b * ny) / nb),
          a1 = Math.floor(((b + 1) * ny) / nb);
        for (let c = a0; c < a1; c++) {
          n += s.M[c * 14];
          u += s.M[c * 14 + 1];
        }
        const y = Y((a0 + a1) / 2 / ny),
          x = (u / Math.max(1, n)) * f;
        if (Math.abs(x) > 0.04) pen.arrow([0, y, Z], [x, y, Z], INK, 0.95, 2.4, 10);
      }
    }
    pen.line([0, -2.5, Z], [0, 2.5, Z], LINE, 0.8, 1.1);
    if (this.verdict) pen.text('verdict', this.verdict, [0, 3.35, Z], 'big');
    // three lengths side by side, in free paths
    const x0 = -1.7,
      bar = (k: string, name: string, v: number, y: number, c: ArrayLike<number>) => {
        const l = Math.min(6, v) * 0.95;
        pen.line([x0, y, Z], [x0 + l, y, Z], c, 1, 7);
        pen.text(`b${k}`, name, [x0, y, Z], '', { align: 'r', dx: -9 });
        pen.text(`v${k}`, v < 9.95 ? v.toFixed(v < 1 ? 2 : 1) : int(v), [x0 + l, y, Z], 'num dim', {
          align: 'l',
          dx: 8,
        });
      },
      bad = hex(C.loss),
      p = this.par;
    bar('l', '<b>free path</b>', 1, -3.4, hex(C.hot));
    bar('x', `size of a cell`, 20 / ny, -3.95, 20 / ny > 1.05 ? bad : INK);
    bar('t', `flight in one step`, p.dt, -4.5, p.dt > 1.05 ? bad : INK);
    pen.text('nc', `<b>${fmt(s.n / ny, 2)}</b> particles in a cell`, [0, -5.05, Z], s.n / ny < 8 ? 'loss' : '');
    pen.end();
  }
  private cost = 0;
  /** momentum given to the walls and time, whenever the instruments are read */
  private given: { p: number; t: number }[] = [];
  /** Friction relative to the fine run, and its standard error from the scatter of the readings. */
  private friction(): { P: number; e: number } {
    const s = this.run.sim,
      A = s.Lx * s.Lz,
      a = s.surf[2],
      b = s.surf[3];
    let p = 0;
    for (let k = 0; k < a.length; k += 5) p += a[k + 1];
    for (let k = 0; k < b.length; k += 5) p -= b[k + 1];
    const f = s.Fnum / (2 * A) / (N0 * s.gas.m * this.run.v0 ** 2) / fine(this.par.model).pxy,
      G = this.given;
    if (s.surfTime > (G[G.length - 1]?.t ?? 0)) G.push({ p, t: s.surfTime });
    let m = 0,
      v = 0;
    const q = G.slice(1).map((g, i) => (f * (g.p - G[i].p)) / (g.t - G[i].t));
    for (const x of q) m += x / q.length;
    for (const x of q) v += (x - m) ** 2;
    return { P: Math.abs((f * p) / s.surfTime), e: q.length > 4 ? Math.sqrt(v / (q.length - 1) / q.length) : 1 };
  }
  private runUI(): void {
    const r = this.run,
      s = r.sim,
      ny = s.ny;
    this.R.t.set(`${fmt(this.cost, 2)} ms`, 'used for the calculation in this frame');
    if (r.warm > 0) {
      this.R.P.set('–', `settling, ${r.warm} steps to go`);
      this.verdict = 'The flow is still settling';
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
    const off = (F.P - 1) * 100,
      se = F.e * 100;
    this.verdict =
      se > 6 && Math.abs(off) < 3 * se
        ? 'Averaging: the noise is still large'
        : Math.abs(off) < Math.max(2.5, 2.5 * se)
          ? `<b>Friction: right within ${Math.max(1, Math.ceil(Math.max(Math.abs(off), se)))} %</b>`
          : `<b>Friction: ${Math.abs(off).toFixed(0)} % ${off > 0 ? 'too high' : 'too low'}</b>`;
    if (M > 20)
      this.R.P.set(
        `${(F.P - 1) * 100 >= 0 ? '+' : '−'}${Math.abs((F.P - 1) * 100).toFixed(1)} %`,
        `with an uncertainty of ${se < 60 ? se.toFixed(1) : 'more than 50'} %`,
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

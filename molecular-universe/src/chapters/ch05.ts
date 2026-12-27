/** Chapter 5. The Boltzmann equation: every term as an experiment, in physical and in velocity space. */
import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { C, SIGNED, SPEED, THERMAL, hex } from '../engine/colors';
import { HeightField, cubic2 } from '../engine/surface';
import { SHARED } from '../engine/cloud';
import {
  button,
  buttons,
  choice,
  colorbar,
  group,
  para,
  readout,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot } from '../ui/plot';
import { clear, fmt, h, int } from '../ui/dom';
import { rich, tex } from '../ui/tex';
import { Dsmc } from '../physics/dsmc';
import { solveCouette, deltaFromKn, type Dvm1dResult } from '../physics/dvm1d';
import { GASES, cMean, dHS, mfpHS } from '../physics/gases';
import { ATM, KB } from '../physics/constants';
import { startFrom, slab, N0, T0 } from '../solvers/cases';
import { run, type Job } from '../solvers/run';
import type { RelaxFrame } from '../solvers/jobs';
import type { LabelHandle } from '../engine/stage';
import { GasBox } from '../app/gasbox';

type Focus =
  'f' | 'phase' | 'rate' | 'stream' | 'force' | 'collide' | 'gain' | 'moments' | 'invariants' | 'chaos' | 'equil';
type Scene = 'slab' | 'phase' | 'relax' | 'md';
const SCENE: Record<Focus, Scene> = {
  f: 'slab',
  moments: 'slab',
  phase: 'phase',
  rate: 'phase',
  stream: 'phase',
  force: 'phase',
  collide: 'relax',
  gain: 'relax',
  invariants: 'relax',
  equil: 'relax',
  chaos: 'md',
};
const NAMES: Record<Focus, string> = {
  f: 'Distribution f',
  phase: 'Phase space',
  rate: 'Rate of change',
  stream: 'Streaming',
  force: 'Force',
  collide: 'Collisions',
  gain: 'Gain and loss',
  moments: 'Moments',
  invariants: 'Invariants',
  chaos: 'Molecular chaos',
  equil: 'Equilibrium',
};
const ink = [0.93, 0.96, 0.98],
  line = [0.66, 0.75, 0.85];

const TEXT: Record<Focus, [string, string, string]> = {
  f: [
    'Pick a small volume and collect the velocities of the molecules inside. Each velocity becomes a point on the right. The density of points is the **distribution function**. Move the volume and the cloud changes: warmer gas gives a wider cloud, moving gas a shifted one.',
    '$f(\\mathbf x,\\mathbf v,t)$ is the number of molecules per unit volume of space **and** per unit volume of velocity. On the left you choose $\\mathbf x$. On the right you see $f$ as a function of $\\mathbf v$ at that point.',
    'The cloud is a histogram of simulators collected in the probe over recent time steps, so it estimates $f$ averaged over a small $\\Delta\\mathbf x$ and $\\Delta t$. Near a wall it is made of two halves: molecules that come from the gas and molecules that have just left the wall. A local Maxwellian cannot represent that.',
  ],
  phase: [
    'A molecule needs six numbers: three for where it is and three for how it moves. So the gas lives in a space of six dimensions. We can draw three of them. On the right, sideways is position, upwards is velocity.',
    'Each molecule is **one point in six-dimensional phase space**, $(x,y,z,v_x,v_y,v_z)$. The right-hand view keeps $x$, $v_x$ and, in depth, $v_y$. All three processes in the equation are movements in this space.',
    'Flight and force move points continuously, and the flow is incompressible: $\\nabla_{\\mathbf x}\\!\\cdot\\mathbf v+\\nabla_{\\mathbf v}\\!\\cdot\\mathbf a=0$ (Liouville). Collisions are different. They make points jump at fixed $\\mathbf x$ from one velocity to another.',
  ],
  rate: [
    'Look at one small cell, the box drawn on the right. Molecules enter and leave it. The first term is how fast their number changes.',
    'The local rate of change $\\partial f/\\partial t$ is what is left when streaming, force and collisions are added up in one fixed cell of phase space. The plot counts the molecules in that cell.',
    'In a steady flow $\\partial f/\\partial t=0$ although molecules come and go all the time. Here the gas spreads from a slab, so the count first rises and then relaxes. The noise is the counting noise of the simulators, $\\sqrt N$.',
  ],
  stream: [
    'Without collisions every molecule keeps its velocity. Fast ones run ahead, slow ones lag, and the pattern on the right is drawn out sideways like a pack of cards.',
    '$\\mathbf v\\cdot\\nabla_{\\mathbf x}f$ carries $f$ along straight lines. In phase space each layer of constant $v_x$ slides sideways at its own speed. The pattern shears, and its area does not change.',
    'The solution is $f(\\mathbf x,\\mathbf v,t)=f_0(\\mathbf x-\\mathbf vt,\\mathbf v)$. Filaments become ever thinner and never disappear. The density nevertheless becomes uniform, because it is an integral over $\\mathbf v$. This is phase mixing, not relaxation: $H$ stays constant.',
  ],
  force: [
    'A steady push changes every velocity by the same amount each second. On the right the whole pattern rises.',
    '$\\mathbf a\\cdot\\nabla_{\\mathbf v}f$ moves $f$ through velocity space at the speed $\\mathbf a$. For gravity, $\\mathbf a=\\mathbf g$ and all molecules are treated alike.',
    'Together with flight the paths in this plane are parabolas, $v_x=v_0+at$. At the closed end the gas piles up, and with collisions it would settle into the barometric law, $n\\propto e^{max/kT}$. For ordinary gravity the velocity gained over one mean free path is a few parts in $10^{12}$ of the thermal speed, which is why the term is usually dropped.',
  ],
  collide: [
    'Here space is uniform, so only collisions act. Two streams run against each other. Every collision takes two molecules out of the streams and puts them somewhere else. **Amber** marks velocities that gain molecules, **cyan** those that lose them.',
    '$Q(f,f)$ is the net number of molecules scattered into velocity $\\mathbf v$ per unit time. The surface is $f(v_x,v_y)$, summed over $v_z$, and its colour is $Q$. The streams lose, the space between them gains, until the surface is a Maxwellian and the colour is gone.',
    "$$Q(f,f)=\\iint B\\,(f'f'_*-ff_*)\\,d\\Omega\\,d\\mathbf v_*$$ This is the full hard-sphere operator, evaluated by a fast spectral method on a grid of $32^3$ velocities in your browser. On the left, DSMC solves the same problem with particles. Time is in mean collision times.",
  ],
  gain: [
    'Left, the molecules that leave each velocity per second. Right, those that arrive. At first the two landscapes are quite different. Watch them grow alike.',
    'The operator is a difference of two positive terms, $Q=Q^+-\\nu f$. **Loss** is a collision frequency times $f$. **Gain** collects what other collisions deliver. The gain is smooth even when $f$ is not.',
    '$\\nu(\\mathbf v)=\\int\\sigma_T\\,|\\mathbf v-\\mathbf v_*|f_*\\,d\\mathbf v_*$ grows with speed for hard spheres. The gain is an average over spheres in velocity space, which explains its smoothing. Written as $Q^+-\\nu f$, the equation can be integrated along characteristics, as in the exponential form used by deterministic solvers.',
  ],
  moments: [
    'Density, wind, temperature, friction: all of them are simple sums over the cloud. Choose one and see how much each molecule contributes.',
    'Macroscopic quantities are **moments** of $f$: integrals of $f$ times a weight. Colour shows the weight of each molecule, amber for positive and cyan for negative contributions. For a Maxwellian the coloured parts of $P_{xy}$ and $q_y$ cancel.',
    '$$n=\\!\\int\\! f,\\quad n\\mathbf u=\\!\\int\\!\\mathbf vf,\\quad \\tfrac32nkT=\\!\\int\\!\\tfrac m2c^2f,\\quad P_{ij}=m\\!\\int\\! c_ic_jf,\\quad q_i=\\!\\int\\!\\tfrac m2c^2c_if$$ with $\\mathbf c=\\mathbf v-\\mathbf u$. Navier–Stokes keeps the first three and replaces the last two by gradients. That replacement is what fails in a rarefied gas.',
  ],
  invariants: [
    'Collisions reshuffle velocities but cannot create or destroy molecules, momentum or energy. Summed over all velocities, gains and losses cancel exactly.',
    'Mass, momentum and energy are **collision invariants**: $\\int\\psi\\,Q\\,d\\mathbf v=0$ for $\\psi=1,\\mathbf v,v^2$. That is why the equations of fluid mechanics are conservation laws.',
    'The table shows the five integrals of the computed $Q$, before and after a projection that removes the small error of the discrete operator. Any other $\\psi$ gives a non-zero integral: stress and heat flux are not conserved, they relax.',
  ],
  chaos: [
    'Boltzmann assumed that two molecules about to collide know nothing of each other. Is that true? On the left real trajectories are computed without any such assumption, and we count.',
    'The collision term contains $f(\\mathbf v)f(\\mathbf v_*)$, a product, as if the two velocities were independent draws. This is **molecular chaos**. The plot compares collisions counted in molecular dynamics with the number that the product predicts.',
    'The Stosszahlansatz is the only place where the direction of time enters. It concerns velocities before a collision. After it, the pair is correlated. In a dilute gas those correlations are carried away before the two meet again. Lanford (1975) proved the limit rigorously for hard spheres and short times. At this density the finite size of the spheres adds 0.2 % to the count (Enskog).',
  ],
  equil: [
    'The Maxwellian is the one shape that collisions leave alone. They go on as fast as before, and nothing changes any more.',
    'In equilibrium gain and loss balance at **every** velocity, so $Q=0$. Boltzmann’s $H$ has reached its minimum.',
    "$Q(f,f)=0$ exactly when $\\ln f$ is a sum of collision invariants, $\\ln f=a+\\mathbf b\\cdot\\mathbf v+cv^2$, which is a Maxwellian. Detailed balance holds pair by pair: $f'f'_*=ff_*$.",
  ],
};

/** Chapter 5: the equation, term by term, with physical space on the left and velocity space on the right. */
export class BoltzmannChapter extends Chapter {
  readonly id = 'boltzmann-equation';
  readonly title = 'The Boltzmann equation';
  readonly short = 'The equation';
  readonly blurb =
    'The centre of the whole subject. Touch any term of the equation and see what it does to the molecules.';
  readonly story: Record<Level, string> = {
    1: `One equation describes how a gas of countless molecules changes. It has only three ideas: molecules **fly**, forces **push** them, and collisions **reshuffle** them.

Touch a term of the equation above the scene. On the left you see molecules in space. On the right you see the same molecules by velocity.`,
    2: `The unknown is not a density or a velocity field. It is the **distribution function** $f(\\mathbf x,\\mathbf v,t)$, the density of molecules in space and velocity together.

Select a term above the scene, or a concept in the list on the right. Physical space is on the left, velocity space or phase space on the right, and both show the same particles.`,
    3: `Select a term or a concept. Four calculations stand behind the views: DSMC of a sheared and heated gas layer, DSMC of a released slab, a **spectral solution of the full collision operator** for two opposing streams together with its DSMC counterpart, and molecular dynamics for the test of molecular chaos.

All of them run in your browser.`,
  };
  readonly compact = true;
  private focus: Focus = 'f';
  private scene: Scene | null = null;
  private playing = true;
  private rate = 1;
  private root!: THREE.Group;
  private body!: HTMLElement;
  private eqEl!: HTMLElement;
  private focusCtl!: { set: (v: Focus, s?: boolean) => void };
  private labels: Record<string, LabelHandle> = {};
  private tUI = 0;
  private R: Record<string, Readout> = {};
  // sheared layer
  private slab: ReturnType<typeof slab> | null = null;
  private ref: Dvm1dResult | null = null;
  private probe = { x: 0, y: 0.82 };
  private ring = new Float32Array(3 * 3000);
  private ringN = 0;
  private ringI = 0;
  private psi: 'n' | 'u' | 'T' | 'P' | 'q' = 'P';
  private acc = new Float64Array(14);
  private pf: Plot | null = null;
  private warm = 0;
  private cProbe: Control | null = null;
  // released slab in phase space
  private ph: { sim: Dsmc; L: number; v0: number } | null = null;
  private coll = true;
  private acc1 = 0;
  private cell = { x: 0.72, v: 0.9 };
  private hist: { t: number[]; n: number[] } = { t: [], n: [] };
  private pr: Plot | null = null;
  // two streams
  private job: Job | null = null;
  private frames: RelaxFrame[] = [];
  private hf: HeightField | null = null;
  private hg: HeightField | null = null;
  private tau = 0;
  private rx: { sim: Dsmc; v0: number; tc: number } | null = null;
  private jumps: { a: number[]; b: number[]; t: number }[] = [];
  private pH: Plot | null = null;
  private total = 4;
  private steps = 48;
  private inv!: HTMLElement;
  // molecular dynamics
  private md: GasBox | null = null;
  private pred = 0;
  private cnt = 0;
  private ratio: { t: number[]; r: number[] } = { t: [], r: [] };
  private pc: Plot | null = null;
  private pairs: { x: number; y: number }[] = [];
  private lastT = 0;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
      if (this.playing && this.scene === 'relax' && this.tau >= this.total) this.tau = 0;
    },
    rate: {
      min: 0.1,
      max: 6,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
    clock: () =>
      this.scene === 'relax'
        ? `${this.tau.toFixed(2)} collision times`
        : this.scene === 'md' && this.md
          ? `${fmt(this.md.md.time, 3)} ps`
          : '',
  };
  tour: TourStep[] = [
    {
      say: 'This is Boltzmann’s equation of 1872. The left side describes how molecules move, the right side how they collide. The gas on the left of the scene is heated from above and dragged by its walls.',
      do: () => this.setFocus('f'),
    },
    {
      say: 'Streaming. With collisions switched off each molecule keeps its velocity, and in phase space the pattern shears.',
      do: () => this.setFocus('stream'),
    },
    {
      say: 'Force. A constant push lifts the whole pattern along the velocity axis.',
      do: () => this.setFocus('force'),
    },
    {
      say: 'Collisions. Two streams scatter off one another. The colour is the collision integral, computed from the full equation: amber gains, cyan loses.',
      do: () => this.setFocus('collide'),
    },
    {
      say: 'When gain equals loss at every velocity, the shape stops changing. That shape is Maxwell’s.',
      do: () => this.setFocus('equil'),
    },
    {
      say: 'And this is where fluid mechanics comes from. Stress and heat flux are sums over the cloud, with positive and negative parts that do not quite cancel.',
      do: () => this.setFocus('moments'),
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    this.root = root;
    const r = this.app.stage.rig;
    r.min = 6;
    r.max = 60;
    const nar = this.app.stage.width < this.app.stage.height;
    r.flyTo({ target: [0, nar ? -0.3 : 1.0, 0], yaw: 0.0, pitch: 0.2, dist: nar ? 42 : 22.5 }, 1.5);
    SHARED.uFog0.value = 30;
    r.onTap = (x, y) => this.tap(x, y);
    const T = (k: string, s: string) => `\\htmlData{term=${k}}{${s}}`;
    this.eqEl = this.app.addExtra(
      h('div', {
        class: 'bigeq',
        html: tex(
          `${T('rate', '\\dfrac{\\partial f}{\\partial t}')}\\;+\\;${T('stream', '\\mathbf v\\cdot\\nabla_{\\!\\mathbf x}f')}\\;+\\;${T('force', '\\mathbf a\\cdot\\nabla_{\\!\\mathbf v}f')}\\;=\\;${T('collide', 'Q(f,f)')}`,
          true,
        ),
      }),
    );
    for (const e of this.eqEl.querySelectorAll<HTMLElement>('[data-term]')) {
      const k = e.dataset.term as Focus;
      e.tabIndex = 0;
      e.setAttribute('role', 'button');
      e.setAttribute('aria-label', NAMES[k]);
      e.addEventListener('click', () => this.setFocus(k));
      e.addEventListener('keydown', (q) => {
        if (q.key === 'Enter' || q.key === ' ') {
          q.preventDefault();
          q.stopPropagation();
          this.setFocus(k);
        }
      });
    }
    const c = choice<Focus>({
      label: 'Look at',
      wrap: true,
      options: (
        [
          'f',
          'phase',
          'rate',
          'stream',
          'force',
          'collide',
          'gain',
          'equil',
          'moments',
          'invariants',
          'chaos',
        ] as Focus[]
      ).map((id) => ({ id, label: NAMES[id] })),
      value: this.focus,
      on: (v) => this.setFocus(v),
    });
    this.focusCtl = c;
    this.body = h('div');
    panel.append(group(null, c.el), this.body);
    this.setFocus(this.focus);
  }
  exit(): void {
    this.job?.stop();
    this.job = null;
    this.frames = [];
    this.slab = null;
    this.ph = null;
    this.rx = null;
    this.md = null;
    this.hf = this.hg = null;
    this.scene = null;
    this.labels = {};
  }
  onLevel(): void {
    if (this.body) this.setFocus(this.focus);
  }
  reset(): void {
    const s = this.scene;
    this.scene = null;
    if (s === 'relax') {
      this.tau = 0;
      this.rx = null;
    }
    if (s === 'phase') this.ph = null;
    if (s === 'slab') this.slab = null;
    if (s === 'md') this.md = null;
    this.setFocus(this.focus);
    this.playing = true;
  }

  setFocus(f: Focus): void {
    this.focus = f;
    this.focusCtl?.set(f, true);
    for (const e of this.eqEl.querySelectorAll<HTMLElement>('[data-term]')) {
      const on =
        e.dataset.term === f ||
        (f === 'gain' || f === 'invariants' || f === 'equil' || f === 'chaos' ? e.dataset.term === 'collide' : false);
      e.classList.toggle('on', on);
      e.setAttribute('aria-pressed', String(on));
    }
    const s = SCENE[f];
    if (s !== this.scene) {
      this.leave();
      this.scene = s;
      this.app.world.depart(1.3);
    }
    this.build();
    const L = this.app.level.value;
    clear(this.body);
    for (const p of this.plots) p.dispose();
    this.plots = [];
    this.pf = this.pr = this.pH = this.pc = null;
    this.body.append(
      group(
        NAMES[f],
        ...TEXT[f][L - 1]
          .split(/(?=\$\$[^$]+\$\$)|(?<=\$\$[^$]+\$\$)/)
          .filter((q) => q.trim())
          .map((q) => (q.startsWith('$$') ? h('div', { class: 'eq', html: rich(q) }) : para(q.trim()))),
      ),
    );
    if (s === 'slab') this.slabPanel();
    else if (s === 'phase') this.phasePanel();
    else if (s === 'relax') this.relaxPanel();
    else this.mdPanel();
    this.app.syncTransport();
  }
  private leave(): void {
    for (const k in this.labels) this.labels[k].remove();
    this.labels = {};
    if (this.hf) {
      this.root.remove(this.hf.mesh);
      this.hf = null;
    }
    if (this.hg) {
      this.root.remove(this.hg.mesh);
      this.hg = null;
    }
    const w = this.app.world;
    w.over.clear();
    w.over.commit();
    w.ghost.commit(0);
  }
  private lab(k: string, html: string, x: number, y: number, z: number, cls = ''): LabelHandle {
    let l = this.labels[k];
    if (!l || !l.el.isConnected) l = this.labels[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
    l.at.set(x, y, z);
    l.show = true;
    return l;
  }
  private build(): void {
    const q = this.app.stage.quality;
    if (this.scene === 'slab' && !this.slab) {
      this.slab = slab({ Kn: 0.12, Uw: 210, Tl: 220, Th: 440, N: Math.min(26000, q.simulators), cells: 40, seed: 9 });
      const v0 = this.slab.v0;
      this.ref = solveCouette({
        delta: deltaFromKn(0.12, 0.81),
        omega: 0.81,
        Pr: 2 / 3,
        wall0: { T: 220 / T0, U: -210 / v0 },
        wall1: { T: 440 / T0, U: 210 / v0 },
        ny: 81,
        nv: 32,
        tol: 1e-6,
        maxIter: 400,
      });
      startFrom(this.slab.sim, v0, this.ref);
      this.warm = 260;
      this.ringN = this.ringI = 0;
      this.acc.fill(0);
    }
    if (this.scene === 'phase') {
      if (this.focus === 'stream') this.coll = false;
      else if (this.focus === 'force') this.coll = false;
      else this.coll = true;
      this.acc1 = this.focus === 'force' ? 0.9 : 0;
      this.newPhase();
    }
    if (this.scene === 'relax') {
      if (!this.job && !this.frames.length) this.startRelax();
      if (!this.rx) this.newStreams();
      if (!this.hf) {
        this.hf = new HeightField(56, 56, 7.4, 7.4);
        this.hf.mesh.position.set(5.0, -2.6, 0);
        this.root.add(this.hf.mesh);
      }
      const two = this.focus === 'gain';
      if (two && !this.hg) {
        this.hg = new HeightField(56, 56, 7.4, 7.4);
        this.hg.mesh.position.set(-5.0, -2.6, 0);
        this.root.add(this.hg.mesh);
      }
      if (!two && this.hg) {
        this.root.remove(this.hg.mesh);
        this.hg = null;
      }
      if (this.focus === 'equil') this.tau = Math.max(this.tau, this.total * 0.75);
      else if (this.tau >= this.total) this.tau = 0;
      this.playing = true;
      for (const k in this.labels) this.labels[k].remove();
      this.labels = {};
    }
    if (this.scene === 'md' && !this.md) {
      this.md = new GasBox({
        comps: [{ gas: GASES.Ar, x: 1 }],
        T: 293.15,
        n: ATM / (KB * 293.15),
        N: Math.min(5000, q.molecules),
        seed: 5,
        size: 6.4,
      });
      this.pred = this.cnt = 0;
      this.ratio = { t: [], r: [] };
      this.pairs = [];
      this.lastT = 0;
      const md = this.md.md;
      const old = new Float32Array(md.n * 3);
      const save = (i: number) => {
        old[3 * i] = md.vx[i];
        old[3 * i + 1] = md.vy[i];
        old[3 * i + 2] = md.vz[i];
      };
      for (let i = 0; i < md.n; i++) save(i);
      md.onCollision = (i, j) => {
        this.cnt++;
        this.pairs.push({ x: old[3 * i], y: old[3 * j] });
        if (this.pairs.length > 2600) this.pairs.shift();
        save(i);
        save(j);
      };
    }
  }

  // ---- a sheared and heated layer -----------------------------------------------------------------
  private slabPanel(): void {
    this.cProbe = slider({
      label: 'Height of the volume',
      min: 0.06,
      max: 0.94,
      value: this.probe.y,
      step: 0.01,
      format: (v) => `${v.toFixed(2)} of the gap`,
      on: (v) => {
        this.probe.y = v;
        this.clearProbe();
      },
    });
    const g = group(null, this.cProbe.el, para('Or tap the gas to place it.', 'hint'));
    if (this.focus === 'moments') {
      const c = choice({
        label: 'Moment',
        wrap: true,
        options: [
          { id: 'n', label: 'Density' },
          { id: 'u', label: 'Velocity' },
          { id: 'T', label: 'Temperature' },
          { id: 'P', label: 'Shear stress' },
          { id: 'q', label: 'Heat flux' },
        ],
        value: this.psi,
        on: (v) => {
          this.psi = v as typeof this.psi;
        },
      });
      this.R = {
        v: readout('Sum over this cloud', '', { big: true }),
        r: readout('Kinetic model solution at this height'),
        w: readout('Weight of a molecule'),
      };
      this.body.append(
        group(null, c.el, this.R.v.el, this.R.r.el, this.R.w.el),
        g,
        group(
          'Colour',
          colorbar(
            SIGNED.gradient(),
            [
              { p: 0, t: 'negative' },
              { p: 0.5, t: '0' },
              { p: 1, t: 'positive' },
            ],
            'Contribution',
          ),
        ),
      );
    } else {
      this.R = {
        n: readout('Density', '× mean', { sym: 'n' }),
        u: readout('Flow velocity', 'm/s', { sym: 'u_x' }),
        T: readout('Temperature', 'K', { sym: 'T' }),
      };
      this.pf = new Plot({
        title: 'Distribution inside the volume',
        x: { label: 'Velocity component (m/s)', min: -1000, max: 1000 },
        y: { label: 'Probability per m/s', min: 0 },
        height: 160,
      });
      this.plots.push(this.pf);
      this.body.append(g, group(null, this.pf.el, this.R.n.el, this.R.u.el, this.R.T.el));
    }
    this.badge = {
      kind: 'simulator',
      text: `**Each point is a simulator.** ${int(this.slab!.sim.n)} of them stand for argon between two walls, Kn = 0.12. Right: velocities of those inside the small volume.`,
    };
    this.app.setBadge(this.badge);
  }
  private clearProbe(): void {
    this.ringN = this.ringI = 0;
    this.acc.fill(0);
  }
  private tap(cx: number, cy: number): void {
    if (this.scene !== 'slab') return;
    const ray = this.app.stage.ray(cx, cy),
      p = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) return;
    const x = (p.x + 5) / 8 + 0.0,
      y = (p.y + 0.0) / 5 + 0.5;
    if (x > -0.5 && x < 0.5 && y > 0 && y < 1) {
      this.probe.x = Math.max(-0.38, Math.min(0.38, x));
      this.probe.y = Math.max(0.06, Math.min(0.94, y));
      this.cProbe?.set(this.probe.y, true);
      this.clearProbe();
    }
  }
  private drawSlab(dt: number): void {
    const S = this.slab!,
      s = S.sim,
      w = this.app.world,
      v0 = S.v0;
    if (this.playing) {
      const n = this.warm > 0 ? 6 : Math.max(1, Math.round(2 * this.rate));
      for (let i = 0; i < n; i++) {
        s.step(this.warm <= 0 && i === n - 1 ? () => this.collect() : false);
        if (this.warm > 0) this.warm--;
      }
    }
    const show = Math.min(5200, s.n),
      st = Math.floor(s.n / show),
      cb = cMean(s.gas.m, 320);
    let n = 0;
    w.lines.clear();
    w.over.clear();
    const P = this.probe,
      hx = 0.13,
      hy = 0.055,
      hz = 0.26;
    for (let i = 0; i < show; i++) {
      const k = i * st,
        X = s.x[k] / s.Lx - 0.5,
        Y = s.y[k] / s.Ly,
        Z = s.z[k] / s.Lz - 0.5;
      const inP = Math.abs(X - P.x) < hx / 1.6 && Math.abs(Y - P.y) < hy && Math.abs(Z) < hz;
      w.put(n, X * 8 - 5, (Y - 0.5) * 5, Z * 5, inP ? 0.055 : 0.034);
      SPEED.put(Math.hypot(s.vx[k], s.vy[k], s.vz[k]) / cb, w.tc, 4 * n);
      w.tc[4 * n + 3] = inP ? 1 : 0.62;
      n++;
    }
    const m = this.ringN,
      R = this.ring,
      f = 1.32 / v0,
      cx = 5.2,
      bx = this.acc;
    const u = bx[0] ? bx[1] / bx[0] : 0;
    let mx = 1e-9;
    const psi = (a: number, b: number, c: number) => {
      const cx0 = a - u,
        q = cx0 * cx0 + b * b + c * c;
      return this.psi === 'n' ? 1 : this.psi === 'u' ? a : this.psi === 'T' ? q : this.psi === 'P' ? cx0 * b : q * b;
    };
    if (this.focus === 'moments') {
      for (let i = 0; i < Math.min(m, 400); i++) mx += Math.abs(psi(R[3 * i], R[3 * i + 1], R[3 * i + 2]));
      mx = (mx / Math.min(400, Math.max(1, m))) * 2.6;
    }
    for (let i = 0; i < m; i++) {
      const a = R[3 * i],
        b = R[3 * i + 1],
        c = R[3 * i + 2];
      let r = 0.042;
      if (this.focus === 'moments') {
        const q = psi(a, b, c) / mx;
        SIGNED.put(Math.max(-1, Math.min(1, q)), w.tc, 4 * n);
        r = 0.028 + 0.07 * Math.min(1, Math.abs(q));
      } else SPEED.put(Math.hypot(a, b, c) / cb, w.tc, 4 * n);
      w.tc[4 * n + 3] = 1;
      w.put(n++, cx + a * f, b * f, c * f, r);
    }
    w.commit(dt, n);
    this.frameBoxes();
    const a = 8 * P.x - 5,
      y = (P.y - 0.5) * 5;
    w.lines.box(a - (8 * hx) / 1.6, y - 5 * hy, -5 * hz, a + (8 * hx) / 1.6, y + 5 * hy, 5 * hz, ink, 1, 1.8);
    w.lines.add(a + (8 * hx) / 1.6, y, 0, 1.4, 0, 0, ink, 0.55, 0.12, 1.2);
    const ux = u * f;
    w.over.add(cx + ux, -0.28, 0, cx + ux, 0.28, 0, ink, 1, 1, 2);
    w.over.add(cx + ux - 0.28, 0, 0, cx + ux + 0.28, 0, 0, ink, 1, 1, 2);
    const hot = hex(C.hot),
      cold = hex(C.cold);
    for (let i = 0; i < 4; i++) {
      w.lines.box(-9 + 2 * i, 2.52, -2.5, -7 + 2 * i, 2.62, 2.5, hot, 0.8, 1.5, true);
      w.lines.box(-9 + 2 * i, -2.62, -2.5, -7 + 2 * i, -2.52, 2.5, cold, 0.8, 1.5, true);
    }
    this.lab('hot', 'Hot wall, 440 K, moving right', -5, 3.0, 0, 'wall');
    this.lab('cold', 'Cold wall, 220 K, moving left', -5, -3.0, 0, 'wall');
    w.lines.commit();
    w.over.commit();
  }
  private collect(): void {
    const s = this.slab!.sim,
      P = this.probe,
      x0 = (P.x + 0.5) * s.Lx,
      y0 = P.y * s.Ly,
      hx = (0.13 / 1.6) * s.Lx,
      hy = 0.055 * s.Ly,
      hz = 0.26 * s.Lz,
      c = this.acc;
    let seen = 0;
    for (let i = 0; i < s.n; i++) {
      if (Math.abs(s.y[i] - y0) > hy) continue;
      const a = s.vx[i],
        b = s.vy[i],
        d = s.vz[i],
        q = a * a + b * b + d * d;
      c[0]++;
      c[1] += a;
      c[2] += b;
      c[3] += d;
      c[4] += q;
      c[5] += a * b;
      c[6] += q * b;
      c[7] += a * a;
      c[8] += b * b;
      c[13]++;
      if (Math.abs(s.x[i] - x0) < hx && Math.abs(s.z[i] - s.Lz / 2) < hz && seen < 260) {
        const k = this.ringI;
        this.ring[3 * k] = a;
        this.ring[3 * k + 1] = b;
        this.ring[3 * k + 2] = d;
        this.ringI = (k + 1) % 3000;
        this.ringN = Math.min(3000, this.ringN + 1);
        seen++;
      }
    }
    c[12]++;
  }
  private slabUI(): void {
    const c = this.acc,
      S = this.slab!,
      s = S.sim,
      m = s.gas.m,
      N = c[0];
    if (N < 50) return;
    const u = c[1] / N,
      v = c[2] / N,
      e = c[4] / N,
      T = (m * (e - u * u - v * v)) / (3 * KB),
      dens = N / c[12] / (s.n * 0.11),
      d = this.ref!,
      y = this.probe.y;
    let k = 0;
    while (k < d.y.length - 2 && d.y[k + 1] < y) k++;
    const t = (y - d.y[k]) / (d.y[k + 1] - d.y[k]),
      I = (a: Float64Array) => a[k] + t * (a[k + 1] - a[k]),
      rho0 = N0 * m;
    if (this.focus === 'moments') {
      const Pxy = dens * rho0 * (c[5] / N - u * v),
        qy = 0.5 * dens * rho0 * (c[6] / N - 2 * u * (c[5] / N) + 2 * u * u * v - v * e),
        v0 = S.v0,
        R = this.R;
      const set = (a: string, b: string, w: string) => {
        R.v.set(a, `from ${int(N)} velocities`);
        R.r.set(b);
        R.w.set('', w);
      };
      if (this.psi === 'n') set(`${fmt(dens)} × mean density`, `${fmt(I(d.n))}`, '1');
      else if (this.psi === 'u') set(`${fmt(u)} m/s`, `${fmt(I(d.u) * v0)} m/s`, 'its velocity along the walls');
      else if (this.psi === 'T') set(`${fmt(T)} K`, `${fmt(I(d.T) * T0)} K`, 'its random kinetic energy');
      else if (this.psi === 'P')
        set(
          `${fmt(Pxy / (rho0 * v0 * v0), 3)} ρ₀v₀²`,
          `${fmt(I(d.pxy), 3)} ρ₀v₀²`,
          'momentum along x carried across y',
        );
      else
        set(`${fmt(qy / (rho0 * v0 ** 3), 3)} ρ₀v₀³`, `${fmt(I(d.qy), 3)} ρ₀v₀³`, 'random energy carried across y');
      return;
    }
    this.R.n.set(fmt(dens));
    this.R.u.set(fmt(u));
    this.R.T.set(fmt(T));
    const nb = 40,
      bx = new Float64Array(nb),
      by = new Float64Array(nb),
      dv = 50,
      R = this.ring;
    for (let i = 0; i < this.ringN; i++) {
      const a = Math.floor((R[3 * i] + 1000) / dv),
        b = Math.floor((R[3 * i + 1] + 1000) / dv);
      if (a >= 0 && a < nb) bx[a]++;
      if (b >= 0 && b < nb) by[b]++;
    }
    const M = Math.max(1, this.ringN),
      X = Float64Array.from({ length: nb }, (_, i) => -1000 + (i + 0.5) * dv),
      a = Float64Array.from({ length: 81 }, (_, i) => -1000 + i * 25),
      s2 = (KB * T) / m;
    this.pf!.set([
      {
        id: 'x',
        name: 'along the walls, vx',
        mark: 'bars',
        color: 'rgba(238,244,250,.6)',
        x: X,
        y: bx.map((q) => q / M / dv),
      },
      { id: 'y', name: 'across the gap, vy', mark: 'line', color: C.dsmc, x: X, y: by.map((q) => q / M / dv) },
      {
        id: 'm',
        name: 'Maxwellian with the same u and T',
        mark: 'line',
        dash: [5, 4],
        color: C.boltz,
        x: a,
        y: a.map((q) => Math.exp((-(q - u) * (q - u)) / (2 * s2)) / Math.sqrt(2 * Math.PI * s2)),
      },
    ]);
  }

  // ---- phase space --------------------------------------------------------------------------------
  private newPhase(): void {
    const g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      L = lam / 0.1,
      v0 = Math.sqrt((2 * KB * T0) / g.m),
      W: { kind: 'specular' } = { kind: 'specular' },
      N = Math.min(11000, Math.round(this.app.stage.quality.simulators * 0.35)),
      a = this.focus === 'force' ? 0.12 : 0.38,
      b = this.focus === 'force' ? 0.34 : 0.62;
    const sim = new Dsmc({
      gas: g,
      model: 'HS',
      L: [L, L / 2],
      depth: L / 2,
      cells: [100, 1],
      particles: Math.round(N / (b - a)),
      n0: N0 * 4 * (b - a),
      T0,
      dt: (0.004 * L) / v0,
      seed: 12,
      Ths: T0,
      sides: { x0: W, x1: W },
      capacity: N * 2 + 2000,
      init: (_r, x) => x > a * L && x < b * L,
    });
    this.ph = { sim, L, v0 };
    this.hist = { t: [], n: [] };
    this.app.world.depart(1.0);
  }
  private phasePanel(): void {
    const items: HTMLElement[] = [];
    if (this.focus === 'phase' || this.focus === 'rate' || this.focus === 'force')
      items.push(
        toggle({
          label: 'Collisions',
          value: this.coll,
          on: (v) => {
            this.coll = v;
          },
        }).el,
      );
    if (this.focus === 'phase' || this.focus === 'force')
      items.push(
        slider({
          label: 'Force along x',
          sym: 'a',
          min: -2,
          max: 2,
          value: this.acc1,
          step: 0.05,
          format: (v) => `${v.toFixed(2).replace('-', '−')} v₀²/L`,
          on: (v) => {
            this.acc1 = v;
          },
        }).el,
      );
    items.push(buttons(button('Release again', () => this.newPhase(), 'main')));
    this.body.append(group(null, ...items));
    if (this.focus === 'rate') {
      this.pr = new Plot({
        title: 'Molecules in the marked cell',
        x: { label: 'Time (L / v₀)', min: 0 },
        y: { label: 'Simulators', min: 0 },
        height: 160,
      });
      this.plots.push(this.pr);
      this.body.append(
        group(
          null,
          this.pr.el,
          slider({
            label: 'Cell position',
            sym: 'x/L',
            min: 0.05,
            max: 0.95,
            value: this.cell.x,
            step: 0.01,
            on: (v) => {
              this.cell.x = v;
              this.hist = { t: [], n: [] };
            },
          }).el,
          slider({
            label: 'Cell velocity',
            sym: 'v_x/v_0',
            min: -2,
            max: 2,
            value: this.cell.v,
            step: 0.05,
            format: (v) => v.toFixed(2).replace('-', '−'),
            on: (v) => {
              this.cell.v = v;
              this.hist = { t: [], n: [] };
            },
          }).el,
        ),
      );
    }
    this.body.append(
      group(
        'Colour',
        colorbar(
          THERMAL.gradient(),
          [
            { p: 0, t: 'moving left' },
            { p: 1, t: 'moving right' },
          ],
          'Velocity along x',
        ),
      ),
    );
    this.badge = {
      kind: 'simulator',
      text: `**Each point is a simulator**, drawn twice: in space on the left, in phase space on the right. A slab of argon is released into an empty box${this.coll ? '' : ', without collisions'}.`,
    };
    this.app.setBadge(this.badge);
  }
  private drawPhase(dt: number): void {
    const p = this.ph!,
      s = p.sim,
      w = this.app.world,
      n = s.n,
      show = Math.min(n, 7000);
    if (this.playing && !w.travelling) {
      const k = Math.max(1, Math.round(this.rate));
      for (let q = 0; q < k; q++) {
        const dv = (this.acc1 * p.v0 * p.v0 * s.dt) / p.L;
        if (dv) for (let i = 0; i < n; i++) s.vx[i] += dv;
        s.move();
        if (this.coll) {
          s.index();
          s.collide();
        }
        s.steps++;
        s.time += s.dt;
      }
    }
    w.lines.clear();
    w.over.clear();
    let m = 0;
    const f = 1.18 / p.v0;
    for (let i = 0; i < show; i++) {
      const X = s.x[i] / p.L,
        c = 0.5 + 0.28 * (s.vx[i] / p.v0);
      THERMAL.put(c, w.tc, 4 * m);
      w.tc[4 * m + 3] = 1;
      w.put(m++, X * 7.6 - 8.9, (s.y[i] / s.Ly - 0.5) * 3.8, (s.z[i] / s.Lz - 0.5) * 3.8, 0.034);
    }
    for (let i = 0; i < show; i++) {
      const X = s.x[i] / p.L;
      THERMAL.put(0.5 + 0.28 * (s.vx[i] / p.v0), w.tc, 4 * m);
      w.tc[4 * m + 3] = 1;
      w.put(m++, X * 7.6 + 1.3, s.vx[i] * f, s.vy[i] * f * 0.55, 0.034);
    }
    w.commit(dt, m);
    w.lines.box(-8.9, -1.9, -1.9, -1.3, 1.9, 1.9, line, 0.55, 1.1);
    w.lines.box(1.3, -3.5, -1.9, 8.9, 3.5, 1.9, line, 0.35, 1);
    w.lines.add(1.3, 0, 0, 8.9, 0, 0, ink, 0.6, 0.6, 1.2);
    this.lab('ps', 'Physical space', -5.1, 2.5, 0);
    this.lab('vs', 'Phase space', 5.1, 4.1, 0);
    this.lab('x1', tex('x'), 5.1, -3.95, 1.9, 'dim');
    this.lab('vx', tex('v_x'), 0.85, 0, 0, 'dim');
    this.lab('v0', tex('0'), 9.2, 0, 0, 'dim');
    if (this.focus === 'rate') {
      const c = this.cell,
        hx = 0.035,
        hv = 0.3,
        x0 = (c.x - hx) * 7.6 + 1.3,
        x1 = (c.x + hx) * 7.6 + 1.3,
        y0 = (c.v - hv) * 1.18,
        y1 = (c.v + hv) * 1.18;
      w.over.box(x0, y0, 0, x1, y1, 0, ink, 1, 2.2);
      let k = 0;
      for (let i = 0; i < n; i++) if (Math.abs(s.x[i] / p.L - c.x) < hx && Math.abs(s.vx[i] / p.v0 - c.v) < hv) k++;
      const T = (s.time * p.v0) / p.L,
        H = this.hist;
      if (this.playing && (!H.t.length || T > H.t[H.t.length - 1])) {
        H.t.push(T);
        H.n.push(k);
        if (H.t.length > 900) {
          H.t.splice(0, 200);
          H.n.splice(0, 200);
        }
      }
    }
    w.lines.commit();
    w.over.commit();
  }

  // ---- two streams, full collision operator ----------------------------------------------------------
  private live = false;
  /** The two-stream solution computed beforehand with the same code, or a new one computed on this device. */
  private startRelax(live = false): void {
    this.live = live;
    this.frames = [];
    this.job?.stop();
    this.job = null;
    if (live) {
      this.steps = 48;
      this.job = run<RelaxFrame>(
        'relax',
        { N: 32, steps: this.steps, dt: this.total / this.steps, a: 1.42 },
        (d) => {
          this.frames.push(d);
        },
        () => {
          this.job = null;
        },
      );
      return;
    }
    void Promise.all([
      fetch('./data/relax.json').then((r) => r.json()),
      fetch('./data/relax.bin').then((r) => r.arrayBuffer()),
    ])
      .then(
        ([m, b]: [
          {
            N: number;
            L: number;
            steps: number;
            scale: number[];
            frames: {
              k: number;
              t: number;
              H: number;
              T: number;
              n: number;
              Tx: number;
              raw: number[];
              fixed: number[];
            }[];
          },
          ArrayBuffer,
        ]) => {
          if (this.live) return;
          const U = new Uint16Array(b),
            n2 = m.N * m.N,
            get = (i: number, j: number) => {
              const o = new Float32Array(n2),
                q = (i * 3 + j) * n2;
              for (let k = 0; k < n2; k++) o[k] = (U[q + k] * m.scale[j]) / 65535;
              return o;
            };
          this.steps = m.steps;
          this.frames = m.frames.map((f, i) => ({
            ...f,
            N: m.N,
            L: m.L,
            f: get(i, 0),
            gain: get(i, 1),
            loss: get(i, 2),
            fx: new Float32Array(0),
          }));
        },
      )
      .catch(() => this.startRelax(true));
  }
  private newStreams(): void {
    const g = GASES.Ar,
      lam = mfpHS(dHS(g, T0), N0),
      c1 = Math.sqrt((KB * T0) / g.m),
      L = lam * 1.2,
      a = 1.42,
      th = Math.sqrt(1 - (a * a) / 3),
      tc = lam / cMean(g.m, T0);
    const sim = new Dsmc({
      gas: g,
      model: 'HS',
      L: [L, L],
      depth: L,
      cells: [6, 6],
      particles: Math.min(9000, Math.round(this.app.stage.quality.simulators * 0.3)),
      n0: N0,
      T0,
      dt: 0.02 * tc,
      seed: 4,
      Ths: T0,
      init: (r, _x, _y, v) => {
        v[0] = c1 * (th * r.normal() + (r.next() < 0.5 ? a : -a));
        v[1] = c1 * th * r.normal();
        v[2] = c1 * th * r.normal();
      },
    });
    this.rx = { sim, v0: c1, tc };
    this.jumps = [];
  }
  private relaxPanel(): void {
    if (this.focus === 'invariants') {
      this.inv = h('div');
      this.body.append(group(null, this.inv));
    } else {
      this.pH = new Plot({
        title: 'Boltzmann’s H',
        x: { label: 'Time (mean collision times)', min: 0, max: this.total },
        y: { label: 'H per molecule' },
        height: 150,
      });
      this.plots.push(this.pH);
      this.R = { a: readout('Spread along the streams', '', { sym: 'T_x/T' }) };
      this.body.append(group(null, this.pH.el, this.R.a.el));
    }
    this.body.append(
      group(
        null,
        buttons(
          button(
            'Run again',
            () => {
              this.tau = 0;
              this.newStreams();
              this.playing = true;
            },
            'main',
          ),
          button('Compute it on this device', () => {
            this.tau = 0;
            this.newStreams();
            this.startRelax(true);
            this.playing = true;
            this.setRelaxBadge();
          }),
        ),
      ),
      this.focus === 'gain'
        ? group(null)
        : group(
            'Colour',
            colorbar(
              SIGNED.gradient(),
              [
                { p: 0, t: 'losing' },
                { p: 0.5, t: '0' },
                { p: 1, t: 'gaining' },
              ],
              'Collision integral Q',
            ),
          ),
    );
    this.setRelaxBadge();
  }
  private setRelaxBadge(): void {
    const N = this.frames[0]?.N ?? 32,
      done = this.frames.length,
      how = this.live ? 'computed on this device' : 'computed beforehand with this project’s spectral solver';
    this.badge = {
      kind: 'simulator',
      text:
        this.live && done < this.steps
          ? `**Computing the collision integral on this device**, step ${done} of ${this.steps}, on ${N}³ velocities.`
          : this.focus === 'gain'
            ? `**Both surfaces come from the full Boltzmann operator** on ${N}³ velocities, ${how}.`
            : `**Right: solution of the full Boltzmann equation** on ${N}³ velocities, ${how}. Left: live DSMC simulators of the same gas.`,
    };
    this.app.setBadge(this.badge);
  }
  private drawRelax(dt: number): void {
    const F = this.frames,
      w = this.app.world;
    w.lines.clear();
    w.over.clear();
    if (this.playing && F.length > 2)
      this.tau = Math.min(this.tau + dt * 0.42 * this.rate, this.total, F[F.length - 1].t);
    if (this.tau >= this.total - 1e-6 && this.focus !== 'equil') this.playing = false;
    const two = this.focus === 'gain';
    if (F.length) {
      const q = Math.min(F.length - 1, (this.tau / this.total) * this.steps),
        i = Math.floor(q),
        u = q - i,
        A = F[i],
        B = F[Math.min(F.length - 1, i + 1)],
        N = A.N,
        H = this.hf!,
        m = H.nx,
        L = A.L,
        V = 3.7,
        p0 = Math.max(...F[0].f),
        mix = (a: Float32Array, b: Float32Array, x: number, y: number) =>
          cubic2(a, N, x, y) * (1 - u) + cubic2(b, N, x, y) * u,
        idx = (s: number) => (((s - 0.5) * 2 * V + L) / (2 * L)) * N - 0.5;
      let qm = 0;
      for (let k = 0; k < N * N; k++) qm = Math.max(qm, Math.abs(F[0].gain[k] - F[0].loss[k]));
      const lm = Math.max(...F[0].loss),
        amb = [0.98, 0.66, 0.24],
        cy = [0.33, 0.72, 0.9],
        c = [0, 0, 0],
        tmp = new Float32Array(3),
        lay = [0.1, 0.22, 0.4];
      for (let b = 0; b < m; b++)
        for (let a = 0; a < m; a++) {
          const x = idx(a / (m - 1)),
            y = idx(b / (m - 1)),
            k = b * m + a;
          if (two) {
            const g = mix(A.gain, B.gain, x, y) / lm,
              l = mix(A.loss, B.loss, x, y) / lm;
            for (let z = 0; z < 3; z++)
              c[z] = lay[z] + (amb[z] - lay[z]) * Math.min(1, Math.sqrt(Math.max(0, g)) * 1.05);
            H.set(k, 4.4 * Math.max(0, g), c);
            for (let z = 0; z < 3; z++)
              c[z] = lay[z] + (cy[z] - lay[z]) * Math.min(1, Math.sqrt(Math.max(0, l)) * 1.05);
            this.hg!.set(k, 4.4 * Math.max(0, l), c);
          } else {
            const f = mix(A.f, B.f, x, y) / p0,
              Q = (mix(A.gain, B.gain, x, y) - mix(A.loss, B.loss, x, y)) / qm;
            SIGNED.put(Math.sign(Q) * Math.pow(Math.min(1, Math.abs(Q)), 0.6), tmp, 0);
            H.set(k, 4.4 * Math.max(0, f), tmp);
          }
        }
      H.commit();
      this.hg?.commit();
      H.mesh.visible = true;
    } else if (this.hf) this.hf.mesh.visible = false;
    const ax = (X: number) => {
      w.lines.add(X - 3.7, -2.6, 3.9, X + 3.7, -2.6, 3.9, ink, 0.7, 0.7, 1.2);
      w.lines.add(X + 3.9, -2.6, 3.7, X + 3.9, -2.6, -3.7, ink, 0.7, 0.7, 1.2);
    };
    ax(5.0);
    this.lab('ax', tex('v_x'), 5.0, -2.95, 4.2, 'dim');
    this.lab('ay', tex('v_y'), 9.3, -2.8, 0, 'dim');
    if (two) {
      ax(-5.0);
      this.lab('l', 'Loss, ' + tex('\\nu f'), -5, 2.9, 0);
      this.lab('g', 'Gain, ' + tex('Q^+'), 5, 2.9, 0);
      w.commit(dt, 0);
      w.lines.commit();
      w.over.commit();
      return;
    }
    this.lab('l', 'Molecules in space', -5, 3.0, 0);
    this.lab('g', 'Their distribution of velocity', 5, 3.0, 0);
    const r = this.rx!,
      s = r.sim;
    let guard = 0;
    const rec = this.focus === 'collide';
    while (s.time / r.tc < this.tau - 1e-9 && guard++ < 12) {
      const vb = rec ? [s.vx.slice(0, s.n), s.vy.slice(0, s.n)] : null;
      s.trace = rec ? [] : null;
      s.step(false);
      if (vb && s.trace && guard === 1) {
        let k = 0;
        for (const q of s.trace)
          if (q.hit && k++ < 1)
            for (const z of [q.i, q.j])
              this.jumps.push({ a: [vb[0][z] / r.v0, vb[1][z] / r.v0], b: [s.vx[z] / r.v0, s.vy[z] / r.v0], t: 0 });
      }
      s.trace = null;
    }
    if (s.time / r.tc > this.tau + 0.3) this.newStreams();
    const show = Math.min(s.n, 4200),
      cb = cMean(s.gas.m, T0);
    for (let i = 0; i < show; i++) {
      w.put(i, (s.x[i] / s.Lx - 0.5) * 5.4 - 5, (s.y[i] / s.Ly - 0.5) * 5.0, (s.z[i] / s.Lz - 0.5) * 5.0, 0.036);
      if (this.focus === 'collide') THERMAL.put(0.5 + 0.2 * (s.vx[i] / r.v0), w.tc, 4 * i);
      else SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * i);
      w.tc[4 * i + 3] = 1;
    }
    w.commit(dt, show);
    w.lines.box(-7.7, -2.5, -2.5, -2.3, 2.5, 2.5, line, 0.5, 1.1);
    if (this.focus === 'collide') {
      const cyn = hex(C.cold),
        am = hex(C.hot),
        g = 1;
      this.jumps = this.jumps.filter((j) => j.t < 0.9);
      if (this.jumps.length > 44) this.jumps.splice(0, this.jumps.length - 44);
      for (const j of this.jumps) {
        j.t += this.playing ? dt : 0;
        const e = Math.min(1, j.t / 0.45),
          al = Math.min(1, (0.9 - j.t) / 0.3),
          y = -2.45;
        const A = [5 + j.a[0] * g, -j.a[1] * g],
          B = [5 + j.b[0] * g, -j.b[1] * g];
        let p = [A[0], y, A[1]];
        for (let k = 1; k <= 10; k++) {
          const t = (k / 10) * e,
            q = [A[0] + (B[0] - A[0]) * t, y + 5.2 * Math.sin(Math.PI * t) * 0.55 + 0.4, A[1] + (B[1] - A[1]) * t];
          w.over.add(
            p[0],
            p[1],
            p[2],
            q[0],
            q[1],
            q[2],
            [cyn[0] + (am[0] - cyn[0]) * t, cyn[1] + (am[1] - cyn[1]) * t, cyn[2] + (am[2] - cyn[2]) * t],
            0.75 * al,
            0.75 * al,
            1.6,
          );
          p = q;
        }
      }
    }
    w.lines.commit();
    w.over.commit();
  }
  private relaxUI(): void {
    const F = this.frames;
    if (!F.length) return;
    this.setRelaxBadge();
    const i = Math.min(F.length - 1, Math.round((this.tau / this.total) * this.steps)),
      f = F[i];
    if (this.focus === 'invariants') {
      const nm = ['Molecules', 'Momentum x', 'Momentum y', 'Momentum z', 'Energy'];
      const e = (x: number) => fmt(x, 2);
      let g = 0;
      const N = f.N,
        dv = (2 * f.L) / N;
      for (let k = 0; k < N * N; k++) g += f.gain[k] * dv * dv;
      clear(this.inv).append(
        h(
          'table',
          { class: 'tab' },
          h(
            'tr',
            null,
            ['Integral of ψQ', 'As computed', 'Projected'].map((q) => h('th', { scope: 'col' }, q)),
          ),
          nm.map((q, k) => h('tr', null, h('td', null, q), h('td', null, e(f.raw[k])), h('td', null, e(f.fixed[k])))),
        ),
        h('p', { class: 'hint' }, `For comparison, the gain alone adds up to ${fmt(g)} per collision time.`),
      );
      return;
    }
    const Heq = -1.5 * (Math.log(2 * Math.PI) + 1);
    this.pH?.set(
      [
        {
          id: 'H',
          name: 'H',
          mark: 'line',
          color: C.boltz,
          x: F.map((q) => q.t),
          y: F.map((q) => q.H / q.n),
          source: this.live ? 'live deterministic solver' : 'precomputed, full Boltzmann',
        },
      ],
      [{ axis: 'y', at: Heq, label: 'Maxwellian' }],
    );
    if (this.pH) {
      this.pH.cursor = this.tau;
      this.pH.redraw();
    }
    this.R.a?.set(fmt(f.Tx / f.T, 3), 'equal to 1 when no direction is preferred');
  }

  // ---- test of molecular chaos -------------------------------------------------------------------------
  private mdPanel(): void {
    this.pc = new Plot({
      title: 'Collisions counted / predicted',
      x: { label: 'Collisions counted', log: true, min: 30 },
      y: { label: 'Ratio', min: 0.8, max: 1.2 },
      height: 160,
    });
    this.plots.push(this.pc);
    this.R = {
      r: readout('Ratio so far', '', { big: true }),
      n: readout('Collisions counted'),
      p: readout('Predicted by the product of distributions'),
    };
    this.body.append(group(null, this.pc.el, this.R.r.el, this.R.n.el, this.R.p.el));
    this.badge = {
      kind: 'molecule',
      text: `**Left: each sphere is one molecule.** ${int(this.md!.N)} argon atoms at atmospheric density. Right: each point is one collision, placed by the two velocities before it.`,
    };
    this.app.setBadge(this.badge);
  }
  private drawMd(dt: number): void {
    const g = this.md!,
      md = g.md,
      w = this.app.world;
    if (this.playing) {
      g.advance(70 * this.rate * dt); // expected collisions from the instantaneous velocities: N/2 n pi d^2 <g>
      let s = 0;
      const M = 1500;
      for (let k = 0; k < M; k++) {
        const i = md.rng.int(g.N),
          j = md.rng.int(g.N);
        s += Math.hypot(md.vx[i] - md.vx[j], md.vy[i] - md.vy[j], md.vz[i] - md.vz[j]);
      }
      this.pred +=
        (g.N / 2) * g.n * 1e-27 * Math.PI * g.d[0] ** 2 * (s / M) * (g.N / (g.N - 1)) * (md.time - this.lastT);
      this.lastT = md.time;
    }
    w.lines.clear();
    w.over.clear();
    g.write(w, 'speed', 3, [-5, 0, 0]);
    let n = g.N;
    const f = 3.0 / 0.75;
    for (const p of this.pairs) {
      w.put(n, 5.2 + p.x * f, p.y * f, 0, 0.034);
      w.color(n++, [0.9, 0.94, 0.98], 1);
    }
    w.commit(dt, n);
    const h2 = (g.L[0] * g.S) / 2;
    w.lines.box(-5 - h2, -h2, -h2, -5 + h2, h2, h2, line, 0.5, 1.1);
    w.lines.add(2, 0, 0, 8.4, 0, 0, ink, 0.6, 0.6, 1.2);
    w.lines.add(5.2, -3.2, 0, 5.2, 3.2, 0, ink, 0.6, 0.6, 1.2);
    w.lines.commit();
    w.over.commit();
    this.lab('l', 'Molecular dynamics', -5, 3.7, 0);
    this.lab('g', 'Velocities of pairs about to collide', 5.2, 3.9, 0);
    this.lab('ax', 'first molecule ' + tex('v_x'), 8.3, -0.4, 0, 'dim');
    this.lab('ay', 'second ' + tex('v_x'), 5.2, 3.45, 0, 'dim');
  }
  private mdUI(): void {
    if (this.cnt < 3 || !this.pred) return;
    const r = this.cnt / this.pred,
      H = this.ratio;
    H.t.push(this.cnt);
    H.r.push(r);
    if (H.t.length > 700) {
      H.t = H.t.filter((_, i) => i % 2 === 0);
      H.r = H.r.filter((_, i) => i % 2 === 0);
    }
    const e = H.t.map((q) => 1 / Math.sqrt(q));
    this.pc?.set(
      [
        {
          id: 'r',
          name: 'Counted / predicted',
          mark: 'line',
          color: C.md,
          x: H.t,
          y: H.r,
          source: 'live molecular dynamics',
        },
        {
          id: 'u',
          name: 'Expected scatter, ±1/√N',
          mark: 'line',
          dash: [4, 4],
          color: C.boltz,
          x: H.t,
          y: e.map((q) => 1 + q),
        },
        { id: 'd', name: '', mark: 'line', dash: [4, 4], color: C.boltz, x: H.t, y: e.map((q) => 1 - q) },
      ],
      [{ axis: 'y', at: 1 }],
    );
    this.R.r.set(r.toFixed(3));
    this.R.n.set(int(this.cnt));
    this.R.p.set(int(this.pred));
  }

  frame(dt: number): void {
    if (!this.scene) return;
    if (this.scene === 'slab') this.drawSlab(dt);
    else if (this.scene === 'phase') this.drawPhase(dt);
    else if (this.scene === 'relax') this.drawRelax(dt);
    else this.drawMd(dt);
    this.tUI += dt;
    if (this.tUI > 0.16) {
      this.tUI = 0;
      if (this.scene === 'slab') this.slabUI();
      else if (this.scene === 'relax') this.relaxUI();
      else if (this.scene === 'md') this.mdUI();
      else if (this.pr)
        this.pr.set([
          {
            id: 'n',
            name: 'Count in the cell',
            mark: 'line',
            color: C.md,
            x: this.hist.t,
            y: this.hist.n,
            source: 'live DSMC',
          },
        ]);
    }
  }
  private frameBoxes(): void {
    const w = this.app.world;
    w.lines.box(-9, -2.5, -2.5, -1, 2.5, 2.5, line, 0.4, 1);
    const X = 5.2,
      R = 3.6;
    w.lines.add(X - R, 0, 0, X + R, 0, 0, ink, 0.55, 0.55, 1.1);
    w.lines.add(X, -R, 0, X, R, 0, ink, 0.55, 0.55, 1.1);
    w.lines.add(X, 0, -R, X, 0, R, ink, 0.55, 0.55, 1.1);
    this.lab('vx', tex('v_x'), X + R + 0.3, 0, 0, 'dim');
    this.lab('vy', tex('v_y'), X, R + 0.3, 0, 'dim');
    this.lab('vz', tex('v_z'), X, 0, R + 0.3, 'dim');
  }
  region(): Region | null {
    return this.scene === 'slab'
      ? { min: [-9, -2.5, -2.5], max: [-1, 2.5, 2.5], n: [4, 4, 1], pull: 'Pull the places apart' }
      : this.scene === 'relax' && !['gain'].includes(this.focus)
        ? { min: [-7.7, -2.5, -2.5], max: [-2.3, 2.5, 2.5], n: [2, 2, 2] }
        : null;
  }
  parameters() {
    return {
      view: NAMES[this.focus],
      ...(this.scene === 'slab'
        ? { Kn: 0.12, wall_speed_m_s: 210, T_cold_K: 220, T_hot_K: 440, probe_height: this.probe.y }
        : {}),
      ...(this.scene === 'relax' ? { velocity_grid: this.frames[0]?.N ?? 0, time_collisions: this.tau } : {}),
    };
  }
}

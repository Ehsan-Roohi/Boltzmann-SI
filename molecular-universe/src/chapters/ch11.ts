/** Chapter 11. The future of kinetic theory: networks that learn the solution, the collisions or a family of flows, and a solver on the graphics card. */
import * as THREE from 'three';
import { Chapter, type Level, type TourStep } from '../app/chapter';
import { SHARED } from '../engine/cloud';
import { C, DENSITY, SIGNED, SPEED, THERMAL, hex, type Ramp } from '../engine/colors';
import { HeightField } from '../engine/surface';
import { GpuGas, DOTS_F, DOTS_V, FIELD_F, FIELD_V } from '../engine/gpugas';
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
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { clear, fmt, h, int } from '../ui/dom';
import { tex } from '../ui/tex';
import { run, type Job } from '../solvers/run';
import { PINN_NT, type PinnFrame } from '../solvers/jobs';
import { Mlp } from '../physics/nn';
import { OperatorLab, OP, type OperatorFile } from '../physics/learned';
import { surrogate, type SurrogateFile } from '../physics/surrogate';
import { grid, type ShockFile } from './fluids/shock';
import { json, lerp } from './fluids/problem';
import { rankineHugoniot } from '../physics/shock';
import type { LabelHandle } from '../engine/stage';

type View = 'train' | 'operator' | 'solution' | 'results' | 'gpu';
const NAME: Record<View, string> = {
  train: 'Train a network',
  operator: 'Learn the collisions',
  solution: 'Learn the solutions',
  results: 'Published results',
  gpu: 'Your graphics card',
};
const TEXT: Record<View, [string, string, string]> = {
  train: [
    'This network has never seen a solution. It is told only the equation and how the gas starts, and it is corrected until both fit. Watch the surface on the right take shape. Amber and cyan mark where it is still wrong.',
    'A **physics-informed network** represents $f(t,v)$ itself. Its input is a time and a velocity, its output a number. The loss is the residual of the equation at random points, $$R=\\partial_tf-\\nu\\,(M[f]-f),$$ plus a penalty if molecules or energy are lost. The derivative $\\partial_tf$ comes from automatic differentiation of the network, not from a grid.',
    'The problem is the space-homogeneous BGK equation in one velocity dimension, whose exact solution is known, so the error can be measured. $M[f]$ is built from the moments of the network output. With the hard start $f=f_0+(1-e^{-t})\\,g(v)N(t,v)$ the initial state holds by construction. Try the soft version: the residual falls, and yet the answer is wrong, because every Maxwellian also has zero residual.',
  ],
  operator: [
    'Collisions are the expensive part. Here a network has learned them from examples, and is then let loose on a start it has never seen. On the left the true relaxation, on the right the network. The colour shows the difference.',
    'The network maps the state of the gas to a correction of the simple BGK model, $\\partial_tf=-\\nu(f-M)+N_\\theta(f)$. It must not create molecules or energy. A **projection** removes what it adds. Switch it off and watch the drift.',
    'Isotropic hard spheres on an energy grid of 48 cells. The training pairs come from the exact discrete operator, for random mixtures of shells and temperatures. The idea follows the universal Boltzmann equation of Xiao and Frank (2021). The projection acts along $M(a+bv^2)$ and restores mass and energy to round-off. The H-theorem is not built in.',
  ],
  solution: [
    'A network can also learn the answer itself. This one gives the flow between two sliding plates at any Knudsen number at once. The white lines are the few cases it was trained on. Everything between them is its own.',
    'An **operator network** or surrogate maps parameters to solutions. Training is expensive, use is almost free. It knows nothing outside the range of its training data.',
    'Input: $\\log\\mathrm{Kn}$, the position, and the distance to each wall in mean free paths. Output: velocity, temperature, density and flux. Trained on full Boltzmann solutions of this project for hard spheres, tested at other Knudsen numbers. The dots are the test cases.',
  ],
  results: [
    'Shock waves from Mach 2 to Mach 30, each found by a network that was given only the Boltzmann equation. White lines are the solutions of conventional solvers. This is published research by the author of this project.',
    'The surface is the temperature in a normal shock of hard spheres, predicted by physics-informed networks trained on the full Boltzmann equation, for eight Mach numbers. No solution data were used in training. The curves in the plot compare it with deterministic solvers and DSMC.',
    'Source: the Boltzmann-SI benchmark. Its networks represent $f$ by two Maxwellians times a learned factor, impose the residual, the conserved fluxes and a projection, and have a few thousand parameters. The differences below are computed here from the published profiles.',
  ],
  gpu: [
    'A flow at many times the speed of sound past a cylinder, computed on your own graphics card while you watch. Up to four million particles make the bow wave appear. Nothing was computed beforehand.',
    'Particle methods suit graphics cards: millions of simulators do the same few operations. Each pixel of a texture is one simulator. In every step all of them fly, meet the cylinder, and exchange momentum and energy with the others in their cell.',
    'The collision term is the BGK model with $\\mu\\propto T^{0.81}$ and $\\mathrm{Pr}=1$, applied by resampling within cells. It is a particle solution of a model equation, not DSMC of the full Boltzmann equation. Cells are not refined near the body. The jump ahead of the cylinder is compared with Rankine–Hugoniot.',
  ],
};
const links: [string, string, string][] = [
  ['Boltzmann-SI, open benchmark and visualizer', 'https://ehsan-roohi.github.io/Boltzmann-SI/', 'E. Roohi'],
  [
    'Physics constrained neural collision operators for hard sphere surrogates and ab initio angle prediction in direct simulation Monte Carlo',
    'https://doi.org/10.1063/5.0328463',
    'E. Roohi, A. Shoja-Sani, S. Stefanov. Physics of Fluids 38, 057123 (2026)',
  ],
  [
    'Accelerating kinetic Fokker–Planck simulations via a GPU-native deep neural network surrogate',
    'https://doi.org/10.1016/j.jcp.2026.115261',
    'E. Roohi. Journal of Computational Physics 566, 115261 (2026)',
  ],
  [
    'From direct simulation Monte Carlo to physics-aware neural operators: a critical review',
    'https://doi.org/10.1016/j.paerosci.2026.101261',
    'E. Roohi. Progress in Aerospace Sciences 167, 101261 (2026)',
  ],
];

/** Chapter 11: learning the Boltzmann equation, and running it on graphics hardware. */
export class FutureChapter extends Chapter {
  readonly id = 'future';
  readonly title = 'The future of kinetic theory';
  readonly short = 'Learning';
  readonly blurb =
    'Train a network on the equation in your browser, let another replace the collisions, and run millions of particles on your graphics card.';
  readonly story: Record<Level, string> = {
    1: `For 150 years the Boltzmann equation was too expensive to solve in full. Two things are changing that: graphics processors, and networks that learn.

Both are at work here, in your browser. Nothing on this page is a video.`,
    2: `A distribution function depends on seven variables. A grid with a hundred points in each would need $10^{14}$ numbers. **Neural networks** need no grid. **Graphics processors** treat millions of particles at once.

Neither removes the need for care. A network can satisfy an equation and still miss the solution. Choose a view and test it.`,
    3: `Three roles for learning in kinetic theory are shown: a network as the **solution** (PINN), as the **collision operator**, and as the **solution operator** over a family of flows. For each the training data, the constraints and the error against an exact or deterministic reference are stated.

Open questions remain: guarantees of positivity and of the H-theorem, error control without a reference, and extrapolation beyond the training range.`,
  };
  readonly compact = true;
  lead = 170;
  private view: View = 'train';
  private root!: THREE.Group;
  private body!: HTMLElement;
  private ctl!: { set: (v: View, s?: boolean) => void };
  private playing = true;
  private rate = 1;
  private lab: Record<string, LabelHandle> = {};
  private R: Record<string, Readout> = {};
  private tUI = 0;
  private own: THREE.Object3D[] = [];
  // training
  private cfg = { hard: true, conserve: true, width: 32, depth: 2 };
  private job: Job | null = null;
  private fr: PinnFrame | null = null;
  private hist: { it: number[]; r: number[]; i: number[]; c: number[]; e: number[] } = {
    it: [],
    r: [],
    i: [],
    c: [],
    e: [],
  };
  private pl!: Plot;
  private pm!: Plot;
  private hf: HeightField | null = null;
  private scan = 0;
  private dirty = false;
  // learned operator
  private lab2: OperatorLab | null = null;
  private op: OperatorFile | null = null;
  private init: 'mono' | 'two' | 'temps' = 'mono';
  private proj = true;
  private who: 'net' | 'bgk' = 'net';
  private sol: {
    t: number[];
    ex: Float64Array[];
    net: Float64Array[];
    raw: Float64Array[];
    bgk: Float64Array[];
  } | null = null;
  private hA: HeightField | null = null;
  private hB: HeightField | null = null;
  private cost = { ex: 0, net: 0 };
  private pd!: Plot;
  private pH!: Plot;
  // solution operator, published results
  private sur: SurrogateFile | null = null;
  private kn = 0.5;
  private ps!: Plot;
  private refs: { Kn: number; y: number[]; u: number[] }[] = [];
  private pub: ShockFile | null = null;
  private mach = '5';
  private pr!: Plot;
  private hs: HeightField | null = null;
  // graphics card
  private gas: GpuGas | null = null;
  private field: THREE.Mesh | null = null;
  private dots: THREE.Points | null = null;
  private gp = { side: 1024, Mach: 5, Kn: 0.1, what: 0 as 0 | 1 | 2, relief: true, show: true, steps: 2 };
  private fps = 0;
  private ramps: THREE.DataTexture[] = [];
  private pg!: Plot;
  private perf = { t: 0, n: 0, rate: 0 };
  private frames = 0;
  private line: { x: number[]; n: number[]; T: number[] } | null = null;
  private cpu = 0;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
      if (this.view === 'train') {
        if (this.playing) this.train();
        else {
          this.job?.stop();
          this.job = null;
        }
      }
    },
    clock: () =>
      this.view === 'train' && this.fr
        ? `${int(this.fr.it)} steps`
        : this.view === 'gpu' && this.gas
          ? `${this.gas.time.toFixed(1)} R/v₀`
          : '',
  };
  tour: TourStep[] = [
    {
      say: 'A network with about twelve hundred numbers learns to solve a kinetic equation, here and now. It is given only the equation and the initial state. The surface shows its answer, the colour its error.',
      do: () => {
        this.cfg.hard = true;
        this.show('train');
      },
    },
    {
      say: 'Another network has learned what collisions do. With the projection it neither creates nor destroys molecules or energy.',
      do: () => this.show('operator'),
    },
    {
      say: 'A third network has learned a whole family of solutions, the flow between sliding plates at any Knudsen number. White lines mark the cases it was trained on, the dots are solutions it never saw.',
      do: () => this.show('solution'),
    },
    {
      say: 'Published results of the same idea on the full Boltzmann equation: shock waves up to Mach 30, found without any solution data.',
      do: () => this.show('results'),
    },
    {
      say: 'And raw power: hundreds of thousands of simulators, if you like up to four million, on your own graphics card. A gas at Mach 5 meets a cylinder.',
      do: () => this.show('gpu'),
    },
    {
      say: 'From one molecule to the Boltzmann equation, and from the equation to machines that learn it. Thank you for travelling along.',
      do: () => undefined,
    },
  ];
  enter(root: THREE.Group, panel: HTMLElement): void {
    this.root = root;
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 60;
    SHARED.uFog0.value = 30;
    const c = choice<View>({
      label: 'Look at',
      wrap: true,
      options: (Object.keys(NAME) as View[]).map((id) => ({ id, label: NAME[id] })),
      value: this.view,
      on: (v) => this.show(v),
    });
    this.ctl = c;
    this.body = h('div');
    panel.append(group(null, c.el), this.body);
    this.ramps = [DENSITY, THERMAL, SPEED].map((q) => this.ramp(q));
    this.show(this.view);
  }
  exit(): void {
    this.leave();
    this.lab = {};
    this.ramps.forEach((t) => t.dispose());
  }
  onLevel(): void {
    if (this.body) this.panel();
  }
  reset(): void {
    if (this.view === 'train') {
      this.cfg = { hard: true, conserve: true, width: 32, depth: 2 };
    }
    this.show(this.view);
  }
  private ramp(R: Ramp): THREE.DataTexture {
    const d = new Uint8Array(256 * 4),
      o = new Float32Array(3);
    for (let i = 0; i < 256; i++) {
      R.put(R.lo + ((R.hi - R.lo) * i) / 255, o, 0);
      d.set([o[0] * 255, o[1] * 255, o[2] * 255, 255], 4 * i);
    }
    const t = new THREE.DataTexture(d, 256, 1);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  private leave(): void {
    this.job?.stop();
    this.job = null;
    for (const k in this.lab) this.lab[k].remove();
    this.lab = {};
    for (const o of this.own) o.removeFromParent();
    this.own = [];
    this.hf = this.hA = this.hB = this.hs = null;
    this.gas?.dispose();
    this.gas = null;
    this.field = null;
    this.dots = null;
    const w = this.app.world;
    w.over.clear();
    w.over.commit();
    w.lines.clear();
    w.lines.commit();
  }
  private add<T extends THREE.Object3D>(o: T): T {
    this.root.add(o);
    this.own.push(o);
    return o;
  }
  private L(k: string, html: string, x: number, y: number, z: number, cls = ''): LabelHandle {
    let l = this.lab[k];
    if (!l || !l.el.isConnected) {
      l = this.lab[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
      l.el.dataset.k = html;
    }
    if (l.el.dataset.k !== html) {
      l.el.innerHTML = html;
      l.el.dataset.k = html;
    }
    l.at.set(x, y, z);
    return l;
  }

  show(v: View): void {
    this.leave();
    this.view = v;
    this.ctl.set(v, true);
    this.app.world.depart(1.2);
    const nar = this.app.stage.width < this.app.stage.height,
      r = this.app.stage.rig,
      pose = {
        train: [0, 0.75, 0.0, 0.3, 21],
        operator: [0, 0.6, 0, 0.36, 20],
        solution: [0, 0.8, 0.5, 0.34, 17],
        results: [0, 0.9, 0.55, 0.36, 18],
        gpu: [0, 0.6, 0, this.gp.relief ? -0.0 : 0, 17],
      }[v];
    r.flyTo(
      { target: [pose[0], nar ? 0 : pose[1], 0], yaw: pose[2], pitch: pose[3], dist: nar ? pose[4] * 1.9 : pose[4] },
      1.4,
    );
    this.playing = true;
    if (v === 'train') {
      this.hf = new HeightField(48, PINN_NT, 6.6, 6.0, { lines: 3 });
      this.hf.mesh.position.set(4.7, -2.4, 0);
      this.add(this.hf.mesh);
      this.train();
    } else if (v === 'operator') this.startOperator();
    else if (v === 'solution') this.startSolution();
    else if (v === 'results') this.startResults();
    else this.startGpu();
    this.panel();
    this.app.syncTransport();
  }
  private panel(): void {
    for (const p of this.plots) p.dispose();
    this.plots = [];
    clear(this.body);
    this.R = {};
    const v = this.view,
      t = TEXT[v][this.app.level.value - 1];
    this.body.append(
      group(
        NAME[v],
        ...t
          .split(/(\$\$[^$]+\$\$)/)
          .filter((q) => q.trim())
          .map((q) =>
            q.startsWith('$$') ? h('div', { class: 'eq', html: tex(q.slice(2, -2), true) }) : para(q.trim()),
          ),
      ),
    );
    const add = (...p: Plot[]) => {
      this.plots.push(...p);
    };
    if (v === 'train') {
      const c = this.cfg,
        again = () => this.train();
      this.pl = new Plot({
        title: 'Loss',
        x: { label: 'Training step', min: 0 },
        y: { label: 'Mean square', log: true },
        height: 175,
      });
      this.pm = new Plot({
        title: 'Molecules and energy, change from the start',
        x: { label: 'Time (mean collision times)', min: 0, max: 4 },
        y: { label: 'Relative' },
        height: 140,
      });
      add(this.pl, this.pm);
      this.pm.el.dataset.min = '2';
      this.R = {
        e: readout('Error against the exact solution', '', { big: true }),
        p: readout('Parameters'),
        s: readout('Training steps per second'),
      };
      const w = slider({
          label: 'Neurons per layer',
          min: 4,
          max: 64,
          value: c.width,
          step: 4,
          live: false,
          format: int,
          on: (q) => {
            c.width = q;
            again();
          },
        }),
        d = slider({
          label: 'Hidden layers',
          min: 1,
          max: 4,
          value: c.depth,
          step: 1,
          live: false,
          format: int,
          on: (q) => {
            c.depth = q;
            again();
          },
        });
      this.body.append(
        group(null, this.R.e.el, this.pl.el, this.R.p.el, this.R.s.el),
        group(
          null,
          toggle({
            label: 'Build the start into the formula',
            value: c.hard,
            on: (q) => {
              c.hard = q;
              again();
            },
          }).el,
          toggle({
            label: 'Penalize lost molecules and energy',
            value: c.conserve,
            on: (q) => {
              c.conserve = q;
              again();
            },
          }).el,
          w.el,
          d.el,
          buttons(button('Start again', again, 'main')),
        ),
        group(null, this.pm.el),
        group(
          'Colour',
          colorbar(
            SIGNED.gradient(),
            [
              { p: 0, t: 'too low' },
              { p: 0.5, t: 'right' },
              { p: 1, t: 'too high' },
            ],
            'Error of the network, enlarged ten times',
          ),
        ),
      );
      this.setBadge(
        'illustration',
        '**Left: the network**, one sphere per neuron, lines are weights. Right: its prediction of f. It is trained live in your browser.',
      );
    } else if (v === 'operator') {
      this.pH = new Plot({
        title: 'Distance from equilibrium',
        x: { label: 'Time (mean collision times)', min: 0, max: 5 },
        y: { label: 'H − H of the Maxwellian', log: true },
        height: 165,
      });
      this.pd = new Plot({
        title: 'Energy gained or lost',
        x: { label: 'Time (mean collision times)', min: 0, max: 5 },
        y: { label: 'Relative' },
        height: 145,
      });
      add(this.pH, this.pd);
      this.R = {
        e: readout('Greatest error of the distribution', '', { big: true }),
        t: readout('One evaluation, exact operator'),
        n: readout('One evaluation, network'),
        d: readout('Error on unseen states'),
      };
      this.body.append(
        group(
          null,
          choice({
            label: 'Start',
            wrap: true,
            options: [
              { id: 'mono', label: 'One speed' },
              { id: 'two', label: 'Two speeds' },
              { id: 'temps', label: 'Two temperatures' },
            ],
            value: this.init,
            on: (q) => {
              this.init = q as 'mono';
              this.solve();
            },
          }).el,
          choice({
            label: 'On the right',
            options: [
              { id: 'net', label: 'Network' },
              { id: 'bgk', label: 'BGK model' },
            ],
            value: this.who,
            on: (q) => {
              this.who = q as 'net';
              this.dirty = true;
            },
          }).el,
          toggle({
            label: 'Projection that conserves',
            value: this.proj,
            on: (q) => {
              this.proj = q;
              this.dirty = true;
            },
          }).el,
          this.R.e.el,
        ),
        group(null, this.pH.el, this.pd.el),
        group(null, this.R.t.el, this.R.n.el, this.R.d.el),
        group(
          'Colour',
          colorbar(
            SIGNED.gradient(),
            [
              { p: 0, t: 'too low' },
              { p: 0.5, t: 'right' },
              { p: 1, t: 'too high' },
            ],
            'Difference from the exact operator',
          ),
        ),
      );
      this.setBadge(
        'illustration',
        '**Both surfaces are distributions of speed**, not particles. Left the exact hard-sphere operator, right a network trained beforehand. Both run live.',
      );
    } else if (v === 'solution') {
      this.ps = new Plot({
        title: 'Velocity across the gap',
        x: { label: 'Position y/L', min: 0, max: 1 },
        y: { label: 'u / v₀', min: -0.55, max: 0.55 },
        height: 190,
      });
      add(this.ps);
      this.R = { t: readout('Time for one prediction'), e: readout('Error on unseen cases'), f: readout('Friction') };
      this.body.append(
        group(
          null,
          slider({
            label: 'Knudsen number',
            min: 0.08,
            max: 14,
            value: this.kn,
            log: true,
            on: (q) => {
              this.kn = q;
            },
          }).el,
          this.ps.el,
          this.R.f.el,
          this.R.t.el,
          this.R.e.el,
        ),
      );
      this.setBadge(
        'illustration',
        '**A surface predicted by a network.** White lines: Knudsen numbers of the training data. Dots: solutions it never saw.',
      );
    } else if (v === 'results') {
      this.pr = new Plot({
        title: 'Temperature in the shock',
        x: { label: 'Distance (upstream mean free paths)', min: -9, max: 9 },
        y: { label: 'T / T₁' },
        height: 200,
      });
      add(this.pr);
      this.R = {
        r: readout('Density, network against reference'),
        T: readout('Temperature, network against reference'),
      };
      this.body.append(
        group(
          null,
          choice({
            label: 'Mach number',
            wrap: true,
            options: ['2', '3', '5', '8', '10', '15', '20', '30'].map((q) => ({ id: q, label: q })),
            value: this.mach,
            on: (q) => {
              this.mach = q;
            },
          }).el,
          this.pr.el,
          this.R.r.el,
          this.R.T.el,
        ),
        group(
          'Read more',
          h(
            'ul',
            { class: 'links' },
            links.map(([a, u, n]) =>
              h('li', null, h('a', { href: u, target: '_blank', rel: 'noopener' }, a), h('span', null, n)),
            ),
          ),
        ),
      );
      this.setBadge(
        'illustration',
        '**Published data**, not a live run. The surface is the network’s temperature, the white lines are conventional solvers.',
      );
    } else {
      const g = this.gp,
        re = () => {
          this.gas?.dispose();
          this.gas = null;
          this.makeGas();
        };
      this.pg = new Plot({
        title: 'Along the line to the nose of the cylinder',
        x: { label: 'Distance from the centre (radii)' },
        y: { label: 'Relative to the free stream', min: 0 },
        height: 180,
      });
      add(this.pg);
      this.R = {
        n: readout('Simulators', '', { big: true }),
        r: readout('Particle updates per second'),
        c: readout('The same machine without the graphics card'),
      };
      this.body.append(
        group(null, this.R.n.el, this.R.r.el, this.R.c.el),
        group(
          null,
          choice({
            label: 'Simulators',
            wrap: true,
            options: [
              { id: '256', label: '65 thousand' },
              { id: '512', label: '262 thousand' },
              { id: '1024', label: '1 million' },
              { id: '2048', label: '4 million' },
            ],
            value: String(g.side),
            on: (q) => {
              g.side = +q;
              re();
            },
          }).el,
          slider({
            label: 'Mach number',
            min: 2,
            max: 20,
            value: g.Mach,
            step: 0.5,
            live: false,
            on: (q) => {
              g.Mach = q;
              re();
            },
          }).el,
          slider({
            label: 'Knudsen number, λ / radius',
            min: 0.03,
            max: 3,
            value: g.Kn,
            log: true,
            live: false,
            on: (q) => {
              g.Kn = q;
              re();
            },
          }).el,
          slider({
            label: 'Steps per picture',
            min: 1,
            max: 24,
            value: g.steps,
            step: 1,
            format: int,
            on: (q) => {
              g.steps = q;
            },
          }).el,
        ),
        group(
          null,
          choice({
            label: 'Show',
            options: [
              { id: '0', label: 'Density' },
              { id: '1', label: 'Temperature' },
              { id: '2', label: 'Mach number' },
            ],
            value: String(g.what),
            on: (q) => {
              g.what = +q as 0;
            },
          }).el,
          toggle({
            label: 'As a relief',
            value: g.relief,
            on: (q) => {
              g.relief = q;
              this.gpuPose();
            },
          }).el,
          toggle({
            label: 'Particles',
            value: g.show,
            on: (q) => {
              g.show = q;
            },
          }).el,
          this.pg.el,
        ),
      );
      this.gpuBadge();
    }
  }
  private setBadge(kind: 'illustration' | 'simulator', text: string): void {
    this.badge = { kind, text };
    this.app.setBadge(this.badge);
  }

  // ---- a physics-informed network, trained live -------------------------------------------------------
  private train(): void {
    this.job?.stop();
    this.hist = { it: [], r: [], i: [], c: [], e: [] };
    this.fr = null;
    this.playing = true;
    this.job = run<PinnFrame>(
      'pinn',
      { ...this.cfg, lr: 4e-3, iters: 6000, seed: 1 + Math.floor(Math.random() * 1000) },
      (f) => {
        this.fr = f;
        this.dirty = true;
        const H = this.hist;
        for (const q of f.hist) {
          H.it.push(H.it.length * 10);
          H.r.push(q.residual);
          H.i.push(q.initial);
          H.c.push(q.conservation);
          H.e.push(q.error);
        }
        if (f.done) {
          this.playing = false;
        }
      },
    );
  }
  private drawTrain(dt: number): void {
    const w = this.app.world,
      f = this.fr;
    w.lines.clear();
    w.over.clear();
    this.scan += dt * 7;
    let n = 0;
    if (f) {
      const S = f.sizes,
        X0 = -8.3,
        X1 = -0.6,
        xs = S.map((_, l) => X0 + ((X1 - X0) * l) / (S.length - 1)),
        pos = S.map((m, l) =>
          Array.from({ length: m }, (_, k) => {
            if (m <= 2) return [xs[l], m === 1 ? 0 : 1.5 - 3 * k, 0];
            const col = Math.ceil(Math.sqrt(m / 2)),
              row = Math.ceil(m / col);
            return [
              xs[l],
              ((k % row) / Math.max(1, row - 1) - 0.5) * 5.6,
              (Math.floor(k / row) / Math.max(1, col - 1) - 0.5) * 3.4,
            ];
          }),
        ),
        nv = f.v.length,
        j = Math.floor(this.scan) % nv;
      const am = hex(C.hot),
        cy = hex(C.cold);
      for (let l = 0; l + 1 < S.length; l++) {
        const W = f.W[l],
          m = S[l],
          k = S[l + 1];
        let mx = 0;
        for (const q of W) mx = Math.max(mx, Math.abs(q));
        const st = Math.max(1, Math.ceil((m * k) / 2600));
        for (let b = 0; b < k; b++)
          for (let a = 0; a < m; a++) {
            if ((a + b * m) % st) continue;
            const q = W[b * m + a] / mx,
              al = Math.pow(Math.abs(q), 1.5) * (m * k > 400 ? 0.62 : 0.85);
            if (al < 0.03) continue;
            const p = pos[l][a],
              o = pos[l + 1][b];
            w.lines.add(p[0], p[1], p[2], o[0], o[1], o[2], q > 0 ? am : cy, al, al, 1.1);
          }
      }
      S.forEach((m, l) => {
        for (let k = 0; k < m; k++) {
          const a = f.act[l][j * m + k] ?? 0,
            p = pos[l][k],
            b = Math.min(1, Math.abs(a)),
            c = a >= 0 ? am : cy;
          w.put(n, p[0], p[1], p[2], m <= 2 ? 0.26 : 0.15);
          w.color(n++, [0.24 + (c[0] - 0.24) * b, 0.32 + (c[1] - 0.32) * b, 0.44 + (c[2] - 0.44) * b], 1);
        }
      });
      this.L('in1', tex('t'), xs[0] - 0.5, 1.5, 0, 'big');
      this.L('in2', tex('v'), xs[0] - 0.5, -1.5, 0, 'big');
      this.L('out', tex('f(t,v)'), X1 + 0.1, 0.62, 0, 'big');
      const H = this.hf!,
        nt = PINN_NT,
        Q = 8.2,
        y0 = -2.4,
        Xv = (k: number) => 4.7 + (k / (nv - 1) - 0.5) * 6.6,
        Zt = (i: number) => (i / (nt - 1) - 0.5) * 6.0;
      if (this.dirty) {
        this.dirty = false;
        const c = new Float32Array(3);
        for (let b = 0; b < nt; b++)
          for (let a = 0; a < nv; a++) {
            const i = nt - 1 - b,
              F = f.F[i * nv + a],
              E = f.E[i * nv + a];
            SIGNED.put(Math.max(-1, Math.min(1, ((F - E) * 10) / 0.36)), c, 0);
            H.set(b * nv + a, Math.max(-0.2, F) * Q, [c[0] + 0.08, c[1] + 0.11, c[2] + 0.16]);
          }
        H.commit();
      }
      const i1 = Math.round((nt - 1) / 4);
      w.put(n, Xv(j), y0 + Math.max(0, f.F[i1 * nv + j]) * Q + 0.05, Zt(i1), 0.11);
      w.color(n++, [0.96, 0.98, 1], 1);
      for (const i of [0, i1, nt - 1])
        for (let k = 1; k < nv; k++)
          w.lines.add(
            Xv(k - 1),
            y0 + 0.03 + f.E[i * nv + k - 1] * Q,
            Zt(i),
            Xv(k),
            y0 + 0.03 + f.E[i * nv + k] * Q,
            Zt(i),
            [0.93, 0.96, 0.98],
            0.9,
            0.9,
            1.7,
          );
    }
    w.commit(dt, n);
    w.lines.add(1.4, -2.4, 3.2, 8.0, -2.4, 3.2, [0.93, 0.96, 0.98], 0.7, 0.7, 1.2);
    w.lines.add(8.2, -2.4, 3.0, 8.2, -2.4, -3.0, [0.93, 0.96, 0.98], 0.7, 0.7, 1.2);
    this.L('t', 'time', 8.7, -2.5, 0, 'dim');
    this.L('v', 'velocity', 4.7, -2.8, 3.4, 'dim');
    this.L('a', 'The network', -4.4, 3.65, 0);
    this.L('b', 'What it believes', 5, 2.1, 0);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private trainUI(): void {
    const f = this.fr,
      H = this.hist;
    if (!f) return;
    const S: Series[] = [
      { id: 'r', name: 'Residual of the equation', mark: 'line', color: C.md, x: H.it, y: H.r, source: 'live' },
    ];
    if (!this.cfg.hard) S.push({ id: 'i', name: 'Initial state', mark: 'line', color: C.boltz, x: H.it, y: H.i });
    if (this.cfg.conserve) S.push({ id: 'c', name: 'Conservation', mark: 'line', color: C.dsmc, x: H.it, y: H.c });
    this.pl.set(S);
    this.R.e.set(
      `${(f.error * 100).toFixed(2)} %`,
      f.done ? 'training finished' : f.it < 200 ? 'just started' : 'root mean square over time and velocity',
    );
    this.R.p.set(int(f.params));
    if (f.rate > 0 && !f.done) this.R.s.set(int(f.rate));
    const t = Array.from({ length: PINN_NT }, (_, i) => (4 * i) / (PINN_NT - 1));
    this.pm.set(
      [
        { id: 'n', name: 'Molecules', mark: 'line', color: C.md, x: t, y: t.map((_, i) => f.M[2 * i]) },
        { id: 'e', name: 'Energy', mark: 'line', color: C.boltz, x: t, y: t.map((_, i) => f.M[2 * i + 1]) },
      ],
      [{ axis: 'y', at: 0 }],
    );
  }

  // ---- a learned collision operator ----------------------------------------------------------------------
  private startOperator(): void {
    for (const k of ['hA', 'hB'] as const) {
      const m = (this[k] = new HeightField(56, 51, 6.6, 6.0, { lines: 5 }));
      m.mesh.position.set(k === 'hA' ? -4.2 : 4.2, -1.9, 0);
      m.mesh.visible = false;
      this.add(m.mesh);
    }
    if (this.lab2) {
      this.solve();
      return;
    }
    void json<OperatorFile>('operator-network.json')
      .then((f) => {
        this.op = f;
        this.lab2 = new OperatorLab(Mlp.fromJSON(f.net));
        if (this.view === 'operator') this.solve();
      })
      .catch(() => undefined);
  }
  private solve(): void {
    const L = this.lab2;
    if (!L) return;
    const g = (c: number, w: number) => (v: number) => Math.exp(-((v - c) ** 2) / (2 * w * w)),
      a = g(1.7, 0.24),
      b1 = g(0.7, 0.2),
      b2 = g(2.5, 0.22),
      fn =
        this.init === 'mono'
          ? a
          : this.init === 'two'
            ? (v: number) => b1(v) + 0.09 * b2(v)
            : (v: number) => 0.6 * Math.exp((-v * v) / 0.5) + 0.05 * Math.exp((-v * v) / 4.6);
    const g0 = L.state(fn),
      dt = 0.02,
      nt = 50,
      sub = 5,
      S = (this.sol = { t: [0], ex: [g0.slice()], net: [g0.slice()], raw: [g0.slice()], bgk: [g0.slice()] }),
      x = [g0.slice(), g0.slice(), g0.slice(), g0.slice()];
    for (let i = 1; i <= nt; i++) {
      for (let k = 0; k < sub; k++) {
        L.step(x[0], dt, 'exact');
        L.step(x[1], dt, 'projected');
        L.step(x[2], dt, 'raw');
        L.step(x[3], dt, 'bgk');
      }
      S.t.push(i * sub * dt);
      S.ex.push(x[0].slice());
      S.net.push(x[1].slice());
      S.raw.push(x[2].slice());
      S.bgk.push(x[3].slice());
    }
    const q = new Float64Array(OP.N),
      time = (f: () => void) => {
        let n = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 12) {
          for (let k = 0; k < 10; k++) f();
          n += 10;
        }
        return (performance.now() - t0) / n;
      };
    this.cost = { ex: time(() => L.exact(g0, q)), net: time(() => L.learned(g0, q, true)) };
    this.dirty = true;
  }
  private drawOperator(dt: number): void {
    const w = this.app.world,
      S = this.sol,
      L = this.lab2;
    w.commit(dt, 0);
    w.lines.clear();
    w.over.clear();
    if (S && L && this.dirty) {
      this.dirty = false;
      const R = this.who === 'bgk' ? S.bgk : this.proj ? S.net : S.raw,
        nt = 51,
        nc = 56,
        hE = L.ex.h,
        F = (g: Float64Array, c: number) => {
          const e = (c * c) / 2 / hE - 0.5,
            i = Math.max(0, Math.min(OP.N - 2, Math.floor(e))),
            u = Math.max(0, Math.min(1, e - i));
          return ((g[i] * (1 - u) + g[i + 1] * u) / hE) * c;
        };
      const c = new Float32Array(3);
      let worst = 0,
        sum = 0,
        ref = 0;
      for (let b = 0; b < nc; b++)
        for (let a = 0; a < nt; a++) {
          const v = (b / (nc - 1)) * 4.4,
            k = Math.min(S.t.length - 1, a),
            x = F(S.ex[k], v),
            y = F(R[k], v),
            k1 = (nt - 1 - a) * nc + b;
          DENSITY.put(Math.min(1, 0.12 + x / 1.1), c, 0);
          this.hA!.set(k1, x * 2.2, c);
          SIGNED.put(Math.max(-1, Math.min(1, (y - x) / 0.08)), c, 0);
          this.hB!.set(k1, y * 2.2, [c[0] + 0.07, c[1] + 0.1, c[2] + 0.14]);
        }
      for (let k = 0; k < S.t.length; k++) {
        let e = 0,
          r = 0;
        for (let i = 0; i < OP.N; i++) {
          e += Math.abs(R[k][i] - S.ex[k][i]);
          r += S.ex[k][i];
        }
        worst = Math.max(worst, e / r);
        sum += e;
        ref += r;
      }
      this.hA!.commit();
      this.hB!.commit();
      this.hA!.mesh.visible = this.hB!.mesh.visible = true;
      void sum;
      void ref;
      this.opUI(worst);
    }
    const ink = [0.93, 0.96, 0.98];
    for (const X of [-4.2, 4.2]) {
      w.lines.add(X - 3.3, -1.9, 3.15, X + 3.3, -1.9, 3.15, ink, 0.7, 0.7, 1.2);
      w.lines.add(X + 3.45, -1.9, 3, X + 3.45, -1.9, -3, ink, 0.7, 0.7, 1.2);
      this.L(`t${X}`, 'speed', X, -2.25, 3.3, 'dim');
      this.L(`c${X}`, 'time', X + 3.85, -2.05, 0, 'dim');
    }
    this.L('a', 'Exact collision operator', -4.2, 2.6, -1);
    this.L(
      'b',
      this.who === 'bgk' ? 'BGK model' : this.proj ? 'Network with projection' : 'Network without projection',
      4.2,
      2.6,
      -1,
    );
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private opUI(worst: number): void {
    const S = this.sol!,
      L = this.lab2!,
      m = (G: Float64Array[]) => G.map((g) => L.moments(g)),
      E = m(S.ex),
      N = m(S.net),
      W = m(S.raw),
      B = m(S.bgk),
      pos = (a: { H: number }[]) => a.map((q) => (q.H > 1e-7 ? q.H : NaN));
    this.pH.set([
      { id: 'e', name: 'Exact operator', mark: 'line', color: C.boltz, x: S.t, y: pos(E), source: 'live' },
      {
        id: 'n',
        name: 'Network with projection',
        mark: 'line',
        dash: [2, 4],
        width: 2.6,
        color: C.ai,
        x: S.t,
        y: pos(N),
        source: 'live',
      },
      { id: 'b', name: 'BGK', mark: 'line', dash: [6, 4], color: C.ns, x: S.t, y: pos(B), source: 'live' },
    ]);
    this.pd.set(
      [
        { id: 'n', name: 'With projection', mark: 'line', color: C.ai, x: S.t, y: N.map((q) => q.e / 1.5 - 1) },
        { id: 'r', name: 'Without', mark: 'line', color: C.ns, x: S.t, y: W.map((q) => q.e / 1.5 - 1) },
      ],
      [{ axis: 'y', at: 0 }],
    );
    this.R.e?.set(`${(100 * worst).toFixed(1)} %`, 'share of molecules in the wrong place, over the whole run');
    this.R.t?.set(`${fmt(this.cost.ex * 1000)} µs`);
    this.R.n?.set(`${fmt(this.cost.net * 1000)} µs`);
    if (this.op)
      this.R.d?.set(
        `${(100 * this.op.testError).toFixed(1)} %`,
        `of the collision term; BGK alone ${(100 * this.op.bgkError).toFixed(0)} %. ${int(this.op.parameters)} parameters, ${int(this.op.samples)} training pairs`,
      );
  }

  // ---- a learned solution operator ------------------------------------------------------------------------
  private startSolution(): void {
    const go = () => {
      const f = this.sur;
      if (!f || this.view !== 'solution') return;
      const m = 61,
        k = 64,
        H = (this.hs = new HeightField(k, m, 9, 6, { lines: 63 }));
      H.mesh.position.set(0, -0.2, 0);
      this.add(H.mesh);
      const c = new Float32Array(3);
      for (let a = 0; a < k; a++) {
        const Kn = 0.08 * Math.pow(175, a / (k - 1)),
          o = surrogate(f, Kn, m);
        for (let b = 0; b < m; b++) {
          THERMAL.put(0.5 + 0.9 * o.u[b], c, 0);
          H.set(b * k + a, o.u[b] * 4.2, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]);
        }
      }
      H.commit();
    };
    if (this.sur) go();
    else
      void json<Record<string, SurrogateFile>>('plates-network.json')
        .then((r) => {
          this.sur = r.couette;
          go();
        })
        .catch(() => undefined);
    if (!this.refs.length)
      void json<{ couette: { Kn: number; y: number[]; u: number[] }[] }>('plates-boltzmann.json')
        .then((r) => {
          this.refs = r.couette;
        })
        .catch(() => undefined);
  }
  private drawSolution(dt: number): void {
    const w = this.app.world,
      f = this.sur,
      X = (Kn: number) => (Math.log(Kn / 0.08) / Math.log(175) - 0.5) * 9,
      Z = (y: number) => -(y - 0.5) * 6,
      Y = (u: number) => -0.2 + u * 4.2;
    let n = 0;
    w.lines.clear();
    w.over.clear();
    const ink = [0.95, 0.97, 0.99];
    if (f) {
      const curve = (Kn: number, c: ArrayLike<number>, wd: number) => {
        const o = surrogate(f, Kn, 41);
        for (let i = 1; i < 41; i++)
          w.lines.add(
            X(Kn),
            Y(o.u[i - 1]) + 0.03,
            Z(o.y[i - 1]),
            X(Kn),
            Y(o.u[i]) + 0.03,
            Z(o.y[i]),
            c,
            0.95,
            0.95,
            wd,
          );
      };
      for (const k of f.trained) curve(k, ink, 1.5);
      curve(this.kn, hex(C.hot), 3.2);
      for (const r of this.refs)
        if (!f.trained.some((k) => Math.abs(k / r.Kn - 1) < 0.02))
          for (let i = 0; i < r.y.length; i += 3) {
            w.put(n, X(r.Kn), Y(r.u[i]) + 0.03, Z(r.y[i]), 0.055);
            w.color(n++, ink, 1);
          }
    }
    w.commit(dt, n);
    w.lines.box(-4.5, -2.4, -3, 4.5, 2.0, 3, [0.62, 0.72, 0.84], 0.35, 1);
    this.L('k', 'Knudsen number', 0, -2.75, 3.1, 'dim');
    for (const k of [0.1, 1, 10]) this.L(`k${k}`, String(k), X(k), -2.55, 3.05, 'dim');
    this.L('y', 'position across the gap', 5.1, -2.5, 0, 'dim');
    this.L('u', 'velocity', -4.9, 0, 3, 'dim');
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private solutionUI(): void {
    const f = this.sur;
    if (!f) return;
    const o = surrogate(f, this.kn, 61);
    let n = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 3) {
      surrogate(f, this.kn, 61);
      n++;
    }
    const ms = (performance.now() - t0) / n,
      S: Series[] = [{ id: 'a', name: 'Network', mark: 'line', color: C.ai, x: o.y, y: o.u, source: 'live' }],
      r = this.refs.find((q) => Math.abs(q.Kn / this.kn - 1) < 0.06);
    if (r)
      S.push({
        id: 'b',
        name: `Boltzmann equation, Kn = ${r.Kn}`,
        mark: 'dots',
        size: 6,
        color: C.boltz,
        x: r.y,
        y: r.u,
        source: 'precomputed',
      });
    this.ps.set(S);
    this.R.t.set(`${fmt(ms * 1000, 2)} µs`, 'for 61 positions, measured now');
    this.R.f.set(`${fmt(o.flux, 3)} ρ₀v₀²`);
    const e = f.tested;
    if (e.length)
      this.R.e.set(
        `${(100 * Math.max(...e.map((q) => q.u))).toFixed(2)} %`,
        `largest root-mean-square difference in velocity over ${e.length} test cases, relative to the wall velocity`,
      );
  }

  // ---- published results ----------------------------------------------------------------------------------
  private startResults(): void {
    const go = () => {
      const p = this.pub;
      if (!p || this.view !== 'results') return;
      const Ms = Object.keys(p.cases)
          .map(Number)
          .sort((a, b) => a - b),
        nx = 121,
        ny = 60,
        H = (this.hs = new HeightField(nx, ny, 10, 7, { lines: 200 }));
      H.mesh.position.set(0, -2.0, 0);
      this.add(H.mesh);
      const c = new Float32Array(3),
        prof = Ms.map((M) => {
          const q = p.cases[String(M)].pinn,
            T2 = rankineHugoniot(M).T2,
            x = grid(q);
          return Array.from({ length: nx }, (_, i) => (lerp(x, q.T, -9 + (18 * i) / (nx - 1)) - 1) / (T2 - 1));
        });
      for (let b = 0; b < ny; b++) {
        const m = (b / (ny - 1)) * (Ms.length - 1),
          k = Math.min(Ms.length - 2, Math.floor(m)),
          u = m - k;
        for (let a = 0; a < nx; a++) {
          const v = prof[k][a] * (1 - u) + prof[k + 1][a] * u;
          THERMAL.put(Math.min(1, v * 0.9), c, 0);
          H.set(b * nx + a, v * 3.2, [c[0] * 0.78, c[1] * 0.78, c[2] * 0.78]);
        }
      }
      H.commit();
    };
    if (this.pub) go();
    else
      void json<ShockFile>('bsi-shock.json')
        .then((p) => {
          this.pub = p;
          go();
        })
        .catch(() => undefined);
  }
  private drawResults(dt: number): void {
    const w = this.app.world,
      p = this.pub;
    w.commit(dt, 0);
    w.lines.clear();
    w.over.clear();
    if (p) {
      const Ms = Object.keys(p.cases)
        .map(Number)
        .sort((a, b) => a - b);
      Ms.forEach((M, k) => {
        const c = p.cases[String(M)],
          r = c.fsm ?? c.dgfs ?? c.proj ?? c.dsmc,
          T2 = rankineHugoniot(M).T2,
          x = grid(r),
          z = 3.5 - (7 * k) / (Ms.length - 1),
          on = String(M) === this.mach;
        for (let i = 1; i < r.T.length; i++)
          w.lines.add(
            (x[i - 1] / 18) * 10,
            -1.97 + ((r.T[i - 1] - 1) / (T2 - 1)) * 3.2,
            z,
            (x[i] / 18) * 10,
            -1.97 + ((r.T[i] - 1) / (T2 - 1)) * 3.2,
            z,
            on ? hex(C.hot) : [0.95, 0.97, 0.99],
            on ? 1 : 0.8,
            on ? 1 : 0.8,
            on ? 3.2 : 1.6,
          );
        this.L(`m${M}`, `Mach ${M}`, 5.7, -1.7 + 3.2, z, on ? '' : 'dim');
      });
    }
    this.L('x', 'distance through the shock', 0, -2.4, 3.9, 'dim');
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private resultsUI(): void {
    const c = this.pub?.cases[this.mach];
    if (!c) return;
    const key = c.fsm ? 'fsm' : c.dgfs ? 'dgfs' : c.proj ? 'proj' : 'dsmc',
      r = c[key],
      q = c.pinn,
      S: Series[] = [
        {
          id: 'r',
          name: key === 'dsmc' ? 'DSMC' : 'Deterministic Boltzmann',
          mark: 'line',
          color: C.boltz,
          x: grid(r),
          y: r.T,
          source: 'published',
        },
      ];
    if (key !== 'dsmc' && c.dsmc)
      S.push({
        id: 'd',
        name: 'DSMC',
        mark: 'dots',
        size: 4,
        color: C.dsmc,
        x: grid(c.dsmc),
        y: c.dsmc.T,
        source: 'published',
      });
    S.push({
      id: 'p',
      name: 'Network',
      mark: 'line',
      dash: [2, 4],
      width: 2.6,
      color: C.ai,
      x: grid(q),
      y: q.T,
      source: 'published',
    });
    this.pr.set(S);
    const err = (f: 'rho' | 'T') => {
      const X = grid(r),
        Y = r[f],
        x = grid(q),
        y = q[f];
      let a = 0,
        b = 0;
      for (let i = 0; i < X.length; i++) {
        if (X[i] < x[0] || X[i] > x[x.length - 1]) continue;
        const e = lerp(x, y, X[i]) - Y[i];
        a += e * e;
        b += Y[i] ** 2;
      }
      return `${(100 * Math.sqrt(a / b)).toFixed(2)} %`;
    };
    const n = `root-mean-square difference from ${key === 'dsmc' ? 'DSMC' : 'the deterministic solver'}`;
    this.R.r.set(err('rho'), n);
    this.R.T.set(err('T'), n);
  }

  // ---- millions of simulators on the graphics card ---------------------------------------------------------
  private startGpu(): void {
    const r = this.app.stage.renderer;
    if (!GpuGas.available(r)) {
      this.L('no', 'This device cannot compute with floating-point textures, which this view needs.', 0, 0, 0);
      return;
    }
    if (this.app.stage.quality.name === 'low') this.gp.side = Math.min(this.gp.side, 512);
    else if (this.app.stage.quality.name === 'medium') this.gp.side = Math.min(this.gp.side, 1024);
    this.makeGas();
    const W = 13.6,
      Hh = (W * 8) / 12.8,
      geo = new THREE.PlaneGeometry(W, Hh, 255, 159);
    const uni = {
      uP0: { value: null },
      uP1: { value: null },
      uInf: { value: 1 },
      uRelief: { value: 0 },
      uTop: { value: 5 },
      uN: { value: new THREE.Vector2(256, 160) },
      uWhat: { value: 0 },
      uRamp: { value: this.ramps[0] },
      uL: { value: new THREE.Vector2(12.8, 8) },
      uC: { value: new THREE.Vector2(4.6, 4) },
    };
    this.field = this.add(
      new THREE.Mesh(
        geo,
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: FIELD_V,
          fragmentShader: FIELD_F,
          uniforms: uni,
          side: THREE.DoubleSide,
        }),
      ),
    );
    this.field.frustumCulled = false;
    const pg = new THREE.BufferGeometry();
    pg.setDrawRange(0, 1);
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.dots = this.add(
      new THREE.Points(
        pg,
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: DOTS_V,
          fragmentShader: DOTS_F,
          transparent: true,
          depthWrite: false,
          uniforms: {
            uA: { value: null },
            uB: { value: null },
            uRamp: { value: this.ramps[2] },
            uSide: { value: 1024 },
            uSkip: { value: 1 },
            uL: { value: new THREE.Vector2(12.8, 8) },
            uW: { value: W },
            uPx: { value: 1.6 },
            uMach: { value: 5 },
            uA0: { value: 0.5 },
          },
        }),
      ),
    );
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    this.gpuPose();
  }
  private makeGas(): void {
    const g = this.gp;
    this.gas = new GpuGas(this.app.stage.renderer, { side: g.side, Mach: g.Mach, Kn: g.Kn, Tw: 1.5 });
    this.perf = { t: performance.now(), n: 0, rate: 0 };
    this.line = null;
    this.frames = 0;
    this.gpuBadge();
    if (!this.cpu) setTimeout(() => this.cpuTest(), 1200);
  }
  private gpuBadge(): void {
    this.setBadge(
      'simulator',
      `**${int(this.gp.side ** 2)} simulators on your graphics card**, live. BGK collision model. The map shows averages over cells; the dots are ${this.gp.side > 256 ? 'some of ' : ''}the simulators.`,
    );
  }
  private gpuPose(): void {
    const nar = this.app.stage.width < this.app.stage.height;
    this.app.stage.rig.flyTo(
      this.gp.relief
        ? { target: [0, nar ? 0 : 0.7, 0.4], yaw: 0, pitch: -0.78, dist: nar ? 34 : 17.5 }
        : { target: [0, nar ? 0 : 0.85, 0], yaw: 0, pitch: 0, dist: nar ? 34 : 18.5 },
      1.4,
    );
  }
  /** Speed of the same kind of work on one processor core: free flight and relaxation of the same simulators in plain code. */
  private cpuTest(): void {
    const n = 40000,
      a = new Float32Array(n * 5),
      m = new Float32Array(256 * 160 * 5);
    for (let i = 0; i < n * 5; i++) a[i] = Math.random();
    let k = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 60) {
      m.fill(0);
      for (let i = 0; i < n; i++) {
        const q = 5 * i,
          c = 5 * ((Math.floor(a[q + 1] * 160) % 160) * 256 + (Math.floor(a[q] * 256) % 256));
        m[c]++;
        m[c + 1] += a[q + 2];
        m[c + 2] += a[q + 3];
        m[c + 3] += a[q + 4];
        m[c + 4] += a[q + 2] ** 2 + a[q + 3] ** 2 + a[q + 4] ** 2;
      }
      for (let i = 0; i < n; i++) {
        const q = 5 * i,
          c = 5 * ((Math.floor(a[q + 1] * 160) % 160) * 256 + (Math.floor(a[q] * 256) % 256)),
          N = m[c],
          u = m[c + 1] / N,
          v = m[c + 2] / N,
          w = m[c + 3] / N,
          T = Math.max(1e-3, m[c + 4] / N - u * u - v * v - w * w);
        if (Math.random() < 0.05 * N * Math.pow(T, 0.19) * 0.01) {
          const s = Math.sqrt(T / 3);
          for (let z = 0; z < 3; z++)
            a[q + 2 + z] =
              [u, v, w][z] + s * Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.283 * Math.random());
        }
        a[q] = Math.abs((a[q] + a[q + 2] * 1e-4) % 1);
        a[q + 1] = Math.abs((a[q + 1] + a[q + 3] * 1e-4) % 1);
      }
      k++;
    }
    this.cpu = (k * n) / ((performance.now() - t0) / 1000);
  }
  private drawGpu(dt: number): void {
    const w = this.app.world,
      G = this.gas;
    w.commit(dt, 0);
    w.lines.clear();
    w.over.clear();
    if (G && this.field && this.dots) {
      if (this.playing) {
        for (let k = 0; k < this.gp.steps; k++) G.step();
        this.perf.n += this.gp.steps * G.N;
        this.frames++;
        if (this.frames % 40 === 0) {
          G.calibrate();
          this.readLine();
        }
      }
      const g = this.gp,
        u = (this.field.material as THREE.RawShaderMaterial).uniforms,
        M = G.mean,
        rh = rankineHugoniot(g.Mach),
        tb = this.field as THREE.Mesh;
      u.uP0.value = M[0];
      u.uP1.value = M[1];
      u.uInf.value = G.nInf;
      u.uWhat.value = g.what;
      u.uTop.value = g.what === 0 ? Math.max(4, 1.6 * rh.r2) : g.what === 1 ? rh.T2 * 1.08 : g.Mach * 1.02;
      u.uRamp.value = this.ramps[g.what === 0 ? 0 : 1];
      u.uRelief.value += ((g.relief ? 2.3 : 0) - (u.uRelief.value as number)) * Math.min(1, dt * 3);
      void tb;
      const d = (this.dots.material as THREE.RawShaderMaterial).uniforms,
        S = G.state;
      this.dots.visible = g.show && !g.relief;
      d.uA.value = S[0];
      d.uB.value = S[1];
      d.uSide.value = g.side;
      d.uMach.value = g.Mach;
      const n = Math.min(G.N, 90000);
      d.uSkip.value = Math.floor(G.N / n);
      this.dots.geometry.setDrawRange(0, n);
      d.uPx.value = 1.7 * this.app.stage.renderer.getPixelRatio();
      d.uA0.value = 0.55;
      const s = 13.6 / 12.8,
        cx = (4.6 - 6.4) * s,
        R = s,
        z = 0.02,
        ink = [0.93, 0.96, 0.98];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * 6.28319,
          b = ((i + 1) / 72) * 6.28319;
        w.over.add(
          cx + R * Math.cos(a),
          R * Math.sin(a),
          z,
          cx + R * Math.cos(b),
          R * Math.sin(b),
          z,
          ink,
          1,
          1,
          2.2,
        );
      }
      w.over.add(-6.5, 0, 0.05, -5.3, 0, 0.05, ink, 1, 1, 2.6);
      w.over.add(-5.3, 0, 0.05, -5.55, 0.13, 0.05, ink, 1, 1, 2.6);
      w.over.add(-5.3, 0, 0.05, -5.55, -0.13, 0.05, ink, 1, 1, 2.6);
      this.L('m', `Mach ${g.Mach}`, -5.9, 0.42, 0.05);
      this.L('c', 'cylinder', cx, 0, 0, 'dim');
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
  }
  private readLine(): void {
    const G = this.gas!,
      ny = G.ny,
      y0 = Math.floor(ny / 2) - 3,
      n = Math.floor(((G.c[0] - 1) / G.L[0]) * G.nx),
      d = G.read(0, y0, n, 6),
      x: number[] = [],
      r: number[] = [],
      T: number[] = [];
    for (let i = 0; i < n; i++) {
      let a = 0,
        u = 0,
        v = 0,
        z = 0,
        e = 0;
      for (let j = 0; j < 6; j++) {
        const k = 5 * (j * n + i);
        a += d[k];
        u += d[k + 1];
        v += d[k + 2];
        z += d[k + 3];
        e += d[k + 4];
      }
      if (a < 0.05) continue;
      u /= a;
      v /= a;
      z /= a;
      x.push(((i + 0.5) / G.nx) * G.L[0] - G.c[0]);
      r.push(a / 6 / G.nInf);
      T.push(((e / a - u * u - v * v - z * z) * 2) / 3);
    }
    this.line = { x, n: r, T };
  }
  private gpuUI(): void {
    const G = this.gas;
    if (!G) return;
    const now = performance.now(),
      el = (now - this.perf.t) / 1000;
    if (el > 1) {
      this.perf.rate = this.perf.n / el;
      this.perf.n = 0;
      this.perf.t = now;
    }
    this.R.n.set(int(G.N), `${fmt(G.N / (G.nx * G.ny), 2)} per cell on average, ${G.nx} × ${G.ny} cells`);
    if (this.playing && this.perf.rate)
      this.R.r.set(
        `${fmt(this.perf.rate / 1e6, 3)} million`,
        `${this.gp.steps} steps per picture. Raise the number until the picture slows down.`,
      );
    if (this.cpu)
      this.R.c.set(
        `${fmt(this.cpu / 1e6, 2)} million`,
        'one processor core doing the same operations, measured once',
      );
    const l = this.line,
      rh = rankineHugoniot(this.gp.Mach);
    if (l)
      this.pg.set(
        [
          { id: 'n', name: 'Density', mark: 'line', color: C.dsmc, x: l.x, y: l.n, source: 'live, graphics card' },
          {
            id: 'T',
            name: 'Temperature',
            mark: 'line',
            color: C.boltz,
            x: l.x,
            y: l.T,
            source: 'live, graphics card',
          },
        ],
        [
          { axis: 'y', at: rh.r2, label: 'density jump, Rankine–Hugoniot' },
          { axis: 'y', at: rh.T2, label: 'temperature jump' },
        ],
      );
  }

  frame(dt: number): void {
    const v = this.view;
    if (v === 'train') this.drawTrain(dt);
    else if (v === 'operator') this.drawOperator(dt);
    else if (v === 'solution') this.drawSolution(dt);
    else if (v === 'results') this.drawResults(dt);
    else this.drawGpu(dt);
    this.tUI += dt;
    if (this.tUI > 0.3) {
      this.tUI = 0;
      if (v === 'train') this.trainUI();
      else if (v === 'solution') this.solutionUI();
      else if (v === 'results') this.resultsUI();
      else if (v === 'gpu') this.gpuUI();
    }
  }
  parameters(): Record<string, number | string | boolean> {
    return this.view === 'train'
      ? { view: 'physics-informed network', ...this.cfg, steps: this.fr?.it ?? 0, error: this.fr?.error ?? NaN }
      : this.view === 'gpu'
        ? {
            view: 'GPU particle BGK',
            simulators: this.gp.side ** 2,
            Mach: this.gp.Mach,
            Kn_radius: this.gp.Kn,
            wall_temperature_ratio: 1.5,
          }
        : { view: NAME[this.view] };
  }
}
void buttons;

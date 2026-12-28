/** Chapter 11. The future of kinetic theory: networks that learn the solution, the collisions or a family of flows, and a solver on the graphics card. */
import * as THREE from 'three';
import { Chapter, type Topic, type TourStep } from '../app/chapter';
import { INK, LINE, Pen, type P3 } from '../app/pen';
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
  readout,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { clear, fmt, h, int } from '../ui/dom';
import { run, type Job } from '../solvers/run';
import { PINN_NT, type PinnFrame } from '../solvers/jobs';
import { Mlp } from '../physics/nn';
import { OperatorLab, OP, type OperatorFile } from '../physics/learned';
import { surrogate, type SurrogateFile } from '../physics/surrogate';
import { nsCouette, freeMolecularCouette } from '../physics/ns';
import { grid, type ShockFile } from './fluids/shock';
import { deltaHS } from './fluids/plane';
import { json, lerp, type Tries } from './fluids/problem';
import { rankineHugoniot } from '../physics/shock';

type View = 'train' | 'operator' | 'solution' | 'results' | 'gpu';
/** What of a view is in the picture. */
type Look = 'net' | 'goal' | 'both' | 'one';
interface Ask {
  look?: Look;
  /** training */
  hard?: boolean;
  conserve?: boolean;
  width?: number;
  fresh?: boolean;
  /** learned collisions */
  who?: 'net' | 'bgk';
  proj?: boolean;
  init?: 'mono' | 'two';
  /** learned solutions */
  kn?: number;
  wander?: boolean;
  tests?: boolean;
  beyond?: boolean;
  /** Mach numbers or Knudsen numbers one after the other */
  tries?: number[];
  mach?: number;
  /** graphics card */
  what?: -1 | 0 | 1 | 2;
  dots?: boolean;
  steps?: number;
}
const NAME: Record<View, string> = {
  train: 'Train a network',
  operator: 'Learn the collisions',
  solution: 'Learn the solutions',
  results: 'Shocks up to Mach 30',
  gpu: 'Your graphics card',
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
/** Knudsen numbers shown, and those between which the network was trained; size of the surface in the scene */
const LOW = 0.005,
  HIGH = 100,
  SEEN = [0.08, 14],
  WIDE = 11,
  TALL = 4.6;

/** Chapter 11: learning the Boltzmann equation, and running it on graphics hardware. */
export class FutureChapter extends Chapter {
  readonly id = 'future';
  readonly title = 'The future of kinetic theory';
  readonly short = 'Learning';
  readonly blurb =
    'Train a network on the equation in your browser, let another replace the collisions, and run millions of particles on your graphics card.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 11, h: 8.6, dist: 16 };
  topics: Topic[] = [
    {
      id: 'train',
      name: NAME.train,
      title: 'A network that learns an equation',
      steps: [
        {
          title: 'What is a neural network?',
          say: 'Every sphere is a **neuron**. It weighs the numbers that arrive on its lines, adds them up, bends the sum a little and passes it on. [[#ffb23e|Amber]] lines strengthen, [[#45bfe6|blue]] lines reverse. On the left two numbers go in, a time and a velocity. On the right one number comes out: how many molecules have this velocity at this time. The lines are all that the network knows.',
          more: 'A neuron computes $y=\\tanh\\left(\\sum_k w_k x_k+b\\right)$. The weights $w_k$ are the lines. This small network has about two hundred of them.',
          do: () => this.ask('train', { look: 'net', width: 12, hard: true, conserve: true, fresh: true }),
        },
        {
          title: 'What shall it find out?',
          say: 'This landscape is the right answer. From left to right: the velocity. From back to front: the time. The height: how many molecules there are. At the back, at the start, two streams fly against each other. Collisions mix them, and at the front only one bell curve is left, equilibrium. The network shall find this landscape by itself. It is told only the equation and the start.',
          more: 'The equation is the simplest model of collisions (BGK): $$\\partial_tf=\\nu\\,(M[f]-f)$$ Its exact solution is known, $f=M+(f_0-M)\\,e^{-\\nu t}$, so that every error can be measured.',
          do: () => this.ask('train', { look: 'goal' }),
        },
        {
          title: 'Learning means making smaller mistakes',
          say: 'Now it learns, live on your device. The computer asks for many times and velocities and measures how badly the answers violate the equation. Then every line is changed a tiny bit, so that the violation shrinks. Again, and again, thousands of times. The surface is what the network believes, the white lines are the truth. Where the surface is coloured it is still wrong.',
          more: 'The mistake is the mean square of $R=\\partial_tf-\\nu\\,(M[f]-f)$. The derivative with respect to time is taken of the network itself, by automatic differentiation, not on a grid. Such a network is called **physics-informed**.',
          deep: 'With the start built in, $f=f_0+(1-e^{-t})\\,g(v)\\,N(t,v)$ with the network $N$. The Maxwellian $M[f]$ is formed from the moments of the network output.',
          do: () => this.ask('train', { look: 'both', width: 32, hard: true, conserve: true, fresh: true }),
        },
        {
          title: 'A trap',
          say: 'The same network, but we have taken two aids away. The start is no longer built in, only asked for, and nobody checks whether molecules get lost. Its mistake in the equation falls quickly all the same. And yet the answer is wrong: the surface misses the white lines, and part of the molecules has vanished. It fits the equation, but it is not our gas. A small mistake in the equation proves nothing.',
          more: 'Every Maxwellian fulfils the equation, with any number of molecules. The network slowly finds its way back, but even after 6,000 steps its error is more than ten times as large as with the aids.',
          do: () => this.ask('train', { look: 'both', width: 32, hard: false, conserve: false, fresh: true }),
        },
        {
          title: 'Tell it what you know',
          say: 'The cure is to build in what is certain: how the gas starts, and that no molecule and no energy gets lost. After a few hundred steps the error is below one per cent. This is a lesson for all learning in physics: a network should not have to find out what we already know. Now it is your turn. Change the size of the network and switch the two aids on and off.',
          deep: 'What cannot be built in here: that $f$ is never negative, and that entropy never falls. Both hold for the exact solution, and the network obeys them only as well as it has learned.',
          do: () => this.ask('train', { look: 'both', width: 16, hard: true, conserve: true, fresh: true }),
        },
      ],
    },
    {
      id: 'operator',
      name: NAME.operator,
      title: 'A network instead of the collisions',
      steps: [
        {
          title: 'What collisions do to a gas',
          say: 'Collisions are the expensive part of every calculation. Here is the truth to begin with. From left to right: the speed. From back to front: the time. At the start all molecules have nearly the same speed, the sharp ridge at the back. Collisions make some faster and others slower. After a few of them everybody has reached the curve of Maxwell. In every step the computer adds up all possible collisions.',
          more: 'The gas consists of hard spheres and is the same in all directions, so that the speed alone matters. The energy axis has 48 cells, and the exact operator contains every pair of them.',
          do: () => this.ask('operator', { look: 'one', who: 'net', proj: true }),
        },
        {
          title: 'A network does the same',
          say: 'On the right a network has taken over. It was shown 11,700 examples beforehand: a state of the gas, and what collisions make of it. Now it runs on its own, from a start that it has never seen. The colours show how much it differs from the truth on the left. There is hardly any colour. It has not learned one solution, it has learned **what collisions do**.',
          more: 'The upper plot shows how both approach equilibrium, the distance measured by Boltzmann’s $H$.',
          do: () => this.ask('operator', { look: 'both', who: 'net', proj: true }),
        },
        {
          title: 'Better than a simple model',
          say: 'For decades collisions have often been replaced by a simple model: everybody heads for equilibrium at one common rate. This is the **BGK** model, now on the right. The colours show where it goes wrong, by up to ten per cent. The network keeps this model and learns only the correction. That is easier than learning everything from nothing.',
          more: '$$\\partial_tf=-\\nu\\,(f-M)+N_\\theta(f)$$ The idea follows the universal Boltzmann equation of Xiao and Frank (2021).',
          do: () => this.ask('operator', { look: 'both', who: 'bgk', proj: true }),
        },
        {
          title: 'Nothing may appear from nowhere',
          say: 'A network is never exact to the last digit. Without a safeguard the energy of the gas wavers by some ten millionths: look at the plot. Here that is harmless. But nobody can promise that it stays so, and in a long calculation small gifts can add up. So a **projection** follows every answer. It takes away what came from nowhere, and its line stays flat at zero.',
          more: 'The projection adds $M\\,(a+b\\,v^2)$ with the two numbers $a$ and $b$ that restore mass and energy.',
          deep: 'The H-theorem is not built in. That entropy grows for the learned operator is observed, not guaranteed.',
          do: () => this.ask('operator', { look: 'both', who: 'net', proj: false, init: 'two' }),
        },
      ],
    },
    {
      id: 'solution',
      name: NAME.solution,
      title: 'All answers at once',
      steps: [
        {
          title: 'One surface for every gas',
          say: 'Think of the two sliding plates in the last chapter. This surface holds their flow for every gas. From left to right the gas gets thinner. From front to back we go from the lower plate to the upper one. The height is the velocity of the gas. On the left the gas follows the plates, and the surface is steep. On the right it slips, and the surface is nearly flat. The whole surface comes from one network.',
          more: 'The network turns a Knudsen number and a position into velocity, temperature, density and friction. It has 1,348 adjustable numbers.',
          do: () => this.ask('solution', { kn: 0.5 }),
        },
        {
          title: 'What it has seen, and what not',
          say: 'The white lines are its eight lessons, solutions of the Boltzmann equation that it was shown. Everything between them it has filled in by itself. Is it right there? The dots are solutions for other gases, kept back on purpose. They lie on the surface. Only a test with cases that it has never seen shows whether a network has understood something or has learned by heart.',
          more: 'The largest error in the test cases is in the panel.',
          do: () => this.ask('solution', { kn: 0.5, tests: true }),
        },
        {
          title: 'A question, and at once an answer',
          say: 'The [[#ffb23e|amber]] line wanders from dense to thin gas, and the plot shows the flow for each. Every answer takes less than a thousandth of a second, while solving the Boltzmann equation takes many thousand times longer. This is what such networks are good for: once they are trained, one can try out very many cases quickly. Move the slider yourself.',
          do: () => this.ask('solution', { kn: 0.08, tests: true, wander: true }),
        },
        {
          title: 'Outside its lessons it guesses',
          say: 'But do not trust it blindly. In the dark parts on both sides there were no lessons. The surface still looks sensible there. The plot divides its friction by the right one. In the bright part the result is one. For dense gas it falls to zero and below: the gas would push the plates instead of slowing them down, a machine that runs for nothing. The network does not tell us when it guesses. We have to know.',
          more: 'The right value comes from Navier–Stokes with slip on the left, where that is reliable, from the Boltzmann equation in the middle, and from free flight on the right.',
          deep: 'The input contains $\\log\\mathrm{Kn}$. Beyond the training interval nothing in the loss has ever constrained the output. Known limits can be built in, for instance by learning only the ratio to an interpolation between them.',
          do: () => this.ask('solution', { kn: 0.01, tests: true, beyond: true }),
        },
      ],
    },
    {
      id: 'results',
      name: NAME.results,
      title: 'Shock waves up to Mach 30',
      steps: [
        {
          title: 'Found without a single example',
          say: 'Here learning has reached research. Each white line is a shock wave like the one in the last chapter, from Mach 2 in front to Mach 30 at the back. From left to right we go through the shock, and the height shows the temperature. The surface comes from networks that were given **only the Boltzmann equation**, not one solution. The white lines come from ordinary solvers.',
          more: 'The temperature is scaled from 0 before the shock to 1 behind it. The data are from the open benchmark Boltzmann-SI by the author of this site. They are shown as published, not computed here.',
          deep: 'The networks write $f$ as two Maxwellians times a learned factor and impose the residual, the conserved fluxes and a projection. They have a few thousand parameters.',
          do: () => this.ask('results', { mach: 5 }),
        },
        {
          title: 'How good are they?',
          say: 'The scene goes from one Mach number to the next, and the plot lays the network over the ordinary solution. The difference is around a tenth of a per cent or less. That is not a matter of course. You have seen how easily a network finds something that fits the equation and is still wrong. What must be conserved had to be built in here as well.',
          more: 'The two numbers under the plot are computed in your browser from the published curves.',
          do: () => this.ask('results', { tries: [2, 3, 5, 8, 10, 15, 20, 30] }),
        },
      ],
    },
    {
      id: 'gpu',
      name: NAME.gpu,
      title: 'Millions of particles in your hands',
      steps: [
        {
          title: 'Everybody moves at once',
          say: 'Each dot is a simulator, and your own graphics card moves them, right now. A gas comes from the left at five times the speed of sound and meets a cylinder. Fast dots are [[#ffb23e|amber]], slow ones [[#45bfe6|blue]]. A graphics card has very many small processors. Each looks after a few simulators, and all of them work at the same time. Nothing was computed beforehand.',
          more: 'Every pixel of a texture holds one simulator. In each step all of them fly, bounce off the cylinder, and exchange momentum and energy with the others in their cell.',
          deep: 'The collision term is the BGK model with $\\mu\\propto T^{0.81}$ and $\\mathrm{Pr}=1$, applied by resampling within the cells. It is a particle solution of a model equation, not DSMC of the full Boltzmann equation.',
          do: () => this.ask('gpu', { what: -1, dots: true }),
        },
        {
          title: 'The bow wave',
          say: 'The same gas as a map of the density: the brighter, the denser. In front of the cylinder the gas piles up, and a curved shock wave stands there, the **bow wave**. It is the shock that you have seen from inside, only bent around a body. Behind the cylinder there is hardly any gas. The molecules are too fast to turn around the corner.',
          more: 'The plot follows the line to the nose. Dashed: the density that the conservation laws demand behind a straight shock.',
          do: () => this.ask('gpu', { what: 0, dots: false }),
        },
        {
          title: 'How hot does it get?',
          say: 'Now the colour shows the temperature. In the bow wave the ordered motion of the stream turns into disordered motion, and that is heat. In front of the nose the gas is about nine times as hot as the gas that comes in. A capsule on its way back from space has this in front of its heat shield, at a far higher speed. The plot follows the line to the nose.',
          more: 'Behind a straight shock at Mach 5 the temperature is 8.7 times higher, and where the stream comes to rest 9.3 times.',
          do: () => this.ask('gpu', { what: 1, dots: false }),
        },
        {
          title: 'From dense to thin air',
          say: 'On its way down a capsule first meets very thin air. The scene goes through four kinds of gas, from dense to thin. The sharp bow wave gets broader and softer, and in the end it dissolves: the molecules fly to the cylinder without having met anybody on the way. Give each case some seconds until the flow has settled.',
          more: 'The free path is 0.05, 0.2, 0.7 and 2.5 times the radius of the cylinder.',
          do: () => this.ask('gpu', { what: 0, dots: false, tries: [0.05, 0.2, 0.7, 2.5] }),
        },
        {
          title: 'How fast is your card?',
          say: 'The panel shows how many simulators your graphics card moves in one second. Below it stands what a single ordinary processor core manages with the same work. Now raise the number of simulators and the steps per picture until the motion slows down. Then you know the limit of your device. Research codes use many such cards at once.',
          do: () => this.ask('gpu', { what: -1, dots: true, steps: 5 }),
        },
        {
          title: 'What remains open?',
          say: 'We started with a single molecule, found the Boltzmann equation, and have now met machines that learn it. Much is still open. How do we know how wrong a network is when nobody knows the right answer? How do we make sure that it never invents a negative number of molecules? How does all this work for gases that rotate, vibrate and react? Perhaps you will find an answer. Thank you for travelling along.',
          do: () => this.ask('gpu', { what: 2, dots: true }),
        },
      ],
    },
  ];
  private view: View | '' = '';
  private look: Look = 'both';
  private root!: THREE.Group;
  private pen!: Pen;
  private body!: HTMLElement;
  private playing = true;
  private R: Record<string, Readout> = {};
  private tUI = 0;
  private own: THREE.Object3D[] = [];
  private tries: Tries<number> | null = null;
  /** blocks of the panel that belong to some steps only */
  private parts: Record<string, HTMLElement> = {};
  private ctl: Record<string, { set: (v: never, silent?: boolean) => void }> = {};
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
  private pe!: Plot;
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
  private worst = 0;
  /** the plot of the energy belongs to the last step only */
  private gift = false;
  private hA: HeightField | null = null;
  private hB: HeightField | null = null;
  private cost = { ex: 0, net: 0 };
  private pd!: Plot;
  private pH!: Plot;
  // solution operator, published results
  private sur: SurrogateFile | null = null;
  private kn = 0.5;
  private wander = false;
  private phase = 0;
  private tests = false;
  private beyond = false;
  private ps!: Plot;
  private pf!: Plot;
  private cKn: Control | null = null;
  private refs: { Kn: number; y: number[]; u: number[]; pxy: number[] }[] = [];
  /** friction of the network over the right one, where theory gives it: in dense gas and in free flight */
  private fric: { K: number[]; ratio: number[] } | null = null;
  private pub: ShockFile | null = null;
  private mach = '5';
  private pr!: Plot;
  private hs: HeightField | null = null;
  // graphics card
  private gas: GpuGas | null = null;
  private field: THREE.Mesh | null = null;
  private dots: THREE.Points | null = null;
  private gp = { side: 1024, Mach: 5, Kn: 0.1, what: 0 as -1 | 0 | 1 | 2, relief: false, show: true, steps: 3 };
  private ramps: THREE.DataTexture[] = [];
  private pg!: Plot;
  private perf = { t: 0, n: 0, rate: 0 };
  private frames = 0;
  private line: { x: number[]; n: number[]; T: number[] } | null = null;
  private cpu = 0;
  private cannot = false;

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
        ? `${int(this.fr.it)} training steps`
        : this.view === 'gpu' && this.gas
          ? `${this.gas.time.toFixed(1)} R/v₀`
          : '',
  };
  tour: TourStep[] = [
    {
      say: 'A network with about twelve hundred numbers learns to solve a kinetic equation, here and now. It is given only the equation and the start. The surface shows what it believes, the white lines the truth.',
      do: () => this.app.openTopic('train', 2),
      time: 18,
    },
    {
      say: 'Another network has learned what collisions do. Left the truth, right the network, from a start that it has never seen. Colour would mark an error.',
      do: () => this.app.openTopic('operator', 1),
    },
    {
      say: 'A third network holds a whole family of answers, the flow between sliding plates for every gas. White lines mark its lessons, the dots are solutions that it never saw.',
      do: () => this.app.openTopic('solution', 1),
    },
    {
      say: 'Published results of the same idea with the full Boltzmann equation: shock waves up to Mach 30, found without a single example.',
      do: () => this.app.openTopic('results', 0),
    },
    {
      say: 'And raw power: hundreds of thousands of simulators, if you like up to four million, on your own graphics card. A gas at Mach 5 meets a cylinder.',
      do: () => this.app.openTopic('gpu', 0),
      time: 16,
    },
    {
      say: 'From one molecule to the Boltzmann equation, and from the equation to machines that learn it. Thank you for travelling along.',
      do: () => this.app.openTopic('gpu', 5),
    },
  ];
  /** Prepare what a step of the explanation is about. */
  private ask(v: View, o: Ask): void {
    const nar = this.app.narrow,
      was = this.look;
    this.look = o.look ?? 'both';
    this.tries = o.tries ? { list: o.tries, every: v === 'gpu' ? 16 : 5, k: 0, t: 0 } : null;
    this.playing = true;
    if (v === 'train') {
      this.cfg.hard = o.hard ?? this.cfg.hard;
      this.cfg.conserve = o.conserve ?? this.cfg.conserve;
      this.cfg.width = o.width ?? this.cfg.width;
      this.cfg.depth = 2;
      this.scan = 0;
    } else if (v === 'operator') {
      this.who = o.who ?? 'net';
      this.proj = o.proj ?? true;
      this.gift = !this.proj;
      const init = o.init ?? 'mono';
      if (this.init !== init) {
        this.init = init;
        this.sol = null;
      }
    } else if (v === 'solution') {
      this.kn = o.kn ?? 0.5;
      this.wander = !!o.wander;
      this.phase = 0;
      this.tests = !!o.tests;
      this.beyond = !!o.beyond;
    } else if (v === 'results') this.mach = String(o.tries?.[0] ?? o.mach ?? 5);
    else {
      this.gp.what = o.what ?? 0;
      this.gp.show = o.dots ?? true;
      this.gp.relief = false;
      this.gp.steps = o.steps ?? 3;
      const kn = o.tries?.[0] ?? 0.1;
      if ((this.gp.Kn !== kn || this.gp.Mach !== 5) && this.view === 'gpu') {
        this.gp.Kn = kn;
        this.gp.Mach = 5;
        this.makeGas();
      }
      this.gp.Kn = kn;
      this.gp.Mach = 5;
    }
    if (v !== this.view) this.open(v);
    else if (v === 'train' && (o.fresh || !this.fr)) this.train();
    else if (v === 'operator' && !this.sol) this.solve();
    if (was !== this.look) this.app.world.depart(0.9);
    this.dirty = true;
    this.sync();
    // where to look from, and how much has to fit into the window
    const one = this.look === 'net' || this.look === 'goal' || this.look === 'one' || nar,
      S: Record<View, [number, number, number, number, number]> = {
        train:
          this.look === 'net'
            ? [0, 0.1, 0.16, nar ? 13 : 11.6, 8.4]
            : one
              ? [0, nar ? -0.7 : 0, 0.4, nar ? 9.8 : 10, nar ? 10 : 8.6]
              : [0, 0.05, 0.3, 11.6, 11],
        operator:
          this.look === 'one'
            ? [0, nar ? -0.7 : 0, 0.4, 10, nar ? 10 : 8.6]
            : [0, nar ? -0.6 : 0, 0.36, nar ? 18.4 : 18, nar ? 12.4 : 11],
        solution: [0, nar ? -0.6 : 0, 0.36, nar ? 15.4 : 14, nar ? 10.4 : 8.8],
        results: [nar ? -0.4 : 0.3, nar ? -0.5 : 0, 0.56, nar ? 17.4 : 13.6, nar ? 11 : 9.4],
        gpu: [0, 0, 0, nar ? 13.8 : 14.4, 10],
      },
      q = S[v];
    this.frame3.w = q[3];
    this.frame3.h = q[4];
    this.app.stage.rig.flyTo(
      { target: [q[0], q[1], 0], yaw: v === 'solution' ? 0.42 : v === 'results' ? 0.36 : 0, pitch: q[2], dist: 16 },
      1.3,
    );
    this.app.syncTransport();
  }
  /** The reader has changed something: leave the prepared series. */
  private hand(): void {
    this.tries = null;
    this.wander = false;
  }
  /** Bring controls and blocks into line with the step. */
  private sync(): void {
    const c = this.ctl as Record<string, { set: (v: unknown, silent?: boolean) => void } | undefined>,
      g = this.gp;
    c.hard?.set(this.cfg.hard, true);
    c.conserve?.set(this.cfg.conserve, true);
    c.width?.set(this.cfg.width, true);
    c.depth?.set(this.cfg.depth, true);
    c.init?.set(this.init, true);
    c.who?.set(this.who, true);
    c.proj?.set(this.proj, true);
    c.kn?.set(this.kn, true);
    c.mach?.set(this.mach, true);
    c.side?.set(String(g.side), true);
    c.gMach?.set(g.Mach, true);
    c.gKn?.set(g.Kn, true);
    c.steps?.set(g.steps, true);
    c.what?.set(String(g.what), true);
    c.relief?.set(g.relief, true);
    c.show?.set(g.show, true);
    const p = this.parts;
    if (p.loss) p.loss.hidden = this.look === 'net' || this.look === 'goal';
    if (p.fric) p.fric.hidden = !this.beyond;
    if (p.H) p.H.hidden = this.gift;
    if (p.energy) p.energy.hidden = !this.gift;
    if (p.compare) p.compare.hidden = this.look === 'one';
    if (this.view === 'operator') this.opUI();
    if (this.view === 'gpu') this.gpuBadge();
  }
  enter(root: THREE.Group, panel: HTMLElement): void {
    this.root = root;
    this.view = '';
    this.pen = new Pen(this.app);
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 60;
    SHARED.uFog0.value = 30;
    this.body = h('div');
    panel.append(this.body);
    this.ramps = [DENSITY, THERMAL, SPEED].map((q) => this.ramp(q));
  }
  exit(): void {
    this.leave();
    this.pen.clear();
    this.view = '';
    this.ramps.forEach((t) => t.dispose());
  }
  reset(): void {
    this.playing = true;
    if (this.view === 'train') this.train();
    else if (this.view === 'operator') this.solve();
    else if (this.view === 'gpu') this.makeGas();
    else this.phase = 0;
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
    this.fr = null;
    for (const o of this.own) o.removeFromParent();
    this.own = [];
    this.hf = this.hA = this.hB = this.hs = null;
    this.gas?.dispose();
    this.gas = null;
    this.field = null;
    this.dots = null;
  }
  private add<T extends THREE.Object3D>(o: T): T {
    this.root.add(o);
    this.own.push(o);
    return o;
  }
  /** Change to another subject: its panel and its scene. */
  private open(v: View): void {
    this.leave();
    this.view = v;
    this.app.world.depart(1.2);
    this.panel(v);
    if (v === 'train') {
      this.hf = new HeightField(48, PINN_NT, 6.6, 6.0, { lines: 3 });
      this.hf.mesh.visible = false;
      this.add(this.hf.mesh);
      this.train();
    } else if (v === 'operator') this.startOperator();
    else if (v === 'solution') this.startSolution();
    else if (v === 'results') this.startResults();
    else this.startGpu();
  }
  private panel(v: View): void {
    for (const p of this.plots) p.dispose();
    this.plots = [];
    this.R = {};
    this.parts = {};
    this.ctl = {};
    const ctl = this.ctl as Record<string, unknown>,
      B = clear(this.body),
      add = (...p: Plot[]) => {
        this.plots.push(...p);
      },
      signed = (t: string) =>
        colorbar(
          SIGNED.gradient(),
          [
            { p: 0, t: 'too low' },
            { p: 0.5, t: 'right' },
            { p: 1, t: 'too high' },
          ],
          t,
        );
    if (v === 'train') {
      const c = this.cfg,
        again = () => {
          this.look = 'both';
          this.train();
          this.sync();
        };
      this.pe = new Plot({
        title: 'Error against the true solution',
        x: { label: 'Training step', min: 0 },
        y: { label: 'Per cent', log: true },
        height: 170,
      });
      this.pl = new Plot({
        title: 'Mistake in what it is told',
        x: { label: 'Training step', min: 0 },
        y: { label: 'Mean square', log: true },
        height: 165,
      });
      this.pm = new Plot({
        title: 'Molecules and energy, change from the start',
        x: { label: 'Time (mean collision times)', min: 0, max: 4 },
        y: { label: 'Relative' },
        height: 140,
      });
      add(this.pe, this.pl, this.pm);
      this.R = {
        e: readout('Error against the true solution', '', { big: true }),
        p: readout('Adjustable numbers in the network'),
        s: readout('Training steps per second'),
      };
      const hard = toggle({
          label: 'Build the start into the formula',
          value: c.hard,
          on: (q) => {
            c.hard = q;
            again();
          },
        }),
        cons = toggle({
          label: 'Check for lost molecules and energy',
          value: c.conserve,
          on: (q) => {
            c.conserve = q;
            again();
          },
        }),
        width = slider({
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
        depth = slider({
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
      Object.assign(ctl, { hard, conserve: cons, width, depth });
      this.parts.loss = group(null, this.R.e.el, this.pe.el, this.pl.el);
      B.append(
        this.parts.loss,
        group(
          null,
          hard.el,
          cons.el,
          width.el,
          depth.el,
          buttons(button('Train again from the start', again, 'main')),
          this.R.p.el,
          this.R.s.el,
        ),
        group(null, this.pm.el),
        group('Colour', signed('Error of the network, enlarged ten times')),
      );
      this.setBadge(
        'illustration',
        '**Spheres are neurons, not molecules.** The surface is the distribution f that the network believes in. It is trained live in your browser.',
      );
    } else if (v === 'operator') {
      this.pH = new Plot({
        title: 'Distance from equilibrium',
        x: { label: 'Time (mean collision times)', min: 0, max: 5 },
        y: { label: 'H − H of the Maxwellian', log: true },
        height: 175,
      });
      this.pd = new Plot({
        title: 'Energy gained or lost',
        x: { label: 'Time (mean collision times)', min: 0, max: 5 },
        y: { label: 'Millionths', min: -20, max: 20 },
        height: 165,
      });
      add(this.pH, this.pd);
      this.R = {
        e: readout('Greatest error of the distribution', '', { big: true }),
        t: readout('One evaluation, exact operator'),
        n: readout('One evaluation, network'),
        d: readout('Error on unseen states'),
      };
      const init = choice({
          label: 'Speeds at the start',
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
        }),
        who = choice({
          label: 'On the right',
          options: [
            { id: 'net', label: 'Network' },
            { id: 'bgk', label: 'BGK model' },
          ],
          value: this.who,
          on: (q) => {
            this.who = q as 'net';
            this.look = 'both';
            this.dirty = true;
          },
        }),
        proj = toggle({
          label: 'Projection that keeps the energy',
          value: this.proj,
          on: (q) => {
            this.proj = q;
            this.dirty = true;
            this.gift = true;
            this.sync();
          },
        });
      Object.assign(ctl, { init, who, proj });
      this.parts.H = group(null, this.pH.el);
      this.parts.compare = group(null, this.R.e.el);
      this.parts.energy = group(null, this.pd.el);
      B.append(
        this.parts.compare,
        this.parts.H,
        this.parts.energy,
        group(null, who.el, init.el, proj.el),
        group(null, this.R.d.el, this.R.t.el, this.R.n.el),
        group('Colour', signed('Difference from the exact operator')),
      );
      this.setBadge(
        'illustration',
        '**Both surfaces are distributions of speed**, not particles. Left the exact hard-sphere operator, right a network trained beforehand. Both run live.',
      );
    } else if (v === 'solution') {
      this.ps = new Plot({
        title: 'Velocity across the gap',
        x: { label: 'Height in the gap, y/L', min: 0, max: 1 },
        y: { label: 'Velocity u / v₀', min: -0.55, max: 0.55 },
        height: 180,
      });
      this.pf = new Plot({
        title: 'Friction: network over the right value',
        x: { label: 'Knudsen number', log: true, min: LOW, max: HIGH },
        y: { label: 'Ratio', min: -1, max: 1.5 },
        height: 190,
      });
      add(this.pf, this.ps);
      this.R = {
        t: readout('Time for one answer'),
        e: readout('Largest error in the test cases'),
        f: readout('Friction'),
      };
      const kn = slider({
        label: 'Knudsen number',
        min: LOW,
        max: HIGH,
        value: this.kn,
        log: true,
        on: (q) => {
          this.hand();
          this.kn = q;
        },
      });
      ctl.kn = this.cKn = kn;
      this.parts.fric = group(null, this.pf.el);
      B.append(this.parts.fric, group(null, kn.el, this.ps.el, this.R.f.el, this.R.t.el, this.R.e.el));
      this.setBadge(
        'illustration',
        '**A surface predicted by a network**, not particles. White lines: the cases that it was trained on. Dots: solutions that it never saw.',
      );
    } else if (v === 'results') {
      this.pr = new Plot({
        title: 'Temperature in the shock',
        x: { label: 'Distance (free paths of the incoming gas)', min: -9, max: 9 },
        y: { label: 'T / T₁' },
        height: 200,
      });
      add(this.pr);
      this.R = {
        T: readout('Temperature, network against reference'),
        r: readout('Density, network against reference'),
      };
      const mach = choice({
        label: 'Mach number',
        wrap: true,
        options: ['2', '3', '5', '8', '10', '15', '20', '30'].map((q) => ({ id: q, label: q })),
        value: this.mach,
        on: (q) => {
          this.hand();
          this.mach = q;
        },
      });
      ctl.mach = mach;
      B.append(
        group(null, this.pr.el, this.R.T.el, this.R.r.el, mach.el),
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
          this.hand();
          this.makeGas();
        };
      this.pg = new Plot({
        title: 'Along the line to the nose of the cylinder',
        x: { label: 'Distance from the centre (radii)' },
        y: { label: 'Relative to the free stream', min: 0 },
        height: 185,
      });
      add(this.pg);
      this.R = {
        n: readout('Simulators', '', { big: true }),
        r: readout('Moved per second by your graphics card'),
        c: readout('The same work on one processor core'),
      };
      const what = choice({
          label: 'Show',
          wrap: true,
          options: [
            { id: '-1', label: 'Particles' },
            { id: '0', label: 'Density' },
            { id: '1', label: 'Temperature' },
            { id: '2', label: 'Mach number' },
          ],
          value: String(g.what),
          on: (q) => {
            g.what = +q as 0;
            if (g.what < 0) {
              g.show = true;
              g.relief = false;
            }
            this.sync();
            this.gpuPose();
          },
        }),
        show = toggle({
          label: 'Particles on the map',
          value: g.show,
          on: (q) => {
            g.show = q;
          },
        }),
        relief = toggle({
          label: 'Map as a relief',
          value: g.relief,
          on: (q) => {
            g.relief = q;
            if (q && g.what < 0) g.what = 0;
            this.sync();
            this.gpuPose();
          },
        }),
        side = choice({
          label: 'Number of simulators',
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
        }),
        steps = slider({
          label: 'Steps per picture',
          min: 1,
          max: 24,
          value: g.steps,
          step: 1,
          format: int,
          on: (q) => {
            g.steps = q;
          },
        }),
        gMach = slider({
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
        }),
        gKn = slider({
          label: 'Knudsen number: free path over radius',
          min: 0.03,
          max: 3,
          value: g.Kn,
          log: true,
          live: false,
          on: (q) => {
            g.Kn = q;
            re();
          },
        });
      Object.assign(ctl, { what, show, relief, side, steps, gMach, gKn });
      B.append(
        group(null, this.R.n.el, this.R.r.el, this.R.c.el, side.el, steps.el),
        group(null, this.pg.el),
        group(null, what.el, show.el, relief.el, gMach.el, gKn.el),
      );
      this.gpuBadge();
    }
  }
  private setBadge(kind: 'illustration' | 'simulator', text: string): void {
    this.badge = { kind, text };
    this.app.setBadge(this.badge);
  }
  /** The floor of a surface with named axes. Ticks are given as places in the scene. */
  private floor(
    k: string,
    at: [number, number, number, number],
    x: [number, string][],
    z: [number, string][],
    names: [string, string],
  ): void {
    const { pen } = this,
      [X, y, w, d] = at,
      zf = d + 0.2,
      xr = X + w + 0.2;
    pen.line([X - w, y, zf], [X + w, y, zf], LINE, 0.8, 1.3, pen.lines);
    pen.line([xr, y, -d], [xr, y, d], LINE, 0.8, 1.3, pen.lines);
    for (const [p, t] of x) {
      pen.line([p, y, zf], [p, y, zf + 0.12], LINE, 0.8, 1.3, pen.lines);
      pen.text(`${k}x${t}`, t, [p, y, zf + 0.12], 'ax', { dy: 11 });
    }
    for (const [p, t] of z) {
      pen.line([xr, y, p], [xr + 0.12, y, p], LINE, 0.8, 1.3, pen.lines);
      pen.text(`${k}z${t}`, t, [xr + 0.14, y, p], 'ax', { align: 'l', dx: 4 });
    }
    pen.text(`${k}xn`, names[0], [X, y, zf + 0.12], 'ax', { dy: 28 });
    if (names[1])
      pen.text(`${k}zn`, names[1], [xr + 0.14, y, 0], 'ax', { align: 'l', dx: this.app.narrow ? 14 : 22 });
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
          H.e.push(100 * q.error);
        }
        if (f.done) this.playing = false;
      },
    );
  }
  private drawTrain(dt: number): void {
    const { pen } = this,
      w = this.app.world,
      f = this.fr,
      nar = this.app.narrow,
      net = this.look === 'net' || (this.look === 'both' && !nar),
      two = this.look === 'both' && !nar,
      surf = this.look !== 'net',
      Xs = 0,
      y0 = two ? -4 : -2.4;
    this.scan += dt * (this.look === 'net' ? 3.2 : 7);
    let n = 0;
    if (this.hf) {
      this.hf.mesh.visible = surf && !!f;
      this.hf.mesh.position.set(Xs, y0, 0);
    }
    if (f) {
      const nv = f.v.length,
        nt = PINN_NT,
        j = Math.floor(this.scan) % nv,
        i1 = Math.round((nt - 1) / 4),
        Q = 8.2;
      if (net) n = this.neurons(f, j, two ? [-4.4, 4.4] : [-4.1, 4.1], n, two ? [3.6, 2.4] : [0, 5.6]);
      if (this.look === 'net') {
        const out = Math.max(0, f.F[i1 * nv + j]);
        pen.text('t1', 'time', [-4.5, 1.5, 0], 'dim', { align: 'r', dy: -12 });
        pen.text('t2', '<b>1.0</b>', [-4.5, 1.5, 0], 'num count', { align: 'r', dy: 9 });
        pen.text('v1', 'velocity', [-4.5, -1.5, 0], 'dim', { align: 'r', dy: -12 });
        pen.text('v2', `<b>${f.v[j].toFixed(1).replace('-', '−')}</b>`, [-4.5, -1.5, 0], 'num count', {
          align: 'r',
          dy: 9,
        });
        pen.text('o1', 'how many', [4.5, 0, 0], 'dim', { align: 'l', dy: -12 });
        pen.text('o2', `<b>${out.toFixed(2)}</b>`, [4.5, 0, 0], 'num count', { align: 'l', dy: 9 });
        pen.text('i', 'in', [-4.1, -3.5, 0], 'dim');
        pen.text('h', 'two layers of neurons', [0, -3.5, 0], 'dim');
        pen.text('o', 'out', [4.1, -3.5, 0], 'dim');
      } else if (two) {
        pen.text('t1', 'time', [-4.7, 3.6 + 0.65, 0], 'dim', { align: 'r' });
        pen.text('v1', 'velocity', [-4.7, 3.6 - 0.65, 0], 'dim', { align: 'r' });
        pen.text('o1', 'how many', [4.7, 3.6, 0], 'dim', { align: 'l' });
      }
      if (surf) {
        const Xv = (k: number) => Xs + (k / (nv - 1) - 0.5) * 6.6,
          Zt = (i: number) => (i / (nt - 1) - 0.5) * 6.0,
          goal = this.look === 'goal';
        if (this.dirty) {
          this.dirty = false;
          const c = new Float32Array(3);
          for (let b = 0; b < nt; b++)
            for (let a = 0; a < nv; a++) {
              const i = nt - 1 - b,
                E = f.E[i * nv + a],
                F = goal ? E : f.F[i * nv + a];
              if (goal) DENSITY.put(Math.min(1, 0.14 + F / 0.45), c, 0);
              else {
                SIGNED.put(Math.max(-1, Math.min(1, ((F - E) * 10) / 0.36)), c, 0);
                c[0] += 0.08;
                c[1] += 0.11;
                c[2] += 0.16;
              }
              this.hf!.set(b * nv + a, Math.max(-0.2, F) * Q, c);
            }
          this.hf!.commit();
        }
        // the true solution at a few times
        for (const s of [0, 0.125, 0.25, 0.5, 1]) {
          const i = Math.round((nt - 1) * s);
          for (let k = 1; k < nv; k++)
            pen.line(
              [Xv(k - 1), y0 + 0.03 + f.E[i * nv + k - 1] * Q, Zt(i)],
              [Xv(k), y0 + 0.03 + f.E[i * nv + k] * Q, Zt(i)],
              INK,
              0.95,
              s === 0 || s === 1 ? 2.6 : 1.7,
              pen.lines,
            );
        }
        const vm = f.v[nv - 1],
          X = (q: number) => Xs + (q / vm) * 3.3;
        this.floor(
          's',
          [Xs, y0, 3.3, 3],
          [-3, -2, -1, 0, 1, 2, 3].filter((q) => Math.abs(q) < vm).map((q) => [X(q), String(q).replace('-', '−')]),
          [
            [-3, '0'],
            [3, '4'],
          ],
          ['velocity', 'time'],
        );
        const top = y0 + 0.36 * Q;
        pen.text('s0', 'the start: two streams', [Xs, top + 0.55, -3], 'bk', { dy: -8 });
        pen.text('s1', 'at the end: equilibrium', [Xs, y0 + f.E[(nt - 1) * nv + (nv >> 1)] * Q, 3], 'bk', {
          dy: -17,
        });
        if (!goal && f.it > 0) {
          const m = 1 + f.M[2 * (nt - 1)];
          pen.text(
            'er',
            `error <b>${(100 * f.error).toFixed(f.error < 0.1 ? 1 : 0)} %</b>${this.cfg.conserve ? '' : `, molecules left <b>${(100 * m).toFixed(0)} %</b>`}`,
            [Xs, top + 1.25, -3],
            'num bk',
            { dy: -10 },
          );
        }
      }
    } else pen.text('wait', 'starting', [0, 0, 0], 'dim');
    w.commit(dt, n);
    w.ghost.commit(0);
  }
  /** Neurons and lines between two borders; the neurons light up for velocity j. */
  private neurons(
    f: PinnFrame,
    j: number,
    [X0, X1]: [number, number],
    n: number,
    [Y, tall]: [number, number],
  ): number {
    const w = this.app.world,
      S = f.sizes,
      xs = S.map((_, l) => X0 + ((X1 - X0) * l) / (S.length - 1)),
      pos = S.map((m, l) =>
        Array.from({ length: m }, (_, k): P3 => {
          if (m <= 2) return [xs[l], Y + (m === 1 ? 0 : (0.27 - 0.54 * k) * tall), 0];
          const col = m <= 12 ? 2 : Math.ceil(Math.sqrt(m / 2)),
            row = Math.ceil(m / col);
          return [
            xs[l],
            Y + ((k % row) / Math.max(1, row - 1) - 0.5) * tall,
            (Math.floor(k / row) / Math.max(1, col - 1) - 0.5) * (m <= 12 ? 2 : 3.4),
          ];
        }),
      ),
      am = hex(C.hot),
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
            al = Math.pow(Math.abs(q), m * k > 200 ? 1.5 : 1) * (m * k > 400 ? 0.62 : 0.85);
          if (al < 0.03) continue;
          this.pen.line(pos[l][a], pos[l + 1][b], q > 0 ? am : cy, al, m * k > 200 ? 1.1 : 1.8, this.pen.lines);
        }
    }
    S.forEach((m, l) => {
      for (let k = 0; k < m; k++) {
        const a = f.act[l][j * m + k] ?? 0,
          p = pos[l][k],
          b = Math.min(1, Math.abs(a)),
          c = a >= 0 ? am : cy;
        w.put(n, p[0], p[1], p[2], (m <= 2 ? 0.26 : m <= 12 ? 0.21 : 0.15) * (tall < 4 ? 0.8 : 1));
        w.color(n++, [0.24 + (c[0] - 0.24) * b, 0.32 + (c[1] - 0.32) * b, 0.44 + (c[2] - 0.44) * b], 1);
      }
    });
    return n;
  }
  private trainUI(): void {
    const f = this.fr,
      H = this.hist;
    if (!f) return;
    const S: Series[] = [
      { id: 'r', name: 'The equation', mark: 'line', color: C.md, x: H.it, y: H.r, source: 'live' },
    ];
    if (!this.cfg.hard) S.push({ id: 'i', name: 'The start', mark: 'line', color: C.boltz, x: H.it, y: H.i });
    if (this.cfg.conserve)
      S.push({ id: 'c', name: 'Molecules and energy', mark: 'line', color: C.dsmc, x: H.it, y: H.c });
    this.pl.set(S);
    this.pe.set([
      {
        id: 'e',
        name: 'Error of the network',
        mark: 'line',
        color: C.ai,
        width: 2.4,
        x: H.it,
        y: H.e,
        source: 'live',
      },
    ]);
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
    const { pen } = this,
      w = this.app.world,
      S = this.sol,
      L = this.lab2,
      nar = this.app.narrow,
      one = this.look === 'one',
      Y0 = one ? -2.3 : -3.1,
      HI = one ? 2.4 : 3.4,
      XA = one ? 0 : -4.1,
      XB = 4.1;
    w.commit(dt, 0);
    w.ghost.commit(0);
    if (!S || !L) {
      pen.text('wait', 'loading', [0, 0, 0], 'dim');
      return;
    }
    this.hA!.mesh.position.set(XA, Y0, 0);
    this.hB!.mesh.position.set(XB, Y0, 0);
    if (this.dirty) {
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
        },
        c = new Float32Array(3);
      this.worst = 0;
      for (let b = 0; b < nc; b++)
        for (let a = 0; a < nt; a++) {
          const v = (b / (nc - 1)) * 4.4,
            k = Math.min(S.t.length - 1, a),
            x = F(S.ex[k], v),
            y = F(R[k], v),
            k1 = (nt - 1 - a) * nc + b;
          DENSITY.put(Math.min(1, 0.12 + x / 1.1), c, 0);
          this.hA!.set(k1, x * HI, c);
          SIGNED.put(Math.max(-1, Math.min(1, (y - x) / 0.08)), c, 0);
          this.hB!.set(k1, y * HI, [c[0] + 0.07, c[1] + 0.1, c[2] + 0.14]);
        }
      for (let k = 0; k < S.t.length; k++) {
        let e = 0,
          r = 0;
        for (let i = 0; i < OP.N; i++) {
          e += Math.abs(R[k][i] - S.ex[k][i]);
          r += S.ex[k][i];
        }
        this.worst = Math.max(this.worst, e / r);
      }
      this.hA!.commit();
      this.hB!.commit();
      this.opUI();
    }
    this.hA!.mesh.visible = true;
    this.hB!.mesh.visible = !one;
    // the speed axis in units of the mean speed at the end
    const mean = Math.sqrt(8 / Math.PI),
      X = (c: number) => (q: number) => c + ((q * mean) / 4.4 - 0.5) * 6.6,
      T: [number, string][] = [
        [-3, '0'],
        [3, '5'],
      ];
    for (const [k, c] of [
      ['a', XA],
      ['b', XB],
    ] as const) {
      if (k === 'b' && one) continue;
      this.floor(
        k,
        [c, Y0, 3.3, 3],
        [0, 1, 2].map((q) => [X(c)(q), String(q)]),
        T,
        [nar && !one ? 'speed' : 'speed, over the mean speed', nar && !one ? '' : 'time'],
      );
    }
    if (one) {
      pen.text('s0', 'the start: nearly one speed', [XA - 0.6, Y0 + 1.6 * HI, -3], 'bk', { dy: -12 });
      pen.text('s1', 'at the end: the curve of Maxwell', [XA - 0.5, Y0 + 0.62 * HI, 3], 'bk', { dy: -12 });
      return;
    }
    const top = Y0 + 1.6 * HI + 0.55;
    pen.text('ta', nar ? '<b>the truth</b>' : '<b>the truth:</b> all collisions', [XA, top, -3], '');
    pen.text(
      'tb',
      this.who === 'bgk'
        ? nar
          ? '<b>simple model</b>'
          : '<b>the simple model</b>, BGK'
        : nar
          ? '<b>the network</b>'
          : `<b>the network</b>${this.proj ? '' : ', without projection'}`,
      [XB, top, -3],
      '',
    );
    pen.text(
      'er',
      `differs by <b>${(100 * this.worst).toFixed(this.worst < 0.01 ? 2 : 0)} %</b> at most`,
      [XB, top, -3],
      'num',
      {
        dy: 21,
      },
    );
  }
  private opUI(): void {
    const S = this.sol,
      L = this.lab2;
    if (!S || !L || this.view !== 'operator') return;
    const m = (G: Float64Array[]) => G.map((g) => L.moments(g)),
      E = m(S.ex),
      N = m(S.net),
      W = m(S.raw),
      B = m(S.bgk),
      pos = (a: { H: number }[]) => a.map((q) => (q.H > 1e-7 ? q.H : NaN)),
      drift = (a: { e: number }[]) => a.map((q) => 1e6 * (q.e / a[0].e - 1)),
      two = this.look !== 'one';
    this.pH.set([
      { id: 'e', name: 'Exact operator', mark: 'line', color: C.boltz, x: S.t, y: pos(E), source: 'live' },
      ...(two
        ? ([
            {
              id: 'n',
              name: 'Network',
              mark: 'line',
              dash: [2, 4],
              width: 2.6,
              color: C.ai,
              x: S.t,
              y: pos(N),
              source: 'live',
            },
            {
              id: 'b',
              name: 'BGK model',
              mark: 'line',
              dash: [6, 4],
              color: C.ns,
              x: S.t,
              y: pos(B),
              source: 'live',
            },
          ] as Series[])
        : []),
    ]);
    this.pd.set(
      [
        { id: 'n', name: 'Network with projection', mark: 'line', color: C.ai, x: S.t, y: drift(N) },
        ...(this.proj
          ? []
          : ([{ id: 'r', name: 'Without', mark: 'line', color: C.loss, x: S.t, y: drift(W) }] as Series[])),
      ],
      [{ axis: 'y', at: 0 }],
    );
    this.R.e?.set(`${(100 * this.worst).toFixed(2)} %`, 'share of molecules in the wrong place, over the whole run');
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
        k = 97,
        H = (this.hs = new HeightField(k, m, WIDE, 6, { lines: 12 }));
      H.mesh.position.set(0, 0, 0);
      this.add(H.mesh);
      const c = new Float32Array(3);
      for (let a = 0; a < k; a++) {
        const Kn = LOW * Math.pow(HIGH / LOW, a / (k - 1)),
          o = surrogate(f, Kn, m),
          // dark where there were no lessons
          s = Kn > SEEN[0] * 0.96 && Kn < SEEN[1] * 1.04 ? 0.8 : 0.3;
        for (let b = 0; b < m; b++) {
          THERMAL.put(0.5 + 0.9 * o.u[b], c, 0);
          H.set(b * k + a, o.u[b] * TALL, [c[0] * s, c[1] * s, c[2] * s]);
        }
      }
      H.commit();
      // friction: of the network, and as known from theory at both ends
      const K = Array.from({ length: 90 }, (_, i) => LOW * Math.pow(HIGH / LOW, i / 89)),
        w = { a: { T: 1, U: -0.5 }, b: { T: 1, U: 0.5 } },
        fm = Math.abs(freeMolecularCouette(w.a, w.b).pxy);
      this.fric = {
        K,
        ratio: K.map((q) => {
          const right =
            q < 0.085 ? Math.abs(nsCouette(deltaHS(q), 0.5, w.a, w.b, 'kinetic', 61).pxy) : q > 45 ? fm : NaN;
          return Math.max(-1.2, -surrogate(f, q, 9).flux / right);
        }),
      };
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
      void json<{ couette: { Kn: number; y: number[]; u: number[]; pxy: number[] }[] }>('plates-boltzmann.json')
        .then((r) => {
          this.refs = r.couette;
        })
        .catch(() => undefined);
  }
  private drawSolution(dt: number): void {
    const { pen } = this,
      w = this.app.world,
      f = this.sur,
      nar = this.app.narrow,
      X = (Kn: number) => (Math.log(Kn / LOW) / Math.log(HIGH / LOW) - 0.5) * WIDE,
      Z = (y: number) => -(y - 0.5) * 6,
      Y = (u: number) => u * TALL,
      yb = -0.5 * TALL - 0.25;
    if (this.wander && this.playing) {
      this.phase += dt;
      const s = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.phase) / 16);
      this.kn = SEEN[0] * Math.pow(SEEN[1] / SEEN[0], s);
      this.cKn?.set(this.kn, true);
    }
    let n = 0;
    if (f) {
      const curve = (Kn: number, c: ArrayLike<number>, wd: number) => {
        const o = surrogate(f, Kn, 41),
          q: P3[] = Array.from({ length: 41 }, (_, i) => [X(Kn), Y(o.u[i]) + 0.03, Z(o.y[i])]);
        pen.path(q, c, 0.95, wd, pen.lines);
      };
      for (const k of f.trained) curve(k, INK, 2);
      curve(this.kn, hex(C.hot), 4);
      if (this.tests)
        for (const r of this.refs)
          if (!f.trained.some((k) => Math.abs(k / r.Kn - 1) < 0.02))
            for (let i = 0; i < r.y.length; i += 3) {
              w.put(n, X(r.Kn), Y(r.u[i]) + 0.03, Z(r.y[i]), 0.075);
              w.color(n++, hex(C.gain), 1);
            }
      const o = surrogate(f, this.kn, 41);
      pen.text('kn', `<b>Kn = ${fmt(this.kn, 2)}</b>`, [X(this.kn), Y(o.u[40]), Z(1)], 'warm bk num', { dy: -17 });
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    const x0 = -WIDE / 2,
      x1 = WIDE / 2;
    pen.lines.box(x0, yb, -3, x1, -yb, 3, LINE, 0.3, 1);
    // the two plates and the velocity between them
    pen.line([x0, yb, 3.15], [x1, yb, 3.15], LINE, 0.8, 1.3, pen.lines);
    for (const k of [0.01, 0.1, 1, 10, 100]) {
      pen.line([X(k), yb, 3.15], [X(k), yb, 3.27], LINE, 0.8, 1.3, pen.lines);
      pen.text(`k${k}`, String(k), [X(k), yb, 3.27], 'ax', { dy: 11 });
    }
    pen.text(
      'kx',
      nar ? 'Knudsen number' : 'Knudsen number: dense gas on the left, thin gas on the right',
      [X(1), yb, 3.27],
      'ax',
      { dy: 28, align: 'r' },
    );
    pen.text('p0', nar ? 'lower' : 'lower plate', [x1, yb, 3], 'ax', { align: 'l', dx: 8, dy: -6 });
    pen.text('p1', nar ? 'upper' : 'upper plate', [x1, yb, -3], 'ax', { align: 'l', dx: 8, dy: -6 });
    pen.arrow([x0 - 0.15, yb, 3], [x0 - 0.15, -yb, 3], LINE, 0.9, 1.5, 9);
    pen.text('u', 'velocity', [x0 - 0.15, -yb, 3], 'ax', { dy: -11 });
    if (this.beyond) {
      for (const k of SEEN) {
        const x = X(k);
        for (const [a, b] of [
          [
            [x, yb, 3],
            [x, yb, -3],
          ],
          [
            [x, yb, -3],
            [x, -yb, -3],
          ],
          [
            [x, -yb, -3],
            [x, -yb, 3],
          ],
          [
            [x, -yb, 3],
            [x, yb, 3],
          ],
        ] as [P3, P3][])
          pen.dash(a, b, INK, 0.75, 1.4, pen.lines);
      }
      if (!nar) pen.text('b0', 'no lessons', [(x0 + X(SEEN[0])) / 2, -yb, 3], 'loss bk', { dy: -14 });
      pen.text('b1', 'no lessons', [(x1 + X(SEEN[1])) / 2, -yb, 3], 'loss bk', { dy: -14 });
      pen.text('b2', nar ? 'lessons' : 'trained in this range', [(X(SEEN[0]) + X(SEEN[1])) / 2, -yb, 3], 'bk', {
        dy: -14,
      });
    } else if (this.tests && !nar)
      pen.text('leg', 'white lines: lessons; dots: never seen before', [0, -yb, -3], 'dim', { dy: -12 });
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
    const wrong = this.kn < SEEN[0] || this.kn > SEEN[1];
    this.R.f.set(
      `${fmt(-o.flux, 3).replace('-', '−')} ρ₀v₀²`,
      wrong ? 'outside its training: a guess' : 'friction on a plate, from the network',
    );
    const e = f.tested;
    if (e.length)
      this.R.e.set(
        `${(100 * Math.max(...e.map((q) => q.u))).toFixed(2)} %`,
        `root-mean-square difference in velocity, relative to the wall velocity; ${e.length} cases`,
      );
    const F = this.fric;
    if (F && this.beyond) {
      const at = this.refs.filter((q) => q.Kn >= SEEN[0]);
      this.pf.set(
        [
          {
            id: 'n',
            name: 'against theory (slip flow, free flight)',
            mark: 'line',
            color: C.loss,
            width: 2.4,
            x: F.K,
            y: F.ratio,
            source: 'live',
          },
          {
            id: 'b',
            name: 'against the Boltzmann equation',
            mark: 'dots',
            size: 7,
            color: C.gain,
            x: at.map((q) => q.Kn),
            y: at.map((q) => -surrogate(f, q.Kn, 9).flux / Math.abs(q.pxy[q.pxy.length >> 1])),
            source: 'precomputed',
          },
        ],
        [
          { axis: 'y', at: 1, label: 'right' },
          { axis: 'y', at: 0, label: 'no friction' },
          { axis: 'x', at: SEEN[0], label: 'lessons' },
          { axis: 'x', at: SEEN[1] },
        ],
      );
    }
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
    const { pen } = this,
      w = this.app.world,
      p = this.pub,
      nar = this.app.narrow,
      yb = -2;
    w.commit(dt, 0);
    w.ghost.commit(0);
    if (this.tries && this.playing && p && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      this.mach = String(q.list[q.k]);
      (this.ctl.mach as unknown as { set: (v: string, s: boolean) => void } | undefined)?.set(this.mach, true);
    }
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
          on = String(M) === this.mach,
          line: P3[] = Array.from(r.T, (T, i) => [(x[i] / 18) * 10, yb + 0.03 + ((T - 1) / (T2 - 1)) * 3.2, z]);
        pen.path(line, on ? hex(C.hot) : INK, on ? 1 : 0.8, on ? 4 : 1.8, pen.lines);
        if (on || !nar || [2, 5, 10, 30].includes(M))
          pen.text(`m${M}`, on ? `<b>Mach ${M}</b>` : `Mach ${M}`, [5.2, yb + 3.2, z], on ? 'warm' : 'dim', {
            align: 'l',
            dx: 6,
          });
      });
    }
    pen.line([-5, yb, 3.7], [5, yb, 3.7], LINE, 0.8, 1.3, pen.lines);
    for (const k of [-6, -3, 0, 3, 6]) {
      const x = (k / 18) * 10;
      pen.line([x, yb, 3.7], [x, yb, 3.82], LINE, 0.8, 1.3, pen.lines);
      pen.text(`x${k}`, String(k).replace('-', '−'), [x, yb, 3.82], 'ax', { dy: 11 });
    }
    pen.text('xn', nar ? 'free paths' : 'way through the shock, in free paths', [0, yb, 3.82], 'ax', {
      dy: 28,
      align: 'r',
    });
    pen.arrow([-5.15, yb, 3.5], [-5.15, yb + 3.4, 3.5], LINE, 0.9, 1.5, 9);
    pen.text('yn', 'temperature', [-5.15, yb + 3.4, 3.5], 'ax', { dy: -11 });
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
      this.cannot = true;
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
  }
  private makeGas(): void {
    const g = this.gp;
    if (this.cannot) return;
    this.gas?.dispose();
    this.gas = new GpuGas(this.app.stage.renderer, { side: g.side, Mach: g.Mach, Kn: g.Kn, Tw: 1.5 });
    this.perf = { t: performance.now(), n: 0, rate: 0 };
    this.line = null;
    this.frames = 0;
    this.gpuBadge();
    if (!this.cpu) setTimeout(() => this.cpuTest(), 1200);
  }
  private gpuBadge(): void {
    if (this.cannot) {
      this.setBadge(
        'illustration',
        '**This view needs a graphics card** that computes with floating-point textures.',
      );
      return;
    }
    this.setBadge(
      'simulator',
      `**${int(this.gp.side ** 2)} simulators on your graphics card**, live. BGK collision model. ${this.gp.what < 0 ? '' : 'The map shows averages over cells. '}The dots are ${this.gp.side > 256 ? 'some of ' : ''}the simulators.`,
    );
  }
  private gpuPose(): void {
    this.app.stage.rig.flyTo({ target: [0, 0, 0], yaw: 0, pitch: this.gp.relief ? -0.78 : 0, dist: 16 }, 1.3);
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
    const { pen } = this,
      w = this.app.world,
      G = this.gas,
      g = this.gp;
    w.commit(dt, 0);
    w.ghost.commit(0);
    if (this.cannot) {
      pen.text('no', 'This device cannot compute with floating-point textures, which this view needs.', [0, 0, 0]);
      return;
    }
    if (!G || !this.field || !this.dots) return;
    if (this.tries && this.playing && (this.tries.t += dt) > this.tries.every) {
      const q = this.tries;
      q.t = 0;
      q.k = (q.k + 1) % q.list.length;
      g.Kn = q.list[q.k];
      this.makeGas();
      this.sync();
      return;
    }
    if (this.playing) {
      for (let k = 0; k < g.steps; k++) G.step();
      this.perf.n += g.steps * G.N;
      this.frames++;
      if (this.frames % 40 === 0) {
        G.calibrate();
        this.readLine();
      }
    }
    const u = (this.field.material as THREE.RawShaderMaterial).uniforms,
      M = G.mean,
      rh = rankineHugoniot(g.Mach);
    this.field.visible = g.what >= 0;
    u.uP0.value = M[0];
    u.uP1.value = M[1];
    u.uInf.value = G.nInf;
    u.uWhat.value = Math.max(0, g.what);
    u.uTop.value = g.what <= 0 ? Math.max(4, 1.6 * rh.r2) : g.what === 1 ? rh.T2 * 1.08 : g.Mach * 1.02;
    u.uRamp.value = this.ramps[g.what <= 0 ? 0 : 1];
    u.uRelief.value += ((g.relief ? 2.3 : 0) - (u.uRelief.value as number)) * Math.min(1, dt * 3);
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
    d.uPx.value = (g.what < 0 ? 2 : 1.7) * this.app.stage.renderer.getPixelRatio();
    d.uA0.value = g.what < 0 ? 0.9 : 0.45;
    // the body, the stream, and names
    const s = 13.6 / 12.8,
      cx = (4.6 - 6.4) * s,
      z = 0.05,
      nar = this.app.narrow,
      ring: P3[] = Array.from({ length: 73 }, (_, i) => {
        const a = (i / 72) * 2 * Math.PI;
        return [cx + s * Math.cos(a), s * Math.sin(a), z];
      });
    pen.path(ring, INK, 1, 2.6);
    pen.rect(-6.8, -4.25, 6.8, 4.25, 0, LINE, 0.4, 1);
    pen.text('c', 'cylinder', [cx, 0, z], g.what < 0 ? '' : 'bk');
    for (const y of [2.4, 0, -2.4]) pen.arrow([-6.7, y, z], [-5.6, y, z], INK, 1, 3, 12);
    pen.text('m', `<b>Mach ${g.Mach}</b>`, [-6.8, 4.25, z], '', { align: 'l', dy: -13 });
    if (this.tries || g.Kn !== 0.1)
      pen.text('kn', `free path: <b>${fmt(g.Kn, 2)}</b> of the radius`, [6.8, 4.25, z], 'num', {
        align: 'r',
        dy: -13,
      });
    if (this.G0() < 4) pen.text('set', 'the flow is still building up', [0, -4.25, z], 'dim', { dy: 15 });
    if (g.relief || this.G0() < 1.6) {
      return;
    }
    if (g.what >= 0 && g.Kn <= 0.3) {
      // where the density halfway to the jump stands in front of the nose
      const l = this.line;
      let xb = -1.75;
      if (l)
        for (let i = 1; i < l.x.length; i++)
          if (l.n[i - 1] < (1 + rh.r2) / 2 && l.n[i] >= (1 + rh.r2) / 2) xb = l.x[i];
      const a: P3 = [cx + xb * s, 0.55, z],
        b: P3 = [cx - 2.4, 2.75, z];
      pen.line(b, a, INK, 0.9, 1.6);
      pen.text('bow', '<b>bow wave</b>', b, 'bk', { dy: -13 });
    }
    if (g.what === 0) pen.text('wake', nar ? 'hardly any gas' : 'hardly any gas behind it', [cx + 3.1, 0, z], 'bk');
    if (g.what === 1 && g.Kn <= 0.3 && !nar) pen.text('nose', 'hot', [cx - 1.32 * s, 0, z], 'dark b');
  }
  /** Time since the start of the flow, in radii over the thermal speed. */
  private G0(): number {
    return this.gas?.time ?? 0;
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
      this.R.c.set(`${fmt(this.cpu / 1e6, 2)} million`, 'plain code for the same operations, measured once');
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
          { axis: 'y', at: rh.r2, label: 'density behind a straight shock' },
          { axis: 'y', at: rh.T2, label: 'temperature behind it' },
        ],
      );
  }

  frame(dt: number): void {
    const v = this.view;
    if (!v) return;
    this.pen.begin();
    if (v === 'train') this.drawTrain(dt);
    else if (v === 'operator') this.drawOperator(dt);
    else if (v === 'solution') this.drawSolution(dt);
    else if (v === 'results') this.drawResults(dt);
    else this.drawGpu(dt);
    this.pen.end();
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
        : { view: this.view ? NAME[this.view] : '' };
  }
}

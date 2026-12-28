/** Chapter 7. The Knudsen number: gas between two plates from continuum to free flight. */
import * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { DIM, INK, LINE, Pen, type P3 } from '../app/pen';
import { C, SPEED, THERMAL, hex } from '../engine/colors';
import { solid } from '../engine/surface';
import { SHARED } from '../engine/cloud';
import {
  choice,
  colorbar,
  group,
  only,
  readout,
  select,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { eng, fmt, h, sup } from '../ui/dom';
import { tex } from '../ui/tex';
import type { Dsmc } from '../physics/dsmc';
import { nsCouette, freeMolecularCouette, type NsCouette } from '../physics/ns';
import { deltaFromKn } from '../physics/dvm1d';
import { ATM, KB } from '../physics/constants';
import { GASES, cMean, dHS, mfpHS, mfpVHS } from '../physics/gases';
import { startFrom, slab, T0 } from '../solvers/cases';
import { run, type Job } from '../solvers/run';

type Flow = 'couette' | 'fourier';
/** pressure in Pa, gap in m, what to say about it, temperature in K */
type Setting = [number, number, string, number?];
type GasId = 'N2' | 'Ar' | 'He';
interface Kin {
  Kn: number;
  y: Float64Array;
  u: Float64Array;
  T: Float64Array;
  n: Float64Array;
  pxy: Float64Array;
  qy: Float64Array;
}
const PRE: { id: string; label: string; p: number; T: number; L: number }[] = [
  { id: 'room', label: 'A room, 1 m', p: ATM, T: 293, L: 1 },
  { id: 'chan', label: 'A channel of 1 µm at sea level', p: ATM, T: 293, L: 1e-6 },
  { id: 'head', label: 'A gap of 5 nm at sea level', p: ATM, T: 293, L: 5e-9 },
  { id: 'vac', label: 'Vacuum chamber, 0.1 Pa, 30 cm', p: 0.1, T: 293, L: 0.3 },
  { id: 'alt', label: 'A 1 m satellite at 100 km', p: 0.032, T: 195, L: 1 },
];
const REG = [
  { to: 1e-3, name: 'Continuum' },
  { to: 0.1, name: 'Slip flow' },
  { to: 10, name: 'Transition' },
  { to: Infinity, name: 'Free molecular' },
];
/** smallest and largest Knudsen number that the live particle method resolves */
const LO = 0.02,
  HI = 80;
/** Knudsen number of nitrogen at 293 K and one atmosphere in a gap of one micrometre */
const K1 = mfpHS(dHS(GASES.N2, 293), ATM / (KB * 293)) / 1e-6;
/** wall speed in sqrt(2RT0) */
const UW = 0.35;

/** Chapter 7: from continuum to free flight by changing pressure, temperature or size. */
export class KnudsenChapter extends Chapter {
  readonly id = 'knudsen';
  readonly title = 'The Knudsen number';
  readonly short = 'Rarefaction';
  readonly blurb =
    'Change the pressure, the temperature or the size of a gap, and watch a fluid turn into independent flying molecules.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 12.8, h: 9.2, dist: 16 };
  topics: Topic[] = [
    {
      id: 'kn',
      name: 'Knudsen number',
      title: 'A fluid or flying molecules?',
      steps: [
        {
          title: 'Two lengths',
          say: 'A gas between two plates. Two lengths matter here. The first is the width of the gap, shown on the left. The second is the **free path**: how far a molecule flies on average from one collision to the next, the [[#ffb23e|amber]] bar on the right. The free path divided by the gap is the **Knudsen number**. The white lines follow a few of the molecules.',
          more: '$$\\mathrm{Kn}=\\lambda/L$$ Here it is 0.2: five free paths fit into the gap.',
          do: () => this.ask({ kn: 0.2 }),
        },
        {
          title: 'Many collisions: a fluid',
          say: 'Now the free path is much shorter than the gap. A molecule that comes from a plate soon hits others and forgets where it came from. Dots whose last contact was another molecule are [[#4c8cf2|blue]], dots whose last contact was a plate are [[#f2f7fc|white]]. The white ones stay close to the plates. A gas like this behaves as a fluid.',
          more: 'Kn = 0.03. The equations of fluid mechanics rest on this picture: every small volume is in a local equilibrium, because its molecules collide many times before they leave it.',
          do: () => this.ask({ kn: 0.03 }),
        },
        {
          title: 'Few collisions: free flight',
          say: 'Now the free path is ten times as long as the gap. The molecules fly from plate to plate and hardly ever meet. Nearly all dots are [[#f2f7fc|white]]: their last contact was a plate, not another molecule. The picture of a fluid no longer fits. What counts now are the plates and the straight flights between them.',
          more: 'Kn = 10. The Boltzmann equation holds here as well. Its collision term is simply small.',
          do: () => this.ask({ kn: 10 }),
        },
        {
          title: 'Pressure or size: only the ratio counts',
          say: 'There are two ways to get there. Lower the pressure: the molecules are farther apart, and the free path grows. Or make the gap smaller: the free path stays the same, but now it is long compared with the gap. The scene shows both in turn. The pictures look the same, because the Knudsen number is the same.',
          more: 'The free path grows as $1/p$, so $\\mathrm{Kn}\\propto1/(p\\,L)$.',
          deep: 'With equal Knudsen numbers the Boltzmann equation has the same solution in dimensionless form. In a gap of 10 nm this is only just true, since the molecules are no longer tiny beside it.',
          do: () =>
            this.ask({
              cycle: [
                [ATM, 1e-6, 'Normal pressure, gap of 1 µm'],
                [ATM / 100, 1e-6, 'A hundredth of the pressure, gap of 1 µm'],
                [ATM, 1e-6, 'Normal pressure, gap of 1 µm'],
                [ATM, 1e-8, 'Normal pressure, gap of 0.01 µm'],
              ],
            }),
        },
        {
          title: 'Four names on one scale',
          say: 'The scale below the gas runs from very small to very large Knudsen numbers. It has four parts: fluid, slip, transition and free flight. Their limits, 0.001, 0.1 and 10, are conventions. Nothing jumps there. One kind of behaviour slowly turns into the other. Move the sliders for pressure and size and watch the pointer.',
          more: 'Each step on the scale is a factor of ten.',
          do: () =>
            this.ask({
              cycle: [0.02, 0.1, 0.5, 3, 20].map((k) => [(ATM * K1) / k, 1e-6, '']),
            }),
        },
      ],
    },
    {
      id: 'slip',
      name: 'Slip',
      title: 'What does the gas do at a wall?',
      steps: [
        {
          title: 'The plates drag the gas along',
          say: 'The upper plate slides to the right, the lower one to the left. Molecules that hit a plate take some of its motion with them and pass it on in collisions. The white arrows show the mean velocity of the gas at each height. It changes evenly from one plate to the other. Right beside a plate the gas moves almost as fast as the plate.',
          more: 'This is Couette flow at Kn = 0.03. The [[#a97bf0|violet]] line is the solution of the Navier–Stokes equations for a gas that sticks to the plates.',
          do: () => this.ask({ kn: 0.03, note: 'slip' }),
        },
        {
          title: 'The gas slips',
          say: 'Now there are fewer collisions. Look at the gas right beside the upper plate: it is slower than the plate. Half of the molecules there have just left the plate and move with it. The other half come from farther below, where the gas is slower, and have not met anybody on the way. The mean lies in between. The missing part is called **slip**.',
          more: 'For small Knudsen numbers the slip is proportional to the free path and to the slope of the velocity, $$u_{wall}-u=C\\,\\lambda\\,\\frac{du}{dy},$$ with $C$ close to 1 for a rough wall.',
          do: () => this.ask({ kn: 0.2, note: 'slip' }),
        },
        {
          title: 'A layer beside the wall',
          say: 'Slip is not the whole story. Between the plate and the [[#ffb23e|amber]] line, over about one free path, the molecules from the plate and those from the interior have not yet mixed. This is the **Knudsen layer**. The equations of fluid mechanics fail here, even with slip. In the plot the particles bend away from the straight line.',
          more: 'Compare the curves in the plot: Navier–Stokes with and without slip, the kinetic solution, and the simulated particles.',
          deep: 'In the layer the distribution function has a jump in velocity space: incoming and outgoing molecules carry different histories. No slip condition can repair the profile.',
          do: () => this.ask({ kn: 0.1, note: 'layer' }),
        },
        {
          title: 'Nobody is left to pass it on',
          say: 'In free flight the arrows almost vanish, although both plates still slide. At every height half of the molecules come from the upper plate and half from the lower one, and their motions cancel. And yet both plates feel friction, because every molecule carries momentum from one plate straight to the other.',
          more: 'Kn = 15. The gas has nearly the same mean velocity everywhere, zero, and nearly the full slip at both plates.',
          deep: 'A trap: in this flow Maxwell’s slip formula gives the right friction even for free flight. The velocity profile shows that this is luck, not validity.',
          do: () => this.ask({ kn: 15, note: 'slip' }),
        },
      ],
    },
    {
      id: 'heat',
      name: 'Heat',
      title: 'Heat between two plates',
      steps: [
        {
          title: 'From hot to cold',
          say: 'The upper plate is hot, the lower one is cold. Molecules leave the hot plate fast and the cold one slowly. Collisions share out the energy, and so heat wanders down from layer to layer. The curve in front shows the temperature at each height, from cold on the left to hot on the right. In a dense gas it runs from plate to plate almost without a step.',
          more: 'The plates are 20 % colder and 20 % hotter than the mean. Dots that move down are [[#fec16f|orange]], dots that move up are [[#74cae7|blue]].',
          do: () => this.ask({ flow: 'fourier', kn: 0.03, note: 'slip' }),
        },
        {
          title: 'The temperature jumps',
          say: 'With few collisions the gas beside the hot plate is clearly colder than the plate. Half of the molecules there come from below and are slow. At the cold plate it is the other way round. So the temperature makes a **jump** at each wall, and the curve between them becomes flat.',
          more: 'In very thin gas the heat flow falls with the pressure, since there are ever fewer carriers. A vacuum flask makes use of this.',
          do: () => this.ask({ flow: 'fourier', kn: 0.5, note: 'slip' }),
        },
      ],
    },
    {
      id: 'range',
      name: 'Whole range',
      title: 'One theory for everything',
      steps: [
        {
          title: 'Friction from fluid to free flight',
          say: 'The plot shows the friction on a plate for every Knudsen number, compared with free flight. On the left the equations of fluid mechanics are right. On the right the molecules fly freely, and the friction no longer changes. In between neither picture holds. The [[#e2941c|amber]] curve comes from the kinetic equation and covers the whole range.',
          more: 'The dashed curve is Navier–Stokes without slip. For large Knudsen numbers it would give far too much friction.',
          do: () =>
            this.ask({
              cycle: [0.02, 0.1, 0.5, 2, 10].map((k) => [(ATM * K1) / k, 1e-6, '']),
              note: 'slip',
            }),
        },
        {
          title: 'Where do we meet this?',
          say: 'Rarefied does not only mean thin air. In a room the Knudsen number is tiny. For a satellite at a height of 100 kilometres it is large enough to matter. But the same holds in a gap of a few nanometres at full atmospheric pressure, as under the head of a hard disk. The scene goes through some examples. Choose one from the list, or set your own values.',
          more: 'In the room and at every very small Knudsen number the picture shows the particles at Kn = 0.02, the smallest value that it can resolve. The numbers and the lines use the true value.',
          do: () =>
            this.ask({
              cycle: ['room', 'chan', 'alt', 'vac', 'head'].map((id) => {
                const q = PRE.find((z) => z.id === id)!;
                return [q.p, q.L, q.label, q.T];
              }),
            }),
        },
      ],
    },
  ];
  /** what the scene points out */
  private note: '' | 'slip' | 'layer' = '';
  /** pressures and gaps that follow each other until the reader takes over */
  private cycle: Setting[] | null = null;
  private turn = { k: 0, t: 0 };
  private said = '';
  private pen!: Pen;
  private flow: Flow = 'couette';
  private gas: GasId = 'N2';
  private p = ATM;
  private T = 293;
  private L = 1e-6;
  private Kn = 0.07;
  /** VHS mean free path relative to the hard-sphere one that is shown, at equal viscosity */ private kv = 0.8;
  private simKn = 0;
  private sim: Dsmc | null = null;
  private playing = true;
  private rate = 1;
  private colour: 'last' | 'speed' | 'warm' = 'last';
  private layers = true;
  private warm = 0;
  private kin: Kin | null = null;
  private ns: { n: NsCouette; s: NsCouette } | null = null;
  private wait = 0;
  private jobs: Job[] = [];
  private sweep: Record<string, { Kn: number[]; v: number[] }> = {};
  private sJob: Job | null = null;
  private trails: { i: number; p: Float32Array; n: number; h: number }[] = [];
  private plates: THREE.Mesh[] = [];
  private shift = 0;
  private R: Record<string, Readout> = {};
  private cP!: Control;
  private cT!: Control;
  private cL!: Control;
  private pu!: Plot;
  private ps!: Plot;
  private mark!: HTMLElement;
  private tUI = 0;
  private hits = { w: 0, c: 0 };

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    rate: {
      min: 0.2,
      max: 6,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
  };
  tour: TourStep[] = [
    {
      say: 'A gas between two plates. The amber bar is the free path, the way from one collision to the next. Divided by the gap it gives the Knudsen number, here one fifth.',
      do: () => this.app.openTopic('kn', 0),
    },
    {
      say: 'Lower the pressure a hundredfold, or make the gap a hundred times smaller. The picture is the same, and the molecules fly from plate to plate. Only the ratio counts.',
      do: () => this.app.openTopic('kn', 3),
      time: 22,
    },
    {
      say: 'The plates slide in opposite directions and drag the gas along. With few collisions the gas beside a plate is slower than the plate. It slips.',
      do: () => this.app.openTopic('slip', 1),
    },
    {
      say: 'Friction against the Knudsen number. The equations of fluid mechanics hold for small values, and free flight for large ones. The Boltzmann equation covers the whole range.',
      do: () => this.app.openTopic('range', 0),
      time: 16,
    },
  ];
  /** Prepare one of the prepared experiments. */
  private ask(o: { kn?: number; flow?: Flow; note?: '' | 'slip' | 'layer'; cycle?: Setting[] }): void {
    this.gas = 'N2';
    this.gasC?.set('N2', true);
    this.note = o.note ?? '';
    this.playing = true;
    this.said = '';
    const f = o.flow ?? 'couette',
      other = f !== this.flow;
    if (other) this.setFlow(f);
    this.colour = f === 'fourier' ? 'warm' : 'last';
    this.colC?.set(this.colour, true);
    this.drawKey();
    this.exC?.set('', true);
    this.cycle = o.cycle ?? null;
    this.turn = { k: 0, t: 0 };
    if (o.cycle) this.set(o.cycle[0]);
    else this.set([(ATM * K1) / o.kn!, 1e-6, '']);
    if (other) this.wait = 0;
    const nar = this.app.narrow;
    [this.frame3.w, this.frame3.h] = nar ? [12, 10.6] : [12.8, 9.6];
    this.app.stage.rig.flyTo(
      { target: [0, nar ? -1.45 : -1.05, 0], yaw: nar ? 0.12 : 0.2, pitch: 0.08, dist: 16 },
      1.2,
    );
  }
  private set(q: Setting): void {
    [this.p, this.L, this.said] = q;
    this.T = q[3] ?? 293;
    this.sync();
    this.change();
  }
  private setFlow(f: Flow): void {
    this.flow = f;
    this.flowC?.set(f, true);
    this.simKn = 0;
    this.kin = null;
  }
  /** The reader has changed something: leave the prepared series. */
  private hand(): void {
    this.cycle = null;
    this.said = '';
    this.exC?.set('', true);
    this.change();
  }
  private gasC!: { set: (v: GasId, s?: boolean) => void };
  private flowC!: { set: (v: Flow, s?: boolean) => void };
  private colC!: { set: (v: 'last' | 'speed' | 'warm', s?: boolean) => void };
  private exC!: { el: HTMLElement; set: (v: string, s?: boolean) => void };

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    this.pen = new Pen(this.app);
    r.min = 5;
    r.max = 45;
    SHARED.uFog0.value = 16;
    for (const s of [1, -1]) {
      const m = solid(new THREE.BoxGeometry(9, 0.2, 5.4), '#4f6b8a', 1);
      m.position.y = s * 2.62;
      root.add(m);
      this.plates.push(m);
    }
    this.cP = slider({
      label: 'Pressure',
      sym: 'p',
      min: 1e-3,
      max: 1e6,
      value: this.p,
      log: true,
      format: (v) => eng(v, 'Pa'),
      on: (v) => {
        this.p = v;
        this.hand();
      },
    });
    this.cT = slider({
      label: 'Temperature',
      sym: 'T',
      min: 150,
      max: 1000,
      value: this.T,
      format: (v) => `${Math.round(v)} K`,
      on: (v) => {
        this.T = v;
        this.hand();
      },
    });
    this.cL = slider({
      label: 'Width of the gap',
      sym: 'L',
      min: 1e-9,
      max: 10,
      value: this.L,
      log: true,
      format: (v) => eng(v, 'm'),
      on: (v) => {
        this.L = v;
        this.hand();
      },
    });
    this.mark = h('i', { class: 'mk' });
    const X = (k: number) => ((Math.log10(k) + 6) / 9) * 100;
    const scale = h(
      'div',
      { class: 'reg', role: 'img', 'aria-label': 'Flow regimes on a logarithmic scale of the Knudsen number' },
      h(
        'div',
        { class: 'bands' },
        [
          [1e-6, 1e-3, 'Continuum'],
          [1e-3, 0.1, 'Slip'],
          [0.1, 10, 'Transition'],
          [10, 1e3, 'Free'],
        ].map(([a, b, t], i) =>
          h(
            'span',
            { style: `left:${X(a as number)}%;width:${X(b as number) - X(a as number)}%`, 'data-k': i },
            t as string,
          ),
        ),
        this.mark,
      ),
      h(
        'div',
        { class: 'tk' },
        [1e-5, 1e-3, 0.1, 10].map((k) =>
          h('span', { style: `left:${X(k)}%` }, k >= 0.1 ? String(k) : `10${sup(Math.round(Math.log10(k)))}`),
        ),
      ),
    );
    this.pu = new Plot({
      title: '',
      x: { label: 'Position across the gap, y/L', min: 0, max: 1 },
      y: { label: '' },
      height: 185,
    });
    this.ps = new Plot({
      title: '',
      x: { label: 'Knudsen number', log: true, min: 0.005, max: 100 },
      y: { label: '', min: 0, max: 1.25 },
      height: 165,
    });
    this.plots.push(this.pu, this.ps);
    this.R = {
      l: readout('Mean free path', '', { sym: '\\lambda' }),
      k: readout('Knudsen number', '', { sym: '\\mathrm{Kn}', big: true }),
      s: readout('At the wall'),
      w: readout('Collisions with a wall'),
      c: readout('Crossing the gap'),
    };
    this.exC = select({
      label: 'Example',
      options: [{ id: '', label: 'Own values' }, ...PRE.map((q) => ({ id: q.id, label: q.label }))],
      value: '',
      on: (v) => {
        if (!v) return;
        const q = PRE.find((z) => z.id === v)!;
        this.cycle = null;
        this.gas = 'N2';
        this.gasC.set('N2', true);
        this.set([q.p, q.L, q.label, q.T]);
      },
    });
    const gas = choice<GasId>({
      label: 'Gas',
      options: [
        { id: 'N2', label: 'Nitrogen' },
        { id: 'Ar', label: 'Argon' },
        { id: 'He', label: 'Helium' },
      ],
      value: this.gas,
      on: (v) => {
        this.gas = v;
        this.sweep = {};
        this.simKn = 0;
        this.hand();
      },
    });
    this.gasC = gas;
    const flow = choice<Flow>({
      options: [
        { id: 'couette', label: 'Sliding plates' },
        { id: 'fourier', label: 'Hot and cold plate' },
      ],
      value: this.flow,
      on: (v) => {
        this.setFlow(v);
        this.colour = v === 'fourier' ? 'warm' : 'last';
        cc.set(this.colour, true);
        this.drawKey();
        this.change(true);
      },
    });
    this.flowC = flow;
    const cc = choice<'last' | 'speed' | 'warm'>({
      label: 'Colour of the particles',
      options: [
        { id: 'last', label: 'Last contact' },
        { id: 'speed', label: 'Speed' },
        { id: 'warm', label: 'Direction' },
      ],
      value: this.colour,
      on: (v) => {
        this.colour = v;
        this.drawKey();
      },
    });
    this.colC = cc;
    const tg = toggle({
      label: 'Show where the Knudsen layers are',
      value: this.layers,
      on: (v) => {
        this.layers = v;
      },
    });
    panel.append(
      only('range', group(null, this.ps.el, flow.el)),
      only('slip heat', group(null, this.pu.el, this.R.s.el)),
      group(null, this.R.k.el, scale, this.R.l.el, only('kn', this.R.c.el), only('kn', this.R.w.el)),
      group(null, this.exC.el, this.cP.el, this.cL.el, this.cT.el, gas.el),
    );
    this.key = h('div');
    panel.append(group('View', cc.el, only('slip', tg.el), this.key));
    this.drawKey();
    this.simKn = 0;
    this.change(true);
  }
  exit(): void {
    this.pen.clear();
    this.cycle = null;
    this.jobs.forEach((j) => j.stop());
    this.jobs = [];
    this.sJob?.stop();
    this.sJob = null;
    this.sim = null;
    this.plates = [];
    this.trails = [];
  }
  reset(): void {
    this.simKn = 0;
    this.change(true);
    this.playing = true;
  }
  private key!: HTMLElement;
  private drawKey(): void {
    const dot = (c: string, t: string) => h('span', { class: 'li' }, h('i', { class: 'dt', style: `--c:${c}` }), t);
    this.key.replaceChildren(
      this.colour === 'last'
        ? h(
            'div',
            { class: 'legend' },
            dot('rgb(242,247,252)', 'last touched a wall'),
            dot('rgb(76,140,242)', 'last touched a molecule'),
          )
        : this.colour === 'speed'
          ? colorbar(
              SPEED.gradient(),
              [
                { p: 0, t: '0' },
                { p: 1 / 2.4, t: 'mean' },
                { p: 1, t: '2.4 × mean' },
              ],
              'Speed',
            )
          : colorbar(
              THERMAL.gradient(),
              this.flow === 'couette'
                ? [
                    { p: 0, t: 'moving left' },
                    { p: 1, t: 'moving right' },
                  ]
                : [
                    { p: 0.3, t: 'moving up' },
                    { p: 0.7, t: 'moving down' },
                  ],
              'Direction',
            ),
    );
  }
  private sync(): void {
    this.cP.set(this.p, true);
    this.cT.set(this.T, true);
    this.cL.set(this.L, true);
  }
  private get walls() {
    return this.flow === 'couette'
      ? { a: { T: 1, U: -UW }, b: { T: 1, U: UW } }
      : { a: { T: 0.8, U: 0 }, b: { T: 1.2, U: 0 } };
  }
  private change(now = false): void {
    const g = GASES[this.gas],
      n = this.p / (KB * this.T),
      lam = mfpHS(dHS(g, this.T), n);
    this.Kn = lam / this.L;
    this.kv = mfpVHS(g, n, this.T) / lam;
    const k = this.Kn,
      i = REG.findIndex((r) => k < r.to);
    this.R.l.set(eng(lam, 'm'));
    this.R.k.set(
      fmt(k),
      REG[i].name.toLowerCase() +
        (i === 0
          ? ': the equations of fluid mechanics hold'
          : i === 1
            ? ': fluid equations with slip at the walls'
            : i === 2
              ? ': only a kinetic description works'
              : ': collisions between molecules are rare'),
    );
    this.mark.style.left = `${Math.max(0, Math.min(100, ((Math.log10(k) + 6) / 9) * 100))}%`;
    const t = this.L / cMean(g.m, this.T);
    this.R.c.set(eng(t, 's'), 'a direct flight at the mean speed');
    this.wait = now ? 0 : 0.22;
  }
  private build(): void {
    const g = GASES[this.gas],
      K = Math.max(LO, Math.min(HI, this.Kn)),
      key = K;
    if (Math.abs(Math.log(key / (this.simKn || 1e-9))) < 0.01 && this.sim) return;
    this.simKn = K;
    const w = this.walls,
      q = this.app.stage.quality,
      N = Math.min(q.simulators, 60000),
      S = slab({
        Kn: K * this.kv,
        Uw: w.b.U * Math.sqrt((2 * KB * T0) / g.m),
        Tl: w.a.T * T0,
        Th: w.b.T * T0,
        N: Math.round(N * 0.55),
        cells: Math.max(32, Math.min(160, Math.ceil(3.2 / K))),
        gas: g,
        seed: 11,
      });
    const s = (this.sim = S.sim),
      v0 = S.v0;
    this.hits = { w: 0, c: 0 };
    // start from the slip-flow profile, so that the steady state is near
    const d = deltaFromKn(K * this.kv, g.omega),
      f = nsCouette(d, g.omega, w.a, w.b, 'maxwell', 61);
    startFrom(s, v0, f);
    this.warm = Math.round((this.sim.Ly / v0 / s.dt) * Math.min(4, 1.5 + 0.12 / K));
    this.app.world.depart(0.8);
    this.trails = Array.from({ length: 7 }, (_, j) => ({
      i: Math.floor(((j + 0.5) / 7) * s.n),
      p: new Float32Array(3 * 900),
      n: 0,
      h: 0,
    }));
    this.kin = null;
    const o = g.omega,
      dt = deltaFromKn(this.Kn * this.kv, o);
    this.ns = { n: nsCouette(dt, o, w.a, w.b, 'none', 101), s: nsCouette(dt, o, w.a, w.b, 'kinetic', 101) };
    this.jobs.forEach((j) => j.stop());
    this.jobs = [];
    if (this.Kn >= 0.012)
      this.jobs.push(
        run<Kin>('couette', { Kn: Math.min(200, this.Kn * this.kv), omega: o, w0: w.a, w1: w.b }, (r) => {
          this.kin = r;
        }),
      );
    this.curve();
    const low = this.Kn < LO,
      hi = this.Kn > HI;
    this.badge = {
      kind: 'simulator',
      text: low
        ? `**Each sphere is a simulator.** The particles run at Kn = ${LO}, the smallest value this picture can resolve. The lines use the true value.`
        : `**Each sphere is a simulator** and stands for many molecules. ${s.n.toLocaleString('en-US')} of them, at Kn = ${fmt(hi ? HI : this.Kn, 2)}.`,
    };
    this.app.setBadge(this.badge);
    this.pu.o.title = this.flow === 'couette' ? 'Velocity across the gap' : 'Temperature across the gap';
    this.pu.el.querySelector('figcaption')!.textContent = this.pu.o.title;
    this.pu.o.y.label = this.flow === 'couette' ? 'Velocity / wall velocity' : 'T / mean wall temperature';
    this.ps.o.title = this.flow === 'couette' ? 'Friction on a wall' : 'Heat carried to a wall';
    this.ps.el.querySelector('figcaption')!.textContent = this.ps.o.title;
    this.ps.o.y.label = 'Relative to free flight';
  }
  private curve(): void {
    const key = this.flow + this.gas;
    if (this.sweep[key]) return;
    this.sJob?.stop();
    const o = GASES[this.gas].omega,
      w = this.walls,
      fm = freeMolecularCouette(w.a, w.b),
      S = (this.sweep[key] = { Kn: [] as number[], v: [] as number[] }),
      kv = this.kv,
      fl = this.flow;
    this.sJob = run<{ Kn: number; pxy: number; qy: number }>(
      'sweep',
      { Kn: Array.from({ length: 17 }, (_, i) => 100 * Math.pow(10, -i * 0.23)), omega: o, w0: w.a, w1: w.b },
      (r) => {
        S.Kn.unshift(r.Kn / kv);
        S.v.unshift(fl === 'couette' ? r.pxy / fm.pxy : r.qy / fm.qPlusWork);
      },
    );
  }

  frame(dt: number): void {
    if (this.wait >= 0) {
      this.wait -= dt;
      if (this.wait < 0) this.build();
    }
    const s = this.sim;
    if (!s) return;
    if (this.cycle && this.playing && this.warm <= 0 && this.wait < 0 && (this.turn.t += dt) > 5.5) {
      this.turn = { k: this.turn.k + 1, t: 0 };
      this.set(this.cycle[this.turn.k % this.cycle.length]);
    }
    const w = this.app.world,
      t0 = performance.now(),
      v0 = Math.sqrt((2 * KB * T0) / s.gas.m);
    let m = 0;
    if (this.playing) {
      const want = this.warm > 0 ? 40 : Math.max(1, Math.round(2 * this.rate));
      for (; m < want && performance.now() - t0 < (this.warm > 0 ? 13 : 9); m++) {
        const wh = s.wallHits,
          cl = s.collisions;
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
        else {
          this.hits.w += s.wallHits - wh;
          this.hits.c += s.collisions - cl;
        }
        this.track();
      }
      this.shift += (m * s.dt * (this.walls.b.U * v0)) / s.Ly;
    }
    const show = Math.min(4200, s.n),
      st = s.n / show,
      H = 5,
      W = 8,
      cb = cMean(s.gas.m, T0),
      wallC = [0.95, 0.97, 0.99],
      molC = [0.3, 0.55, 0.95];
    for (let j = 0; j < show; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * W, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * H, 0.04);
      if (this.colour === 'last') w.color(j, s.lastWall[i] >= s.lastHit[i] && s.lastWall[i] > -999 ? wallC : molC);
      else {
        if (this.colour === 'speed') SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
        else
          THERMAL.put(
            0.5 + 0.28 * ((this.flow === 'couette' ? s.vx[i] : s.vy[i] > 0 ? -1 * v0 * 0.7 : 0.7 * v0) / v0),
            w.tc,
            4 * j,
          );
        w.tc[4 * j + 3] = 1;
      }
    }
    w.commit(dt, show);
    w.ghost.commit(0);
    this.pen.begin();
    this.drawFrame(v0);
    this.pen.end();
    this.tUI += dt;
    if (this.tUI > 0.2) {
      this.tUI = 0;
      this.ui(v0);
    }
  }
  private track(): void {
    const s = this.sim!;
    for (const q of this.trails) {
      const k = 3 * q.h;
      q.p[k] = s.x[q.i] / s.Lx;
      q.p[k + 1] = s.y[q.i] / s.Ly;
      q.p[k + 2] = s.z[q.i] / s.Lz;
      q.h = (q.h + 1) % 900;
      q.n = Math.min(900, q.n + 1);
    }
  }
  private drawFrame(v0: number): void {
    const w = this.app.world,
      pen = this.pen,
      s = this.sim!,
      amb = hex(C.hot),
      Z = 2.5,
      couette = this.flow === 'couette',
      profile = this.note !== '',
      Y = (a: number) => (a - 0.5) * 5,
      X = (a: number) => (a - 0.5) * 8;
    w.lines.box(-4, -2.5, -2.5, 4, 2.5, 2.5, LINE, 0.35, 1);
    const push = 2.5 * (1 - 1 / 8) * SHARED.uPull.value.y;
    this.plates.forEach((m) => {
      m.visible = true;
      m.userData.y ??= m.position.y;
      m.position.y = m.userData.y + Math.sign(m.userData.y) * push;
    });
    if (couette && profile)
      for (const sg of [1, -1]) {
        for (let i = 0; i < 9; i++) {
          let f = i / 9 + (sg * this.shift) / 1.6;
          f -= Math.floor(f);
          const x = -4.5 + 9 * f;
          w.lines.add(x, sg * 2.73, 2.7, x, sg * 2.73, -2.7, INK, 0.45, 0.45, 1.4);
          w.lines.add(x, sg * 2.52, 2.705, x, sg * 2.72, 2.705, INK, 0.7, 0.7, 1.4);
        }
        pen.arrow([sg * 2.5, sg * 2.62, 2.75], [sg * 4.1, sg * 2.62, 2.75], amb, 1, 3.4, 15);
      }
    // the flight of a few molecules
    const keep = Math.min(900, Math.round((1.6 * s.Ly) / v0 / s.dt)),
      faint = profile ? 0.45 : 0.95;
    for (const q of profile ? this.trails.slice(0, 3) : this.trails) {
      const n = Math.min(q.n, keep);
      for (let j = 1; j < n; j++) {
        const a = ((q.h - 1 - j + 1800) % 900) * 3,
          b = ((q.h - j + 1800) % 900) * 3;
        if (Math.abs(q.p[a] - q.p[b]) > 0.4 || Math.abs(q.p[a + 2] - q.p[b + 2]) > 0.4) continue;
        const f0 = 1 - j / n,
          f1 = 1 - (j - 1) / n;
        w.lines.add(
          X(q.p[a]),
          Y(q.p[a + 1]),
          Y(q.p[a + 2]),
          X(q.p[b]),
          Y(q.p[b + 1]),
          Y(q.p[b + 2]),
          INK,
          f0 * faint,
          f1 * faint,
          1.8,
        );
      }
    }
    // the two lengths on the same scale: the gap on the left, the free path on the right
    const lam = this.Kn,
      l = Math.min(1.12, lam) * 5,
      gx = -4.85,
      x = 4.95,
      y0 = -2.5;
    pen.arrow([gx, 0, Z], [gx, 2.5, Z], INK, 0.95, 1.8, 10);
    pen.arrow([gx, 0, Z], [gx, -2.5, Z], INK, 0.95, 1.8, 10);
    const nar = this.app.narrow;
    pen.text('gap', `gap <b>${eng(this.L, 'm', 2)}</b>`, [gx, y0, Z], 'num', {
      dy: 17,
      align: nar ? 'l' : 'c',
      dx: nar ? -24 : 0,
    });
    if (l > 0.012) {
      const top: P3 = [x, y0 + l, Z];
      if (lam > 1.12) pen.arrow([x, y0, Z], top, amb, 1, 4, 16);
      else {
        pen.line([x, y0, Z], top, amb, 1, 4);
        pen.line([x - 0.14, y0 + l, Z], [x + 0.14, y0 + l, Z], amb, 1, 2.4);
      }
      pen.line([x - 0.14, y0, Z], [x + 0.14, y0, Z], amb, 1, 2.4);
    }
    const short = lam < 0.0025;
    pen.text(
      'lam',
      `free path <b>${eng(this.Kn * this.L, 'm', 2)}</b>${short && !nar ? ', too short to draw' : ''}`,
      [x, y0, Z],
      'num',
      { dy: 17, align: short || nar ? 'r' : 'c', dx: short || nar ? 28 : 0 },
    );
    if (
      this.Kn < 0.3 &&
      this.Kn > 0.004 &&
      (this.note === 'layer' || (this.layers && this.app.level.value > 1 && this.app.topicId === 'slip'))
    ) {
      for (const sg of [1, -1]) {
        const y = sg * (2.5 - 5 * this.Kn);
        pen.line([-4, y, Z], [4, y, Z], amb, 0.95, 1.8);
        pen.line([4, y, Z], [4, y, -Z], amb, 0.45, 1.2, pen.lines);
      }
      pen.text('kl', 'Knudsen layer', [-3.9, 2.5 - 2.5 * this.Kn, Z], 'warm b', { align: 'l' });
    }
    if (profile && s.samples > 3) couette ? this.drawVelocity(v0) : this.drawTemperature(v0);
    if (this.said) pen.text('said', `<b>${this.said}</b>`, [0, 3.5, 0], 'big');
    this.drawScale();
  }
  /** Mean of one quantity of the cells j/n to (j+1)/n of the gap. */
  private layer(j: number, n: number): Float64Array {
    const s = this.sim!,
      a = Math.floor((j / n) * s.nc),
      b = Math.max(a + 1, Math.floor(((j + 1) / n) * s.nc)),
      z = new Float64Array(7);
    for (let c = a; c < b; c++) for (let q = 0; q < 7; q++) z[q] += s.M[c * 14 + q];
    return z;
  }
  /** Arrows with the mean velocity at each height, the plates, and what is missing between them. */
  private drawVelocity(v0: number): void {
    const pen = this.pen,
      Z = 2.5,
      nb = 13,
      a = 2.3 / UW,
      Y = (q: number) => (q - 0.5) * 5,
      N = this.ns!.n,
      k = this.kin,
      sl = (k ? k.u[k.u.length - 1] : this.ns!.s.u[this.ns!.s.u.length - 1]) / UW;
    pen.line([0, -2.5, Z], [0, 2.5, Z], LINE, 0.8, 1.2);
    for (let j = 0; j < nb; j++) {
      const z = this.layer(j, nb),
        U = (z[1] / Math.max(1, z[0]) / v0) * a,
        y = Y((j + 0.5) / nb);
      if (Math.abs(U) > 0.05) pen.arrow([0, y, Z], [U, y, Z], INK, 0.95, 2.4, 10);
    }
    const line: P3[] = [];
    for (let j = 0; j < N.y.length; j += 4) line.push([N.u[j] * a, Y(N.y[j]), Z]);
    pen.path(line, hex(C.ns), 0.95, 2);
    pen.text('ns', 'a gas that sticks', [N.u[14] * a, Y(N.y[14]), Z], '', { align: 'r', dx: -9 });
    // beside the wall: velocity of the plate and velocity of the gas
    for (const sg of [1, -1]) {
      const y = sg * 2.5,
        g = sg * sl * 2.3,
        p = sg * 2.3;
      pen.line([p, y - 0.13, Z], [p, y + 0.13, Z], hex(C.hot), 1, 3);
      if (sl < 0.985) {
        pen.line([g, y, Z], [p, y, Z], hex(C.loss), 1, 6);
        pen.line([g, y - 0.13, Z], [g, y + 0.13, Z], INK, 1, 2.4);
      }
    }
    pen.text(
      'slip',
      sl < 0.985
        ? `<b>slip: ${Math.round(100 * (1 - sl))} %</b>${this.app.narrow ? '' : ' of the plate’s speed is missing'}`
        : 'hardly any slip',
      [Math.max(0.3, sl * 2.3), 2.5, Z],
      '',
      this.app.narrow ? { dy: -22, align: 'l', dx: -30 } : { dy: -40, align: 'l', dx: -60 },
    );
  }
  /** The temperature at each height, the plates, and the jump between them. */
  private drawTemperature(v0: number): void {
    const pen = this.pen,
      Z = 2.5,
      nb = 14,
      a = 12.5,
      Y = (q: number) => (q - 0.5) * 5,
      k = this.kin,
      S = this.ns!.s,
      T1 = k ? k.T[k.T.length - 1] : S.T[S.T.length - 1],
      T0w = k ? k.T[0] : S.T[0],
      p: P3[] = [[(T0w - 1) * a, -2.5, Z]];
    pen.line([0, -2.5, Z], [0, 2.5, Z], LINE, 0.6, 1.1);
    for (let j = 0; j < nb; j++) {
      const z = this.layer(j, nb),
        u = z[1] / z[0],
        v = z[2] / z[0],
        T = ((2 / 3) * ((z[4] + z[5] + z[6]) / z[0] - u * u - v * v)) / (v0 * v0);
      if (z[0] < 1) continue;
      const q: P3 = [(T - 1) * a, Y((j + 0.5) / nb), Z];
      p.push(q);
      pen.ring(q, 0.05, INK, 1, 3);
    }
    p.push([(T1 - 1) * a, 2.5, Z]);
    pen.path(p, INK, 0.95, 2.2);
    const N = this.ns!.n,
      line: P3[] = [];
    for (let j = 0; j < N.y.length; j += 4) line.push([(N.T[j] - 1) * a, Y(N.y[j]), Z]);
    pen.path(line, hex(C.ns), 0.9, 1.8);
    for (const [T, Tw, y, c] of [
      [T1, 1.2, 2.5, C.hot],
      [T0w, 0.8, -2.5, C.cold],
    ] as [number, number, number, string][]) {
      const x = (Tw - 1) * a;
      pen.ring([x, y, Z], 0.11, hex(c), 1, 6);
      if (Math.abs(T - Tw) > 0.006) pen.line([(T - 1) * a, y, Z], [x, y, Z], hex(C.loss), 1, 6);
    }
    pen.text('hot', '<b>hot plate</b>', [2.5, 2.5, Z], 'warm', { dy: -24 });
    pen.text('cold', '<b>cold plate</b>', [-2.5, -2.5, Z], 'cool', { dy: 22 });
    const j = Math.round((100 * (1.2 - T1)) / 1.2);
    if (j >= 1)
      pen.text('jump', `<b>jump:</b> the gas is <b>${j} %</b> colder`, [2.5, 2.5, Z], '', {
        dy: -24,
        align: 'r',
        dx: -46,
      });
  }
  /** The Knudsen number on a scale from fluid to free flight. */
  private drawScale(): void {
    const pen = this.pen,
      Z = 2.5,
      y = -4.55,
      X = (e: number) => -4.7 + (9.4 * (Math.max(-4, Math.min(3, e)) + 4)) / 7,
      e = Math.log10(this.Kn),
      B: [number, number, string][] = [
        [-4, -3, 'fluid'],
        [-3, -1, 'slip'],
        [-1, 1, 'transition'],
        [1, 3, 'free flight'],
      ];
    B.forEach(([a, b, name], i) => {
      const on = (e >= a || !i) && (e < b || i === 3);
      pen.line([X(a) + 0.04, y, Z], [X(b) - 0.04, y, Z], on ? INK : DIM, on ? 1 : 0.85, on ? 6 : 3.5);
      pen.text(`r${i}`, on ? `<b>${name}</b>` : name, [(X(a) + X(b)) / 2, y, Z], on ? '' : 'dim', { dy: 30 });
    });
    for (const k of [0.001, 0.1, 10]) pen.text(`k${k}`, String(k), [X(Math.log10(k)), y, Z], 'ax num', { dy: 14 });
    const p: P3 = [X(e), y, Z];
    pen.arrow([p[0], y + 0.62, Z], [p[0], y + 0.1, Z], hex(C.hot), 1, 3, 13);
    pen.text('kn', `Knudsen number <b>${fmt(this.Kn, 2)}</b>`, [p[0], y + 0.62, Z], 'num', {
      dy: -9,
      align: e < -2.6 ? 'l' : e > 1.7 ? 'r' : 'c',
      dx: e < -2.6 ? -10 : e > 1.7 ? 10 : 0,
    });
  }
  private ui(v0: number): void {
    const s = this.sim!,
      C2 = this.flow === 'couette',
      S: Series[] = [],
      ns = this.ns!,
      div = (a: ArrayLike<number>, k: number) => Array.from(a, (v) => v / k);
    S.push({
      id: 'ns',
      name: 'Navier–Stokes, no slip',
      mark: 'line',
      dash: [5, 4],
      color: C.ns,
      x: ns.n.y,
      y: C2 ? div(ns.n.u, UW) : ns.n.T,
      source: 'analytical',
    });
    S.push({
      id: 'nss',
      name: C2 ? 'Navier–Stokes with slip' : 'Navier–Stokes with jump',
      mark: 'line',
      color: C.ns,
      x: ns.s.y,
      y: C2 ? div(ns.s.u, UW) : ns.s.T,
      source: 'analytical',
    });
    if (this.kin)
      S.push({
        id: 'k',
        name: 'Kinetic model (Shakhov)',
        mark: 'line',
        color: C.boltz,
        x: this.kin.y,
        y: C2 ? div(this.kin.u, UW) : this.kin.T,
        source: 'live deterministic solver',
      });
    if (s.samples > 3 && this.Kn >= LO) {
      const nb = Math.min(24, s.nc),
        x: number[] = [],
        y: number[] = [];
      for (let j = 0; j < nb; j++) {
        const a = Math.floor((j / nb) * s.nc),
          b = Math.floor(((j + 1) / nb) * s.nc),
          z = new Float64Array(7);
        for (let c = a; c < b; c++) for (let q = 0; q < 7; q++) z[q] += s.M[c * 14 + q];
        if (z[0] < 1) continue;
        const u = z[1] / z[0],
          v = z[2] / z[0];
        x.push((a + b) / 2 / s.nc);
        y.push(C2 ? u / v0 / UW : ((2 / 3) * ((z[4] + z[5] + z[6]) / z[0] - u * u - v * v)) / (v0 * v0));
      }
      S.push({ id: 'd', name: 'DSMC', mark: 'dots', size: 6, color: C.dsmc, x, y, source: 'live' });
    }
    this.pu.set(S);
    const key = this.flow + this.gas,
      w = this.sweep[key],
      fm = freeMolecularCouette(this.walls.a, this.walls.b),
      o = GASES[this.gas].omega;
    if (!this.nsc || this.nsc.key !== key) {
      const K = Array.from({ length: 34 }, (_, i) => 0.005 * Math.pow(10, i * 0.1304)),
        val = (k: number, sl: 'none' | 'maxwell') => {
          const r = nsCouette(deltaFromKn(k * this.kv, o), o, this.walls.a, this.walls.b, sl, 21);
          return C2 ? r.pxy / fm.pxy : r.qy[10] / fm.qPlusWork;
        };
      this.nsc = { key, K, a: K.map((k) => val(k, 'none')), b: K.map((k) => val(k, 'maxwell')) };
    }
    const N = this.nsc;
    this.ps.set(
      [
        { id: 'n', name: 'No slip', mark: 'line', dash: [5, 4], color: C.ns, x: N.K, y: N.a, source: 'analytical' },
        { id: 's', name: 'With slip', mark: 'line', color: C.ns, x: N.K, y: N.b, source: 'analytical' },
        {
          id: 'k',
          name: 'Kinetic model',
          mark: 'line',
          color: C.boltz,
          x: w?.Kn ?? [],
          y: w?.v ?? [],
          source: 'live deterministic solver',
        },
      ],
      [{ axis: 'y', at: 1, label: 'free flight' }],
    );
    this.ps.cursor = Math.max(0.005, Math.min(100, this.Kn));
    this.ps.redraw();
    const k = this.kin,
      g = this.hits;
    if (C2) {
      const sl = k ? k.u[k.u.length - 1] / UW : ns.s.u[ns.s.u.length - 1] / UW;
      this.R.s.set(
        `${(sl * 100).toFixed(sl > 0.995 ? 3 : 1)} %`,
        'of the wall’s velocity is reached by the gas beside it',
      );
    } else {
      const T = k ? k.T[k.T.length - 1] : ns.s.T[ns.s.T.length - 1],
        j = (1.2 - T) / 0.2;
      this.R.s.set(`${((j * 20) / 1.2).toFixed(1)} % colder`, 'the gas beside the hot wall, compared with the wall');
    }
    if (this.Kn < LO) {
      this.R.w.set(
        `about 1 in ${fmt(1 + 2 / this.Kn, 2)}`,
        'of all collisions of a molecule, from the wall flux and the mean free path',
      );
    } else if (g.c + g.w > 200) {
      const f = g.w / (g.w + 2 * g.c);
      this.R.w.set(
        f > 0.095 ? `${(f * 100).toFixed(0)} %` : `${(f * 100).toFixed(1)} %`,
        'of all collisions of a molecule, counted in the simulation',
      );
    } else this.R.w.set('–', '');
  }
  private nsc: { key: string; K: number[]; a: number[]; b: number[] } | null = null;
  region(): Region | null {
    return { min: [-4, -2.5, -2.5], max: [4, 2.5, 2.5], n: [1, 8, 1], pull: 'Pull the layers apart' };
  }
  parameters() {
    return {
      gas: GASES[this.gas].name,
      pressure_Pa: this.p,
      temperature_K: this.T,
      gap_m: this.L,
      Knudsen: this.Kn,
      flow: this.flow,
      wall_speed: `${UW} sqrt(2RT0)`,
    };
  }
}

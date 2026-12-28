/** Chapter 6. Entropy: a gas leaves its half of a box, the ways are counted, and every velocity is reversed. */
import * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { DIM, INK, LINE, Pen, type P3 } from '../app/pen';
import { C, SPEED, hex, speciesRGB } from '../engine/colors';
import { button, buttons, choice, group, only, readout, slider, toggle, type Readout } from '../ui/controls';
import { Plot } from '../ui/plot';
import { fmt, int, sup } from '../ui/dom';
import { Edmd, type EdmdWall } from '../physics/edmd';
import { KB, ATM } from '../physics/constants';
import { GASES, cMean, dHS } from '../physics/gases';
import { SHARED } from '../engine/cloud';

const NX = 16,
  NV = 12;
/** ln n! by table and Stirling's series */
const LF = (() => {
  const t = new Float64Array(4001);
  for (let i = 1; i <= 4000; i++) t[i] = t[i - 1] + Math.log(i);
  return (n: number) => (n <= 4000 ? t[n] : n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n));
})();

type View = 'share' | 'cells' | 'ways';
/** the sixteen arrangements of four molecules on two sides, by the number on the left */
const WAYS = [4, 3, 2, 1, 0].map((n) =>
  Array.from({ length: 16 }, (_, k) => k).filter((k) => [0, 1, 2, 3].filter((b) => k & (1 << b)).length === n),
);
const FOUR = ['#ffb23e', '#4cc3ee', '#7fe0a8', '#c79bff'].map((q) => hex(q));

/** Chapter 6: free expansion, coarse-grained entropy, and the reversal of every velocity. */
export class EntropyChapter extends Chapter {
  readonly id = 'entropy';
  readonly title = 'Entropy and the arrow of time';
  readonly short = 'Entropy';
  readonly blurb =
    'Pull out the partition, watch the gas spread, then reverse every velocity and see whether it finds its way back.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 13.6, h: 9, dist: 19.5 };
  topics: Topic[] = [
    {
      id: 'spread',
      name: 'Spreading',
      title: 'Why does a gas fill its box?',
      steps: [
        {
          title: 'All on the left',
          say: 'A box with a partition in the middle. On the left there is gas, on the right there is nothing. The molecules fly about, hit each other and bounce off the partition. The scale below the box shows where the gas is. At the moment its pointer is at the far left.',
          more: 'More than a thousand molecules of nitrogen at room temperature, computed one by one. Every collision is calculated exactly.',
          do: () => this.ask({}),
        },
        {
          title: 'Without the partition',
          say: 'The partition is pulled out. No force drives the gas to the right. Each molecule just flies on, and some of them happen to cross the middle. Soon as many fly back as fly over. The pointer runs to the centre and stays there: **half and half**.',
          more: 'The plot shows the share of the molecules on the left. It falls quickly to one half and then only trembles.',
          do: () => this.ask({ openAt: 1.1, loop: 430 }),
        },
        {
          title: 'With only four molecules',
          say: 'Now there are only four molecules in the box. Each one is on the left half of the time, like a coin that shows heads. So it often happens that all four are on the left: once in sixteen looks. The gas goes back into its half by itself. Wait a few seconds and you will see it.',
          more: 'The chance is $\\left(\\tfrac12\\right)^4=\\tfrac1{16}$. The panel counts how often it has been seen.',
          do: () => this.ask({ n: 4, rate: 85 }),
        },
        {
          title: 'With a thousand it never happens',
          say: 'Back to more than a thousand molecules. For all of them to be on the left, a thousand coins would have to show heads at once. The chance is one in a number with hundreds of digits. Nothing forbids it. It is only so unlikely that nobody will ever see it. Look at the bright part of the scale: this is how far the pointer strays.',
          more: 'The split fluctuates by about $\\tfrac12\\sqrt N$ molecules. The more molecules there are, the smaller is this part of the whole. The histogram compares the count with the binomial law.',
          do: () => this.ask({ fill: true, rate: 90 }),
        },
      ],
    },
    {
      id: 'count',
      name: 'Entropy',
      title: 'What is entropy?',
      steps: [
        {
          title: 'Count the ways',
          say: 'Four molecules in four colours and two halves of a box. There are sixteen arrangements, and all of them are equally likely. But only one has all four on the left, while six have two on each side. That is why “half and half” is seen most often. It is not preferred. There are just more ways to get it.',
          more: 'The number of ways is $W=N!/(n_1!\\,n_2!)$. For two and two it is $4!/(2!\\,2!)=6$.',
          do: () => this.ask({ view: 'ways', n: 4, rate: 45 }),
        },
        {
          title: 'The gas in cells',
          say: 'For a real gas we cut the box into cells and count the molecules in each. The bars show the counts. Somebody who sees only the counts cannot tell which molecule is where. The number of arrangements with the same counts is gigantic, so we take its logarithm. This is the **entropy** of the gas.',
          more: '$$S=k\\ln W,\\qquad W=\\frac{N!}{\\prod_in_i!}$$ The cells divide not only the position but also the velocity.',
          deep: `The entropy is **coarse-grained**: $\\ln W$ for ${NX}×${NV} cells in $(x,v_x)$. Per molecule it equals $-H$ up to a constant, with $H=\\int f\\ln f$. The exact distribution of all molecules together keeps its entropy, by Liouville’s theorem.`,
          do: () => this.ask({ view: 'cells' }),
        },
        {
          title: 'Entropy grows',
          say: 'The partition is pulled out. The molecules spread over all cells, and the number of ways explodes. The plot shows how the entropy climbs and then stays near its highest value, with small ups and downs. No law forces it up at every moment. It grows because almost all arrangements look like “spread out”.',
          more: 'With very many molecules the increase is $\\ln2=0.693$ in units of $k$ for each molecule, since each has twice the room.',
          deep: 'Boltzmann’s H-theorem gives a curve that never turns back. It describes the average over many gases like this one. A single gas fluctuates around it.',
          do: () => this.ask({ view: 'cells', openAt: 1.1, loop: 430 }),
        },
      ],
    },
    {
      id: 'reverse',
      name: 'Reversal',
      title: 'Can time run backwards?',
      steps: [
        {
          title: 'Turn every velocity round',
          say: 'The laws of motion work just as well backwards. The gas spreads for a while. Then every velocity is turned round at the same instant. Now each molecule flies back along its own path, through all its collisions in reverse. The white lines follow three of them. All of them meet on the left again, and the entropy falls back to its first value.',
          more: 'Nothing here is replayed from a recording. The program only changes the sign of all velocities and goes on computing.',
          deep: '**Loschmidt (1876)** objected that for every motion with falling $H$ there is a reversed one with rising $H$. Boltzmann’s theorem escapes, because it assumes molecular chaos **before** collisions. The reversed state violates exactly that: its molecules are correlated so as to meet again.',
          do: () => this.ask({ openAt: 1.1, turn: 95, rate: 32, paths: true }),
        },
        {
          title: 'One tiny error',
          say: 'The same once more, only longer. But before the reversal one single molecule gets a nudge of one part in a million. It hits its next partner a little differently, that one the next, and soon the error is everywhere. The [[#f2607f|red]] lines leave the white ones. The gas does not find its way back.',
          more: 'In each collision an error grows about as much as the free path is longer than the molecule is wide. A few collisions turn a millionth into a complete miss.',
          deep: 'The factor is about $\\lambda/d$ per collision. With 16-digit arithmetic the memory lasts for a handful of collisions per molecule. Reverse later than that, and rounding alone destroys the return.',
          do: () => this.ask({ openAt: 1.1, turn: 280, rate: 66, paths: true, nudge: true }),
        },
        {
          title: 'Where does the arrow of time come from?',
          say: 'A cup breaks, but the pieces never jump together, although the laws of motion would allow it. The way back exists, but it needs every single velocity to be exactly right, and nobody can arrange that. Forwards almost every start will do. This is why time has a direction for us: from few possibilities to many.',
          more: 'The second law is a statement about overwhelming probability. For a single collision, past and future look the same.',
          do: () => {
            // the experiment of the step before goes on
            if (!this.turnAt) this.ask({ openAt: 1.1, turn: 280, rate: 66, paths: true, nudge: true });
          },
        },
      ],
    },
    {
      id: 'mix',
      name: 'Mixing',
      title: 'Two gases mix',
      steps: [
        {
          title: 'Nitrogen on the left, oxygen on the right',
          say: 'Now both sides are filled, with [[#9db8f2|nitrogen]] on the left and [[#f2868b|oxygen]] on the right, at the same temperature and the same pressure. When the partition is pulled out, both gases spread through the whole box, each as if the other were not there. They will never separate again by themselves.',
          more: 'Neither density nor temperature changes, and yet the entropy grows, by $\\ln2$ per molecule for large numbers. Each gas has twice the room.',
          deep: 'With the same gas on both sides nothing would change, because no arrangement could be told from another. The entropy depends on what we are able to distinguish. This is Gibbs’ paradox.',
          do: () => this.ask({ two: true, openAt: 1.4, loop: 700, view: 'cells' }),
        },
      ],
    },
  ];
  private md!: Edmd;
  private N = 1400;
  private L: [number, number, number] = [44, 22, 22];
  private S = 0.25;
  private open = false;
  private playing = true;
  private rate = 45;
  private cN!: { set: (v: number, s?: boolean) => void };
  private gS!: HTMLElement;
  private tNudge!: { set: (v: boolean, s?: boolean) => void };
  private cTwo!: { set: (v: '1' | '2', s?: boolean) => void };
  private wallUp = 0;
  private two = false;
  private T = 293.15;
  private tOpen = 0;
  private tRev: number | null = null;
  private back = false;
  private nudge = false;
  private colour: 'speed' | 'origin' = 'origin';
  private side!: Uint8Array;
  private pen!: Pen;
  private view2: View = 'share';
  /** seconds until the partition is pulled out by itself, and picoseconds after which the experiment starts again */
  private openAt = 0;
  private loop = 0;
  /** picoseconds after the opening at which all velocities are turned round by themselves */
  private auto = 0;
  private again = 0;
  /** start with a gas that already fills the box */
  private fill = false;
  private paths = false;
  private mine: number[] = [];
  private way: P3[][] = [];
  private wayBack: P3[][] = [];
  /** share on the left: lowest and highest value seen in equilibrium */
  private span: [number, number] = [1, 0];
  private looks = { n: 0, all: 0, last: 0, flash: 0 };
  private pick = { k: 5, t: 0, seen: [0, 0, 0, 0, 0] };
  private prefer = 0;
  private hs: { t: number[]; S: number[]; H: number[]; L: number[] } = { t: [], S: [], H: [], L: [] };
  private ps!: Plot;
  private pd!: Plot;
  private pn!: Plot;
  private cnt = new Float64Array(1);
  private R: Record<string, Readout> = {};
  private tUI = 0;
  private last = -1;
  private marks: { t: number; l: string }[] = [];
  private gate = 0;
  private bOpen!: HTMLButtonElement;
  private bRev!: HTMLButtonElement;
  private wall!: THREE.Mesh;
  private d = 0.37;
  private S0 = 0;
  private Smax = 0;
  private best = 0;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      this.go(1);
    },
    stepTitle: 'Advance 1 ps',
    rate: {
      min: 2,
      max: 400,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.md ? `${fmt(this.md.time, 3)} ps` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'All the gas is on the left of a partition. On the right there is nothing. When the partition is pulled out, the molecules spread, although no force drives them.',
      do: () => this.app.openTopic('spread', 1),
      time: 14,
    },
    {
      say: 'With only four molecules, all of them come back to the left now and then. With a thousand this never happens. Nothing forbids it. It is only far too unlikely.',
      do: () => this.app.openTopic('spread', 2),
      time: 14,
    },
    {
      say: 'The same expansion once more. After 95 picoseconds every velocity is turned round at the same instant. The molecules retrace their paths, and the entropy falls all the way back.',
      do: () => this.app.openTopic('reverse', 0),
      time: 13,
    },
    {
      say: 'And again, a little longer, with one velocity changed by one part in a million before the reversal. The return fails. Irreversibility is the loss of information that no one can keep.',
      do: () => this.app.openTopic('reverse', 1),
      time: 14,
    },
  ];
  /** Prepare one of the prepared experiments. */
  private ask(o: {
    n?: number;
    view?: View;
    rate?: number;
    fill?: boolean;
    openAt?: number;
    loop?: number;
    turn?: number;
    nudge?: boolean;
    paths?: boolean;
    two?: boolean;
  }): void {
    this.view2 = o.view ?? 'share';
    this.few = o.n ?? 0;
    this.fill = !!o.fill || !!o.n;
    this.two = !!o.two;
    this.cTwo?.set(this.two ? '2' : '1', true);
    this.nudge = !!o.nudge;
    this.tNudge?.set(this.nudge, true);
    this.paths = !!o.paths;
    this.rate = o.rate ?? 45;
    this.app.syncRate();
    this.loop = o.loop ?? 0;
    this.turnAt = o.turn ?? 0;
    this.prefer = o.openAt ?? 0;
    this.playing = true;
    this.build();
    this.pd.set([]);
    this.cN?.set(this.count, true);
    const flat = this.view2 === 'ways',
      cells = this.view2 === 'cells';
    if (flat) this.gS.hidden = true;
    [this.frame3.w, this.frame3.h] = flat ? [13.4, 9.4] : [13.6, cells ? 10.6 : 9.4];
    this.app.stage.rig.flyTo(
      {
        target: [0, flat ? 0 : cells ? -0.9 : -0.4, 0],
        yaw: flat ? 0 : cells ? 0.16 : 0.3,
        pitch: flat ? 0 : cells ? 0.16 : 0.2,
        dist: 19.5,
      },
      1.2,
    );
    this.app.world.depart(1);
  }
  private few = 0;
  private turnAt = 0;
  private view: 'S' | 'H' = 'S';

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    this.pen = new Pen(this.app);
    r.min = 4;
    r.max = 45;
    SHARED.uFog0.value = 15;
    this.N = Math.min(2000, Math.max(1000, Math.round(this.app.stage.quality.molecules * 0.4)));
    this.wall = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xbfd4e8,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.wall.rotation.y = Math.PI / 2;
    root.add(this.wall);
    this.ps = new Plot({
      title: 'Entropy of the coarse-grained state',
      x: { label: 'Time (ps)' },
      y: { label: 'S / Nk' },
      height: 178,
    });
    this.pn = new Plot({
      title: 'Share of the gas on the left',
      x: { label: 'Time (ps)' },
      y: { label: 'Fraction', min: 0, max: 1.02 },
      height: 128,
    });
    this.pd = new Plot({
      title: 'How often each split occurs',
      x: { label: 'Molecules on the left' },
      y: { label: 'Probability', min: 0 },
      height: 140,
    });
    this.plots.push(this.ps, this.pn, this.pd);
    this.pd.el.dataset.min = '2';
    this.R = {
      s: readout('Entropy now', 'k per molecule', { sym: 'S/Nk' }),
      f: readout('On the left'),
      c: readout('Collisions per molecule'),
      p: readout('Chance of all on the left at once'),
      e: readout('Return after reversal'),
      k: readout('All on the left'),
    };
    this.bOpen = button('Pull out the partition', () => this.release(), 'main');
    this.bRev = button('Reverse all velocities', () => this.reverse());
    const nudge = toggle({
      label: 'Nudge one molecule by one part in a million',
      value: this.nudge,
      on: (v) => {
        this.nudge = v;
      },
    });
    this.tNudge = nudge;
    const two = choice<'1' | '2'>({
      label: 'Start with',
      options: [
        { id: '1', label: 'Gas and vacuum' },
        { id: '2', label: 'Two gases' },
      ],
      value: this.two ? '2' : '1',
      on: (v) => {
        this.two = v === '2';
        this.free();
        this.reset();
      },
    });
    this.cTwo = two;
    const e1 = this.ps.el,
      number = slider({
        label: 'Number of molecules',
        min: 2,
        max: 4000,
        value: this.N,
        log: true,
        live: false,
        format: int,
        on: (v) => {
          // a handful of molecules stays in the box of a thousand
          const few = v < 60;
          if (!few) this.N = Math.round(v);
          this.free();
          if (few) {
            this.few = Math.round(v);
            this.fill = true;
          }
          this.reset();
        },
      });
    this.cN = number;
    panel.append(
      group(
        null,
        buttons(
          this.bOpen,
          only('reverse', this.bRev),
          button('Start again', () => this.reset()),
        ),
        only('reverse', nudge.el),
      ),
      (this.gS = only(
        'count reverse mix',
        group(
          null,
          e1,
          only(
            'count',
            choice<'S' | 'H'>({
              options: [
                { id: 'S', label: 'Entropy S' },
                { id: 'H', label: 'Boltzmann’s H' },
              ],
              value: this.view,
              on: (v) => {
                this.view = v;
                this.ui();
              },
            }).el,
          ),
          this.R.s.el,
          only('reverse', this.R.e.el),
        ),
      )),
      only(
        'spread reverse',
        group(null, this.pn.el, this.R.f.el, only('spread', this.R.p.el), only('spread', this.R.k.el)),
      ),
      only('spread', group(null, this.pd.el)),
      group(
        'The gas',
        only('spread reverse count', two.el),
        number.el,
        choice({
          label: 'Colour',
          options: [
            { id: 'origin', label: 'By side of origin' },
            { id: 'speed', label: 'By speed' },
          ],
          value: this.colour,
          on: (v) => {
            this.colour = v as 'speed';
          },
        }).el,
        this.R.c.el,
      ),
    );
    this.build();
  }
  exit(): void {
    this.pen.clear();
    this.openAt = this.loop = this.auto = this.prefer = 0;
  }
  /** The reader has changed the gas: leave the prepared experiment. */
  private free(): void {
    this.few = 0;
    this.fill = this.paths = false;
    this.loop = this.turnAt = 0;
    this.prefer = this.app.topicId === 'spread' && this.app.step === 0 ? 0 : 1.1;
    if (this.view2 === 'ways') this.view2 = 'cells';
  }
  private build(): void {
    this.N = 2 * Math.round(this.N / 2); // two gases need equal halves
    const count = (this.count = this.few || this.N);
    // the box keeps its proportions; density is chosen so that the mean free path is about half its length
    const n = (3 * ATM) / (KB * this.T),
      V = this.N / (n * 1e-27),
      a = Math.cbrt(V / 2);
    this.L = [2 * a, a, a];
    this.S = 11 / this.L[0];
    const W: EdmdWall = { kind: 'specular' },
      md = (this.md = new Edmd({
        n: count,
        L: this.L,
        walls: [
          [W, W],
          [W, W],
          [W, W],
        ],
        seed: 1 + Math.floor(Math.random() * 1e6),
      }));
    const A = GASES.N2,
      B = GASES.O2;
    this.d = dHS(A, this.T) * 1e9;
    this.side = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const s = this.two && i % 2 ? 1 : 0;
      this.side[i] = s;
      md.sp[i] = s;
      const g = s ? B : A;
      md.m[i] = g.m * 1e27;
      md.r[i] = (dHS(g, this.T) * 1e9) / 2;
    }
    if (this.fill) md.placeRandom();
    else if (this.two) {
      md.placeRandom([0, 0, 0], [a, a, a]);
      for (let i = 0; i < count; i++) if (this.side[i]) md.x[i] += a;
      for (let i = 0; i < count; i++) {
        const x = md.x[i];
        if (x > a - md.r[i] && x < a) md.x[i] = a - md.r[i] * 1.001;
      }
    } else md.placeRandom([0, 0, 0], [a, a, a]);
    md.thermalise(KB * this.T * 1e21, false);
    md.partition = this.fill ? null : a;
    md.start();
    this.open = this.fill;
    this.tOpen = this.fill ? -1000 : 0;
    this.openAt = this.fill ? 0 : this.prefer;
    this.auto = this.turnAt;
    this.again = 0;
    this.tRev = null;
    this.back = false;
    this.gate = this.fill ? 1 : 0;
    this.hs = { t: [], S: [], H: [], L: [] };
    this.marks = [];
    this.last = -1;
    this.cnt = new Float64Array(count + 1);
    this.best = 0;
    this.Smax = 0;
    this.S0 = this.entropy().S;
    this.span = [1, 0];
    this.looks = { n: 0, all: 0, last: 0, flash: 0 };
    this.pick = { k: 5, t: 0, seen: [0, 0, 0, 0, 0] };
    // molecules in the middle of the pack are followed on their way out and back
    this.mine = [];
    this.way = [];
    this.wayBack = [];
    for (let i = 0; i < count && this.mine.length < 3; i++)
      if (md.x[i] > 0.15 * a && md.x[i] < 0.85 * a && md.vx[i] > 0.25 && md.z[i] > 0.3 * a) {
        this.mine.push(i);
        this.way.push([]);
        this.wayBack.push([]);
      }
    this.bOpen.disabled = this.fill;
    this.bRev.disabled = true;
    this.badge = {
      kind: this.view2 === 'ways' ? 'illustration' : 'molecule',
      text:
        this.view2 === 'ways'
          ? '**Each small box is one arrangement of four molecules.** Every colour is one molecule.'
          : this.few
            ? `**Each sphere is one molecule.** Only ${this.few} in the whole box, drawn nine times true size.`
            : `**Each sphere is one molecule**, ${int(this.N)} in all, at three atmospheres when spread out; drawn four times true size.`,
    };
    this.app.setBadge(this.badge);
    this.R.e.set('–', '');
  }
  /** number of molecules in the present box */
  private count = 0;
  reset(): void {
    this.build();
    this.playing = true;
    this.pd.set([]);
  }
  private release(): void {
    if (this.open) return;
    this.md.sync();
    this.md.partition = null;
    this.md.start();
    this.open = true;
    this.openAt = 0;
    this.tOpen = this.md.time;
    this.bOpen.disabled = true;
    this.bRev.disabled = false;
    this.marks.push({ t: this.md.time, l: 'opened' });
  }
  private reverse(): void {
    if (!this.open) {
      this.release();
      return;
    }
    if (this.nudge) {
      const i = Math.floor(Math.random() * this.count);
      this.md.sync();
      this.md.vy[i] *= 1 + 1e-6;
    }
    this.md.reverse();
    this.tRev = this.md.time;
    this.back = true;
    this.best = 0;
    this.auto = 0;
    this.marks.push({ t: this.md.time, l: 'reversed' });
    this.R.e.set('under way', '');
    this.playing = true;
  }
  /** S = ln W per molecule, with W = N!/prod n_i!, plus H from the same cells. */
  private entropy(): { S: number; H: number; left: number } {
    const md = this.md,
      c = new Float64Array(NX * NV * (this.two ? 2 : 1)),
      t = md.time,
      Lx = this.L[0],
      vm = 3.2 * Math.sqrt((KB * this.T * 1e21) / md.m[0]);
    let left = 0;
    for (let i = 0; i < this.count; i++) {
      const x = md.x[i] + md.vx[i] * (t - md.tl[i]),
        a = Math.min(NX - 1, Math.max(0, Math.floor((x / Lx) * NX))),
        b = Math.min(NV - 1, Math.max(0, Math.floor(((md.vx[i] / vm) * 0.5 + 0.5) * NV)));
      c[(this.two ? this.side[i] * NX * NV : 0) + a * NV + b]++;
      if (x < Lx / 2) left++;
    }
    let S = LF(this.count),
      H = 0;
    if (this.two) S = 2 * LF(this.count / 2);
    for (const n of c)
      if (n) {
        S -= LF(n);
        H += (n / this.count) * Math.log(n / this.count);
      }
    return { S: S / this.count, H, left };
  }
  private go(dt: number): void {
    const md = this.md,
      // a prepared reversal stops exactly when the gas has had the same time for its way back
      home = this.back && this.turnAt ? 2 * this.tRev! - this.tOpen : Infinity,
      end = Math.min(md.time + dt, home),
      t0 = performance.now();
    while (md.time < end && performance.now() - t0 < 9) {
      const next = Math.min(end, this.last < 0 ? md.time : this.last + 1.2);
      md.advance(next);
      if (this.last < 0 || md.time - this.last >= 1.2 - 1e-9 || md.time >= home - 1e-9) {
        this.last = md.time;
        const e = this.entropy(),
          h = this.hs,
          share = e.left / this.count;
        h.t.push(md.time);
        h.S.push(e.S);
        h.H.push(e.H);
        h.L.push(share);
        this.Smax = Math.max(this.Smax, e.S);
        if (h.t.length > 1600)
          for (const k of ['t', 'S', 'H', 'L'] as const) h[k] = h[k].filter((_, i) => i % 2 === 0 || i > 1200);
        if (this.open && this.tRev === null && md.time - this.tOpen > 260) {
          this.cnt[e.left]++;
          this.span = [Math.min(this.span[0], share), Math.max(this.span[1], share)];
          if (!this.few || md.time - this.looks.last > 36) {
            this.looks.last = md.time;
            this.looks.n++;
            if (e.left === this.count) this.looks.all++;
          }
        }
        if (this.back && this.tRev !== null) {
          const back = md.time - this.tRev,
            need = this.tRev - this.tOpen;
          if (back < need * 1.04) this.best = Math.max(this.best, share);
          if (back >= (home < Infinity ? need - 1e-9 : need * 1.04)) {
            this.back = false;
            this.again = home < Infinity ? 3 : 0;
            this.R.e.set(
              `${(this.best * 100).toFixed(1)} % on the left`,
              this.best > 0.995
                ? 'every molecule found its way back'
                : this.best > 0.7
                  ? 'the return was only partial'
                  : 'the memory was lost',
            );
          }
        }
      }
    }
  }
  /** seconds for which the gas stands still while its velocities are turned round */
  private pause = 0;
  /** What a prepared experiment does by itself: open, reverse, start again. */
  private act(dt: number): void {
    if (this.openAt > 0 && !this.open && (this.openAt -= dt) <= 0) this.release();
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    if (this.again > 0) {
      if ((this.again -= dt) <= 0) {
        this.app.world.depart(0.9);
        this.reset();
      }
      return;
    }
    this.go(this.rate * dt);
    const t = this.open ? this.md.time - this.tOpen : 0;
    if (this.auto > 0 && t > this.auto) {
      this.reverse();
      this.pause = 1.1;
    }
    if (this.loop && t > this.loop) {
      this.app.world.depart(0.9);
      this.reset();
    }
  }
  frame(dt: number): void {
    const w = this.app.world,
      pen = this.pen;
    pen.begin();
    if (this.view2 === 'ways') {
      this.drawWays(dt);
      pen.end();
      return;
    }
    if (this.playing && !w.travelling) this.act(dt);
    this.gate += ((this.open ? 1 : 0) - this.gate) * (1 - Math.exp(-dt / 0.3));
    const md = this.md,
      S = this.S,
      t = md.time,
      [X, Y, Z] = this.L,
      cb = cMean(GASES.N2.m, this.T) * 1e-3,
      big = this.few ? 9 : 4,
      b = speciesRGB('O2'),
      n2 = this.two ? speciesRGB('N2') : hex(C.cold);
    let left = 0;
    for (let i = 0; i < this.count; i++) {
      const e = t - md.tl[i],
        x = md.x[i] + md.vx[i] * e;
      if (x < X / 2) left++;
      w.put(
        i,
        (x - X / 2) * S,
        (md.y[i] + md.vy[i] * e - Y / 2) * S,
        (md.z[i] + md.vz[i] * e - Z / 2) * S,
        md.r[i] * S * big,
      );
      if (this.few) w.color(i, FOUR[i % 4]);
      else if (this.colour === 'speed') {
        SPEED.put(Math.hypot(md.vx[i], md.vy[i], md.vz[i]) / cb, w.tc, 4 * i);
        w.tc[4 * i + 3] = 1;
      } else w.color(i, this.side[i] ? b : n2);
    }
    if (this.paths) this.follow();
    w.commit(dt, this.count);
    w.ghost.commit(0);
    const hx = (X / 2) * S,
      hy = (Y / 2) * S,
      share = left / this.count;
    w.lines.box(-hx, -hy, -hy, hx, hy, hy, LINE, 0.6, 1.2);
    const lift = this.gate * hy * 2.6;
    this.wall.scale.set(2 * hy, 2 * hy, 1);
    this.wall.position.y = lift;
    (this.wall.material as THREE.MeshBasicMaterial).opacity = 0.24 * (1 - this.gate);
    this.wall.visible = this.gate < 0.98;
    if (this.wall.visible) {
      const al = 1 - this.gate,
        q: P3[] = [
          [0, -hy + lift, -hy],
          [0, hy + lift, -hy],
          [0, hy + lift, hy],
          [0, -hy + lift, hy],
          [0, -hy + lift, -hy],
        ];
      pen.path(q, INK, al, 1.8, pen.lines);
    }
    if (this.gate > 0.5) {
      // the middle stays marked, so that left and right can be told apart
      const al = 0.5 * (2 * this.gate - 1);
      pen.dash([0, -hy, hy], [0, hy, hy], INK, al, 1.2, pen.lines);
      pen.dash([0, hy, hy], [0, hy, -hy], INK, al, 1.2, pen.lines);
      pen.dash([0, -hy, hy], [0, -hy, -hy], INK, al, 1.2, pen.lines);
    }
    if (!w.travelling) {
      pen.text('nl', `left <b>${int(left)}</b>`, [-hx / 2, hy, 0], 'num', { dy: -13 });
      pen.text('nr', `right <b>${int(this.count - left)}</b>`, [hx / 2, hy, 0], 'num', { dy: -13 });
      const back = this.tRev !== null,
        word =
          this.pause > 0
            ? 'Now every velocity is turned round'
            : this.few && left === this.count
              ? 'All on the left!'
              : !this.turnAt
                ? ''
                : this.again > 0
                  ? this.best > 0.995
                    ? 'Back again: all on the left'
                    : `Lost: only ${int(100 * share)} % on the left`
                  : back
                    ? 'backwards'
                    : this.open
                      ? 'forwards'
                      : '';
      if (word) pen.text('word', `<b>${word}</b>`, [0, hy + 0.75, 0], 'big', { dy: -10 });
    }
    if (this.few && left === this.count) w.lines.box(-hx, -hy, -hy, 0, hy, hy, hex(C.hot), 1, 2.4);
    if (this.view2 === 'cells') this.drawCells(hx, hy);
    else this.drawScale(hx, hy, share);
    pen.end();
    this.tUI += dt;
    if (this.tUI > 0.14) {
      this.tUI = 0;
      this.ui();
    }
  }
  /** Three molecules in white with the lines of their flight, out and back. */
  private follow(): void {
    const w = this.app.world,
      pen = this.pen,
      go = this.open && !w.travelling;
    this.mine.forEach((i, k) => {
      const q: P3 = [w.tp[4 * i], w.tp[4 * i + 1], w.tp[4 * i + 2]],
        list = this.tRev === null ? this.way[k] : this.wayBack[k],
        e = list[list.length - 1];
      if (go && list.length < 1500 && (!e || Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]) > 0.04)) list.push(q);
      w.tp[4 * i + 3] *= 1.9;
      w.color(i, INK);
      pen.path(this.way[k], INK, 0.85, 1.8);
      if (this.nudge) pen.path(this.wayBack[k], hex(C.loss), 0.95, 2);
    });
  }
  /** Where the gas is: a scale from all on the left to all on the right. */
  private drawScale(hx: number, hy: number, share: number): void {
    const pen = this.pen,
      y = -hy - 0.5,
      z = hy,
      X = (q: number): P3 => [hx * (1 - 2 * q), y, z];
    pen.line(X(1), X(0), LINE, 0.9, 1.6);
    for (const q of [1, 0.75, 0.5, 0.25, 0]) {
      const p = X(q);
      pen.line([p[0], y - 0.1, z], [p[0], y + 0.1, z], LINE, 0.9, 1.4);
    }
    if (!this.few && this.span[1] > this.span[0]) pen.line(X(this.span[1]), X(this.span[0]), INK, 1, 7);
    const p = X(share),
      warm = hex(C.hot);
    pen.arrow([p[0], y - 0.75, z], [p[0], y - 0.06, z], warm, 1, 3, 13);
    pen.text('now', `<b>${int(100 * share)} %</b> on the left`, [p[0], y - 0.75, z], 'num', {
      dy: 11,
      align: share > 0.9 ? 'l' : share < 0.1 ? 'r' : 'c',
      dx: share > 0.9 ? -8 : 0,
    });
    if (share < 0.72) pen.text('sl', 'all on the left', X(1), 'dim', { dy: 16, align: 'l' });
    if (share > 0.28) pen.text('sr', 'all on the right', X(0), 'dim', { dy: 16, align: 'r' });
  }
  /** The cells along the box and the number of molecules in each. */
  private drawCells(hx: number, hy: number): void {
    const pen = this.pen,
      w = this.app.world,
      z = hy,
      cw = (2 * hx) / NX,
      y0 = -hy - 1.95,
      top = 1.55,
      k = this.two ? 2 : 1,
      c = Array.from({ length: k }, () => new Float64Array(NX));
    for (let i = 0; i < this.count; i++) {
      const j = Math.min(NX - 1, Math.max(0, Math.floor((w.tp[4 * i] + hx) / cw)));
      c[this.two ? this.side[i] : 0][j]++;
    }
    const f = top / ((this.count / k / NX) * 2.35),
      px = pen.px;
    for (let j = 0; j <= NX; j++) {
      const x = -hx + j * cw;
      if (j && j < NX) {
        pen.line([x, -hy, z], [x, hy, z], LINE, 0.16, 1, pen.lines);
        pen.line([x, -hy, -z], [x, -hy, z], LINE, 0.16, 1, pen.lines);
      }
      pen.line([x, y0, z], [x, y0 - 0.08, z], LINE, 0.8, 1.2);
    }
    pen.line([-hx, y0, z], [hx, y0, z], LINE, 0.9, 1.4);
    c.forEach((q, s) => {
      const col = this.two ? speciesRGB(s ? 'O2' : 'N2') : hex(C.cold);
      for (let j = 0; j < NX; j++) {
        const x = -hx + (j + (this.two ? 0.29 + 0.42 * s : 0.5)) * cw,
          hgt = Math.min(top * 1.1, q[j] * f);
        if (q[j]) pen.line([x, y0, z], [x, y0 + hgt, z], col, 0.95, ((this.two ? 0.36 : 0.74) * cw) / px);
      }
    });
    pen.text('cl', '<b>molecules in each cell</b>', [0, y0, z], '', { dy: 15 });
  }
  /** The sixteen arrangements of four molecules, sorted by the number on the left. */
  private drawWays(dt: number): void {
    const w = this.app.world,
      pen = this.pen,
      P = this.pick;
    if (this.playing && !w.travelling && (P.t += (dt * this.rate) / 45) > 0.62) {
      P.t = 0;
      P.k = Math.floor(Math.random() * 16);
      P.seen[WAYS.findIndex((q) => q.includes(P.k))]++;
    }
    this.wall.visible = false;
    const bw = 1.95,
      bh = 0.92,
      y0 = -3.0;
    let n = 0;
    WAYS.forEach((list, c) => {
      const x = -5.2 + 2.6 * c,
        now = list.includes(P.k);
      list.forEach((k, j) => {
        const y = y0 + j * 1.06 + bh / 2,
          on = k === P.k;
        pen.rect(x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2, 0, on ? INK : LINE, on ? 1 : 0.55, on ? 3 : 1.2);
        pen.line([x, y - bh / 2, 0], [x, y + bh / 2, 0], on ? INK : LINE, on ? 0.9 : 0.4, 1);
        for (let b = 0; b < 4; b++) {
          const l = !!(k & (1 << b));
          w.put(n, x + (l ? -bw / 4 : bw / 4) + (b % 2 ? 0.2 : -0.2), y + (b > 1 ? -0.2 : 0.2), 0, 0.155);
          w.color(
            n++,
            FOUR[b].map((q) => q * (on ? 1 : 0.62)),
          );
        }
      });
      pen.text(
        `w${c}`,
        `<b>${list.length} ${list.length === 1 ? 'way' : 'ways'}</b>`,
        [x, y0 + list.length * 1.06, 0],
        now ? '' : 'dim',
        { dy: -9 },
      );
      pen.text(
        `l${c}`,
        c === 0
          ? 'all left'
          : c === 4
            ? 'all right'
            : this.app.narrow
              ? `${4 - c} and ${c}`
              : c === 2
                ? 'half and half'
                : `${4 - c} left, ${c} right`,
        [x, y0, 0],
        now ? 'b' : '',
        { dy: 15 },
      );
      pen.text(
        `s${c}`,
        this.app.narrow ? `<b>${P.seen[c]}</b> ×` : `seen <b>${P.seen[c]}</b> times`,
        [x, y0, 0],
        'num dim',
        { dy: 33 },
      );
    });
    w.commit(dt, n);
    w.ghost.commit(0);
  }
  private ui(): void {
    const h = this.hs,
      n = h.t.length,
      vH = this.view === 'H';
    if (!n) return;
    const refs = this.marks.map((m) => ({ axis: 'x' as const, at: m.t, label: m.l })),
      eqS = this.equilibriumS();
    const eqH = vH ? this.equilibriumS(true) : 0;
    this.ps.o.y.max = vH ? undefined : Math.max(eqS, this.Smax) + 0.3 * Math.max(0.25, eqS - this.S0);
    this.ps.o.y.min = vH ? eqH - 0.3 * Math.max(0.25, eqS - this.S0) : undefined;
    this.ps.o.title = vH ? 'Boltzmann’s H, from the same cells' : 'Entropy of the coarse-grained state';
    this.ps.el.querySelector('figcaption')!.textContent = this.ps.o.title;
    this.ps.o.y.label = vH ? 'H = Σ p ln p' : 'S / Nk';
    this.ps.set(
      [
        {
          id: 'S',
          name: vH ? 'H' : 'ln W / N',
          mark: 'line',
          color: C.md,
          x: h.t,
          y: vH ? h.H : h.S,
          source: 'live molecular dynamics',
        },
      ],
      [...refs, { axis: 'y', at: vH ? eqH : eqS, label: 'expected in equilibrium' }],
    );
    this.pn.set([{ id: 'L', name: '', mark: 'line', color: C.dsmc, x: h.t, y: h.L }], [{ axis: 'y', at: 0.5 }]);
    const R = this.R;
    R.s.set(
      h.S[n - 1].toFixed(3),
      `${h.S[n - 1] - this.S0 >= 0 ? '+' : '−'}${Math.abs(h.S[n - 1] - this.S0).toFixed(3)} since the start${this.two ? '' : '. With very many molecules it would be ln 2 = 0.693'}`,
    );
    R.f.set(`${int(h.L[n - 1] * this.count)} of ${int(this.count)}`);
    R.c.set(fmt((2 * this.md.collisions) / this.count, 2));
    const e = this.count * Math.log10(2);
    R.p.set(
      this.few ? `1 in ${2 ** this.count}` : `1 in 10${sup(Math.round(e))}`,
      'two to the power of the number of molecules',
    );
    R.k.set(
      `${int(this.looks.all)} of ${int(this.looks.n)} looks`,
      this.looks.n ? 'seen so far' : 'counted once the gas has spread',
    );
    if (this.back) R.e.set(`${(100 * h.L[n - 1]).toFixed(0)} % on the left`, 'on the way back');
    const tot = this.cnt.reduce((a, b) => a + b, 0);
    if (tot > 20) {
      const mu = this.count / 2,
        sg = Math.sqrt(this.count) / 2,
        bw = Math.max(1, Math.round(sg / 3)),
        lo = Math.floor(mu - 5 * sg),
        m = Math.ceil((10 * sg) / bw),
        x = new Float64Array(m),
        y = new Float64Array(m);
      for (let i = 0; i < m; i++) {
        x[i] = lo + (i + 0.5) * bw - 0.5;
        for (let k = 0; k < bw; k++) y[i] += this.cnt[lo + i * bw + k] || 0;
        y[i] /= tot * bw;
      }
      const few = this.few,
        q = few
          ? Float64Array.from({ length: few + 1 }, (_, i) => i)
          : Float64Array.from({ length: 81 }, (_, i) => mu - 5 * sg + (i * 10 * sg) / 80);
      this.pd.set([
        {
          id: 'h',
          name: `${int(tot)} snapshots`,
          mark: 'bars',
          color: 'rgba(238,244,250,.7)',
          x,
          y,
          source: 'live molecular dynamics',
        },
        {
          id: 'b',
          name: 'Binomial law',
          mark: 'line',
          color: C.boltz,
          x: q,
          y: q.map((v) =>
            few
              ? Math.exp(LF(few) - LF(v) - LF(few - v)) / 2 ** few
              : Math.exp((-(v - mu) * (v - mu)) / (2 * sg * sg)) / (sg * Math.sqrt(2 * Math.PI)),
          ),
          source: 'analytical',
        },
      ]);
    }
  }
  /** Mean of ln W/N, or of H, over the occupation numbers of a gas with uniform x and Maxwellian vx. */
  private equilibriumS(H = false): number {
    const p: number[] = [],
      vm = 3.2,
      erf = (x: number) => {
        const t = 1 / (1 + 0.3275911 * Math.abs(x)),
          y =
            1 -
            ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
              t *
              Math.exp(-x * x);
        return x < 0 ? -y : y;
      };
    for (let b = 0; b < NV; b++) {
      const lo = b === 0 ? -9 : (b / NV - 0.5) * 2 * vm,
        hi = b === NV - 1 ? 9 : ((b + 1) / NV - 0.5) * 2 * vm;
      p.push((0.5 * (erf(hi / Math.SQRT2) - erf(lo / Math.SQRT2))) / NX);
    }
    const N = this.two ? this.count / 2 : this.count;
    let S = H ? 0 : LF(N);
    const g = H ? (k: number) => (k > 1 ? k * Math.log(k) : 0) : (k: number) => LF(k);
    for (const q of p) {
      const m = N * q;
      let e = 0,
        w = Math.exp(-m);
      if (m > 60) e = g(Math.round(m)) + (H ? 0.5 : 0);
      else
        for (let k = 0; k < 160; k++) {
          e += w * g(k);
          w *= m / (k + 1);
        }
      S += (H ? 1 : -1) * NX * e;
    }
    return H ? ((this.two ? 2 : 1) * S) / this.count - Math.log(this.count) : S / N;
  }
  region(): Region | null {
    const S = this.S / 2,
      [x, y, z] = this.L;
    return {
      min: [-x * S, -y * S, -z * S],
      max: [x * S, y * S, z * S],
      n: [NX, 1, 1],
      unit: { per: 1 / this.S, name: 'nm' },
      pull: 'Show the cells of the entropy',
    };
  }
  parameters() {
    return {
      molecules: this.count,
      box_nm: this.L.map((q) => q.toFixed(2)).join(' x '),
      temperature_K: this.T,
      two_gases: this.two,
      nudged: this.nudge,
      reversed_at_ps: this.tRev ?? 'no',
      collisions_per_molecule: (2 * this.md.collisions) / this.count,
      cells: `${NX} x ${NV} in (x, vx)`,
    };
  }
}

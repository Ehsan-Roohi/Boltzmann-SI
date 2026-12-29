/** Chapter 8. Gas and surface: what a wall does to the molecules that hit it, seen in space and as velocities. */
import * as THREE from 'three';
import { Chapter, type Topic, type TourStep } from '../app/chapter';
import { INK, LINE, Pen, type P3 } from '../app/pen';
import { C, SPEED, hex } from '../engine/colors';
import { solid } from '../engine/surface';
import { SHARED } from '../engine/cloud';
import {
  button,
  choice,
  colorbar,
  group,
  only,
  para,
  readout,
  select,
  slider,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { Departure } from '../physics/departure';
import { fmt, h, int } from '../ui/dom';
import { tex } from '../ui/tex';
import { Rng } from '../physics/rng';
import { reflect, cllNormalPdf, cllTangentPdf, type GsiKind, type GsiModel } from '../physics/gsi';
import { sampleFluxNormal } from '../physics/maxwell';
import { KB } from '../physics/constants';
import { GASES } from '../physics/gases';

/** stored reflections and height of the box over the wall */
const CAP = 16000,
  H = 4.6;
type Src = 'beam' | 'gas';
/** settings of the wall and of the arriving molecules */
interface Set8 {
  kind: GsiKind;
  al: number;
  an: number;
  st: number;
  src: Src;
  Uw: number;
  Tw: number;
  Tg: number;
  V: number;
  th: number;
  gas: string;
  said: string;
}
const NORMAL: Set8 = {
  kind: 'diffuse',
  al: 0.6,
  an: 0.4,
  st: 0.4,
  src: 'beam',
  Uw: 0,
  Tw: 300,
  Tg: 300,
  V: 900,
  th: 45,
  gas: 'Ar',
  said: '',
};
type Mark = 'angles' | 'lobe' | 'mirror' | 'wins' | 'shift';

/** Chapter 8: what a wall does to the molecules that hit it. */
export class SurfaceChapter extends Chapter {
  readonly id = 'surfaces';
  readonly title = 'Gas and surface';
  readonly short = 'Surfaces';
  readonly blurb =
    'Send molecules against a wall. Does it act as a mirror, does it forget them, or something in between?';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 15.8, h: 9.4, dist: 24 };
  /** middle and half width of the wall, and middle of the picture of velocities; a hidden one is far away */
  private px = -4.1;
  private hw = 3.1;
  private vx = 4;
  private look: 'left' | 'right' | 'both' = 'both';
  topics: Topic[] = [
    {
      id: 'wall',
      name: 'Reflection',
      title: 'What does a wall do to a molecule?',
      steps: [
        {
          title: 'A perfect mirror',
          say: 'A beam of argon atoms comes in from above and hits a wall. The simplest wall would be a mirror. Each atom leaves at the angle at which it came, and with the same speed. Only its motion towards the wall is turned round. Such a wall pushes the gas back, but it never slows it down along the wall.',
          more: '**Specular** reflection: $v_n\\to-v_n$ and $v_t\\to v_t$, with $n$ for the direction away from the wall and $t$ along it.',
          do: () => this.ask({ kind: 'specular' }, ['angles'], 'left'),
        },
        {
          title: 'A real wall makes them forget',
          say: 'Seen by a molecule, most walls are rough and never at rest. The atom is caught for a moment, takes up the temperature of the wall and leaves in a direction of its own. It has forgotten where it came from and how fast it was. The colour shows the speed, from [[#45bfe6|blue]] for slow over [[#f4f1e8|white]] to [[#f0602a|red]] for very fast.',
          more: '**Diffuse** reflection: the outgoing velocity follows the flux-weighted Maxwell distribution at the wall temperature. The stay at the surface is not shown, only its result.',
          do: () => this.ask({}, [], 'left'),
        },
        {
          title: 'Which directions are likely?',
          say: 'Each reflection adds one count to a 10° sector. The dashed line is the wall normal. Follow a blue ray from the impact point: the farther the white outline reaches, the more often atoms leave in that direction. The yellow circle predicts the pattern. Reset the counts and watch the uneven white outline settle towards it. Change the incoming angle and repeat.',
          more: 'For a stationary diffuse wall the probability per unit solid angle is $dP/d\\Omega=\\cos\\theta/\\pi$, measured from the normal. We project every velocity onto the incidence plane. Its signed angle has density $p(q)=\\cos(q)/2$ on $[-\\pi/2,\\pi/2]$. Counting full 3D rings instead gives $p(\\theta)=\\sin(2\\theta)$.',
          do: () => this.ask({}, ['lobe'], 'left'),
        },
        {
          title: 'Maxwell: two ways to bounce',
          say: 'Look for a narrow reflected beam inside a broad spray. At each impact the Maxwell model makes a random choice. Here 60% of atoms on average leave with a new velocity set by the wall. The other 40% bounce like light from a mirror. Move the diffuse fraction from zero to one and watch the sharp beam disappear.',
          more: 'Maxwell combines two scattering kernels: $K=(1-\\alpha)K_s+\\alpha K_d$. The diffuse fraction $\\alpha$ is a probability per impact, not a fraction of speed lost by each atom. For a stationary wall the mean outgoing tangential velocity is $(1-\\alpha)v_{t,i}$.',
          do: () => this.ask({ kind: 'maxwell', al: 0.6 }, [], 'left'),
        },
        {
          title: 'CLL: two components of motion',
          say: 'The Cercignani–Lampis–Lord model spreads the reflected beam into a cloud. Instead of choosing between two types of bounce, it samples each outgoing velocity using the incoming one. Change normal energy accommodation to vary motion away from the wall. Then change tangential momentum accommodation and watch the cloud shift along the wall.',
          more: 'Relative to the wall, $\\langle v_{t,r}\\rangle=(1-\\sigma_t)v_{t,i}$ and $\\langle v_{n,r}^2\\rangle=(1-\\alpha_n)v_{n,i}^2+2\\alpha_n k_B T_w/m$. The pair $(\\alpha_n,\\sigma_t)=(0,0)$ gives specular reflection and $(1,1)$ gives fully diffuse reflection.',
          do: () => this.ask({ kind: 'cll', an: 0.4, st: 0.4 }, [], 'left'),
        },
      ],
    },
    {
      id: 'map',
      name: 'Velocities',
      title: 'The same as a picture of velocities',
      steps: [
        {
          title: 'How to read it',
          say: 'The second picture shows no places, only velocities. Each dot is one atom. Above the line it flies away from the wall, below the line towards it, and the farther from the centre, the faster. All atoms of the beam arrive with the same velocity: the white point below the line. From a mirror they all leave with one velocity too: the point above it.',
          more: 'The axes are the velocity along the wall, $v_t$, and away from the wall, $v_n$. The third axis is the other direction along the wall.',
          do: () => this.ask({ kind: 'specular' }, ['mirror'], 'both'),
        },
        {
          title: 'The cloud belongs to the wall',
          say: 'A real wall sends the atoms off with all kinds of velocities. They fill the upper half of a round cloud. The cloud knows nothing of the white point, the beam. It depends only on the temperature of the wall. The wall now becomes hot and cold in turns, and the cloud grows and shrinks with it.',
          more: 'The density of the dots is the flux that leaves a gas in equilibrium with the wall, proportional to $v_n\\,e^{-mv^2/2kT_w}$ for $v_n>0$.',
          do: () =>
            this.ask({}, ['mirror'], 'both', [
              { Tw: 300, said: 'Wall at 300 K' },
              { Tw: 1000, said: 'Wall at 1000 K' },
            ]),
        },
      ],
    },
    {
      id: 'between',
      name: 'Accommodation',
      title: 'Between mirror and forgetting',
      steps: [
        {
          title: 'Maxwell’s mixture',
          say: 'No real wall is a perfect mirror, and not every wall makes the molecules forget everything. In 1879 Maxwell proposed a mixture. Some atoms are reflected as from a mirror, all others forget everything. In the picture of velocities you see both: a cloud, and many dots on a single point. Here 60 percent belong to the cloud.',
          more: 'The share of the diffuse reflections is the **accommodation coefficient** $\\alpha$.',
          do: () => this.ask({ kind: 'maxwell', al: 0.6 }, ['mirror'], 'right'),
        },
        {
          title: 'Every molecule remembers a little',
          say: 'A smoother model comes from Cercignani, Lampis and Lord. Here every atom keeps a part of its old velocity. There is only one cloud, and it leans towards the mirror point. Experiments with molecular beams look more like this than like Maxwell’s mixture.',
          more: 'The **CLL** model has two numbers: one for the energy of the motion away from the wall, $\\alpha_n$, and one for the momentum along it, $\\sigma_t$.',
          deep: 'The kernel obeys reciprocity, so a gas in equilibrium with the wall stays in equilibrium. Lord’s algorithm samples it exactly. The curves in the plots are its analytic densities.',
          do: () => this.ask({ kind: 'cll' }, ['mirror'], 'right'),
        },
        {
          title: 'How far does the wall get its way?',
          say: 'The scale below the cloud shows the mean velocity along the wall. At its right end the atoms fly on as fast as they came, as from a mirror. At its left end they have taken over the velocity of the wall, which is at rest. The pointer shows where they really are. The share of the way that they have gone is the **accommodation**.',
          more: '$$\\alpha_\\varphi=\\frac{\\varphi_i-\\varphi_r}{\\varphi_i-\\varphi_w}$$ compares any quantity $\\varphi$ of the arriving, the reflected and the wall’s own molecules. The table gives it for energy and momentum, measured from the dots.',
          do: () =>
            this.ask(
              { kind: 'maxwell' },
              ['mirror', 'wins'],
              'right',
              [0, 0.25, 0.5, 0.75, 1].map((al) => ({ al })),
            ),
        },
        {
          title: 'What was measured',
          say: 'And real surfaces? On ordinary metals and silicon, argon gives up about 95 percent of the difference in energy, nitrogen 85, but helium only 45. Helium is light. It bounces off the heavy atoms of the wall like a table tennis ball off a bowling ball and hands over little energy. The scene shows the three gases in turn.',
          more: 'Thermal accommodation, measured by Trott and co-workers (2011) on untreated metals and silicon. Here the values are used as the diffuse share of Maxwell’s model.',
          do: () =>
            this.ask({ kind: 'maxwell' }, ['mirror', 'wins'], 'right', [
              { gas: 'Ar', al: 0.95, said: 'Argon: 95 %' },
              { gas: 'N2', al: 0.85, said: 'Nitrogen: 85 %' },
              { gas: 'He', al: 0.45, said: 'Helium: 45 %' },
            ]),
        },
      ],
    },
    {
      id: 'friction',
      name: 'Friction, heat',
      title: 'Friction, one molecule at a time',
      steps: [
        {
          title: 'A moving wall drags the gas along',
          say: 'Now a gas at rest lies over a wall that moves to the right. The molecules that arrive come from all sides, and their cloud below the line lies in the middle. Those that leave have taken over the motion of the wall: the cloud above the line is shifted to the right. Each of them has taken some momentum from the wall. This is **friction**.',
          more: 'The momentum that one molecule takes along is $m\\,U_w$ on average, for complete accommodation. Multiply by the number that hit the wall per second, and you have the friction force.',
          do: () => this.ask({ src: 'gas', Uw: 300 }, ['shift'], 'both'),
        },
        {
          title: 'A mirror knows no friction',
          say: 'The same gas and the same moving wall, but now the wall is a perfect mirror. The upper cloud is not shifted. No molecule takes anything of the wall’s motion with it, and the wall slides along without any resistance. There is friction between a gas and a wall only because the molecules forget.',
          more: 'The mirror still feels the full pressure. Pressure needs only that the molecules are turned back.',
          do: () => this.ask({ kind: 'specular', src: 'gas', Uw: 300 }, ['shift'], 'both'),
        },
        {
          title: 'A hot wall heats the gas',
          say: 'Here the wall is at rest but much hotter than the gas. The molecules arrive slowly, in [[#45bfe6|blue]], and leave fast, in [[#ffb23e|amber]]. The upper cloud is much wider than the lower one. Each molecule carries a little energy away from the wall. This is how heat passes from a wall into a gas. With a mirror it would not work either.',
          more: 'The mean energy that is carried to or from a wall is $2kT$ per molecule, not $\\tfrac32kT$, because fast molecules hit the wall more often.',
          do: () => this.ask({ src: 'gas', Tw: 1000 }, [], 'both'),
        },
      ],
    },
  ];
  private kind: GsiKind = 'diffuse';
  private al = 0.6;
  private an = 0.4;
  private st = 0.4;
  private Tw = 300;
  private Tg = 300;
  private Uw = 0;
  private src: Src = 'beam';
  private V = 900;
  private th = 45;
  private gas = GASES.Ar;
  private playing = true;
  private rate = 1;
  private rng = new Rng(31);
  /** incident and reflected velocity (m/s) of stored events: n, t1, t2, n', t1', t2' */
  private ev = new Float32Array(CAP * 6);
  private n = 0;
  private h = 0;
  private fly: { v: number[]; w: number[]; t: number; x: number; z: number; tag: number }[] = [];
  private due = 0;
  private sum = new Float64Array(8);
  private R: Record<string, Readout> = {};
  private pt!: Plot;
  private pn!: Plot;
  private pa!: Plot;
  private tUI = 0;
  private sl: Record<string, Control> = {};
  private pen!: Pen;
  private marks: Mark[] = [];
  /** settings that follow each other until the reader takes over */
  private cycle: Partial<Set8>[] | null = null;
  private turn = { k: 0, t: 0 };
  private said = '';
  /** share of the molecules that leave in each direction of the plane, per radian */
  private sampleLimit = 1000000;
  private readonly departure = new Departure();
  private counter!: HTMLElement;
  private stats!: HTMLElement;
  private cells: HTMLElement[] = [];
  private get sampling() {
    return this.marks.includes('lobe') && this.kind === 'diffuse' && !this.Uw && this.src === 'beam';
  }
  private plate!: THREE.Mesh;
  private shift = 0;
  private preset!: { set: (v: string, s?: boolean) => void };

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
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
  };
  tour: TourStep[] = [
    {
      say: 'A beam of argon meets a perfect mirror. Every atom leaves at the angle at which it came, and with the same speed.',
      do: () => this.app.openTopic('wall', 0),
    },
    {
      say: 'A real wall makes the atoms forget. They leave with the temperature of the wall, in directions of their own. The curve counts them. It does not depend on the beam.',
      do: () => this.app.openTopic('wall', 2),
    },
    {
      say: 'The same as velocities. Maxwell’s compromise is part mirror, part forgetting: a sharp point and a cloud, side by side.',
      do: () => this.app.openTopic('between', 0),
    },
    {
      say: 'In the model of Cercignani, Lampis and Lord every molecule keeps a part of its velocity. There is one smooth cloud.',
      do: () => this.app.openTopic('between', 1),
    },
    {
      say: 'A gas at rest in front of a moving wall. The molecules that leave carry a share of the wall’s velocity with them. That is friction, seen one molecule at a time.',
      do: () => this.app.openTopic('friction', 0),
    },
  ];
  /** Prepare one of the prepared experiments and look at the part that matters. */
  private ask(o: Partial<Set8>, marks: Mark[], look: 'left' | 'right' | 'both', cycle?: Partial<Set8>[]): void {
    this.marks = marks;
    this.cycle = null;
    this.set({ ...NORMAL, ...o, ...cycle?.[0] });
    this.cycle = cycle ?? null;
    this.turn = { k: 0, t: 0 };
    this.playing = true;
    // a phone shows one picture at a time
    this.look = this.app.narrow && look === 'both' ? 'right' : look;
    const both = this.look === 'both';
    this.px = both ? -4.1 : 0;
    this.vx = both ? 4 : 0;
    this.hw = both ? 3.1 : 4.3;
    this.plate.visible = this.look !== 'right';
    this.plate.position.x = this.px;
    this.plate.scale.x = this.hw / 4.3;
    this.fly = [];
    const wins = marks.includes('wins');
    [this.frame3.w, this.frame3.h] = both ? [15.8, 9.4] : [this.look === 'left' ? 12 : 10.4, wins ? 11 : 9.6];
    this.app.stage.rig.flyTo({ target: [both ? 0.2 : 0, wins ? -0.4 : 0.2, 0], yaw: 0, pitch: 0.14, dist: 24 }, 1.2);
    this.app.world.depart(0.8);
  }
  private set(o: Partial<Set8>): void {
    const { gas, said, ...rest } = o;
    Object.assign(this, rest);
    if (gas) this.gas = GASES[gas];
    this.said = said ?? '';
    this.preset?.set('', true);
    this.syncAll();
    this.app.setBadge(this.mkBadge());
  }

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    this.pen = new Pen(this.app);
    r.min = 6;
    r.max = 60;
    SHARED.uFog0.value = 28;
    this.plate = solid(new THREE.BoxGeometry(8.6, 0.3, 5.6), '#8ea6c0');
    this.plate.position.set(this.px, -2.45, 0);
    root.add(this.plate);
    // the reader has changed something: leave the prepared series
    const upd = () => {
      this.cycle = null;
      this.said = '';
      this.clear();
    };
    const S = (k: string, o: Parameters<typeof slider>[0]) => (this.sl[k] = slider(o));
    const km = choice<GsiKind>({
      label: 'Reflection',
      options: [
        { id: 'specular', label: 'Specular' },
        { id: 'diffuse', label: 'Diffuse' },
        { id: 'maxwell', label: 'Maxwell' },
        { id: 'cll', label: 'CLL' },
      ],
      value: this.kind,
      on: (v) => {
        this.kind = v;
        this.show();
        upd();
      },
    });
    this.ck = km;
    const cs = choice<Src>({
      label: 'Arriving molecules',
      options: [
        { id: 'beam', label: 'A beam' },
        { id: 'gas', label: 'A gas' },
      ],
      value: this.src,
      on: (v) => {
        this.src = v;
        this.show();
        upd();
      },
    });
    this.cs = cs;
    S('al', {
      label: 'Diffuse share',
      sym: '\\alpha',
      min: 0,
      max: 1,
      value: this.al,
      step: 0.01,
      on: (v) => {
        this.al = v;
        upd();
      },
    });
    S('an', {
      label: 'Normal energy',
      sym: '\\alpha_n',
      min: 0,
      max: 1,
      value: this.an,
      step: 0.01,
      on: (v) => {
        this.an = v;
        upd();
      },
    });
    S('st', {
      label: 'Tangential momentum',
      sym: '\\sigma_t',
      min: 0,
      max: 1,
      value: this.st,
      step: 0.01,
      on: (v) => {
        this.st = v;
        upd();
      },
    });
    S('Tw', {
      label: 'Wall temperature',
      sym: 'T_w',
      min: 50,
      max: 1500,
      value: this.Tw,
      step: 10,
      unit: 'K',
      on: (v) => {
        this.Tw = v;
        upd();
      },
    });
    S('Uw', {
      label: 'Wall velocity',
      sym: 'U_w',
      min: -600,
      max: 600,
      value: this.Uw,
      step: 10,
      unit: 'm/s',
      on: (v) => {
        this.Uw = v;
        upd();
      },
    });
    S('V', {
      label: 'Speed of the beam',
      sym: 'V',
      min: 100,
      max: 3000,
      value: this.V,
      step: 10,
      unit: 'm/s',
      on: (v) => {
        this.V = v;
        upd();
      },
    });
    S('th', {
      label: 'Angle from the normal',
      sym: '\\theta_i',
      min: 0,
      max: 80,
      value: this.th,
      step: 1,
      format: (v) => `${Math.round(v)}°`,
      on: (v) => {
        this.th = v;
        upd();
      },
    });
    S('Tg', {
      label: 'Gas temperature',
      sym: 'T_g',
      min: 50,
      max: 1500,
      value: this.Tg,
      step: 10,
      unit: 'K',
      on: (v) => {
        this.Tg = v;
        upd();
      },
    });
    this.preset = select({
      label: 'Measured surface',
      options: [
        { id: '', label: 'Own values' },
        { id: 'Ar', label: 'Argon, 0.95' },
        { id: 'N2', label: 'Nitrogen, 0.85' },
        { id: 'He', label: 'Helium, 0.45' },
      ],
      value: '',
      on: (v) => {
        if (!v) return;
        this.cycle = null;
        this.set({ gas: v, kind: 'maxwell', al: v === 'Ar' ? 0.95 : v === 'N2' ? 0.85 : 0.45 });
        this.preset.set(v, true);
      },
    });
    this.R = {
      E: readout('Energy', '', { sym: '\\alpha_E' }),
      n: readout('Normal momentum', '', { sym: '\\alpha_{p}' }),
      t: readout('Tangential momentum', '', { sym: '\\sigma_t' }),
      p: readout('Pressure, compared with a mirror'),
      N: readout('Molecules counted'),
    };
    this.pt = new Plot({
      title: 'Velocity along the wall',
      x: { label: 'Tangential velocity (m/s)' },
      y: { label: 'Probability per km/s', min: 0 },
      height: 150,
    });
    this.pn = new Plot({
      title: 'Velocity away from the wall',
      x: { label: 'Normal velocity (m/s)' },
      y: { label: 'Probability per km/s', min: 0 },
      height: 150,
    });
    this.pa = new Plot({
      title: 'Direction of departure',
      x: { label: 'Angle in the plane of incidence (degrees)', min: -90, max: 90 },
      y: { label: 'Probability per radian', min: 0 },
      height: 150,
    });
    this.plots.push(this.pt, this.pn, this.pa);
    this.counter = h('strong', { class: 'departure-count' });
    const target = select({
      label: 'Sample limit',
      value: String(this.sampleLimit),
      options: [100, 1000, 10000, 100000, 1000000].map((n) => ({ id: String(n), label: n.toLocaleString('en-US') })),
      on: (v) => {
        this.sampleLimit = Number(v);
        this.clear();
      },
    });
    this.cells = Array.from(this.departure.bins, () => h('b'));
    this.stats = h(
      'div',
      { class: 'departure' },
      this.counter,
      h('p', {}, 'White: measured directions · ', h('span', {}, 'Yellow: cosine law')),
      target.el,
      button('Reset Statistics', () => this.clear()),
      h(
        'details',
        {},
        h('summary', {}, 'Counts by projected angle'),
        h(
          'div',
          { class: 'angle-counts' },
          this.cells.map((cell, i) => h('div', {}, 10 * i - 90 + '° to ' + (10 * i - 80) + '°', cell)),
        ),
      ),
      h(
        'small',
        {},
        'Only a few sampled paths are animated. Changing settings starts a new count. The paths continue after the count stops.',
      ),
    );
    panel.append(
      this.stats,
      only('wall', group(null, this.pa.el)),
      only('map between friction', group(null, this.pt.el, this.pn.el)),
      only(
        'between friction',
        group('Accommodation, measured', this.R.t.el, this.R.E.el, this.R.n.el, this.R.p.el, this.R.N.el),
      ),
      group(null, km.el, this.sl.al.el, this.sl.an.el, this.sl.st.el, this.sl.Tw.el, this.sl.Uw.el),
      group(null, cs.el, this.sl.V.el, this.sl.th.el, this.sl.Tg.el),
      only(
        'between',
        group(
          null,
          (this.preset as unknown as { el: HTMLElement }).el,
          para(
            'Thermal accommodation near 0.95, 0.85 and 0.45 was measured for argon, nitrogen and helium on untreated metals and silicon (Trott and co-workers, 2011). Here it is used as the diffuse share of Maxwell’s model.',
            'hint',
          ),
        ),
      ),
      group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean at the wall’s T' },
            { p: 1, t: '2.4 ×' },
          ],
          'Speed',
        ),
      ),
    );
    this.show();
    this.clear();
    this.badge = this.mkBadge();
  }
  private ck!: { set: (v: GsiKind, s?: boolean) => void };
  private cs!: { set: (v: Src, s?: boolean) => void };
  private mkBadge() {
    return {
      kind: 'illustration' as const,
      text: `**Each sphere is one ${this.gas.name.toLowerCase()} molecule** reflected by a statistical wall model. The atoms of the wall are not simulated, so no trajectory inside the surface is shown.`,
    };
  }
  exit(): void {
    this.pen.clear();
    this.cycle = null;
    this.fly = [];
  }
  reset(): void {
    this.clear();
    this.playing = true;
  }
  private syncAll(): void {
    for (const k of Object.keys(this.sl)) this.sl[k].set((this as unknown as Record<string, number>)[k], true);
    this.ck.set(this.kind, true);
    this.cs.set(this.src, true);
    this.show();
    this.clear();
  }
  private show(): void {
    const v = (k: string, b: boolean) => {
      this.sl[k].el.style.display = b ? '' : 'none';
    };
    v('al', this.kind === 'maxwell');
    v('an', this.kind === 'cll');
    v('st', this.kind === 'cll');
    v('V', this.src === 'beam');
    v('th', this.src === 'beam');
    v('Tg', this.src === 'gas');
  }
  private clear(): void {
    this.n = this.h = 0;
    this.sum.fill(0);
    this.fly = [];
    this.plotted = 0;
    this.lastCount = -1;
    this.departure.reset();
    this.departure.limit = this.sampling ? this.sampleLimit : Number.MAX_SAFE_INTEGER;
    this.stats.hidden = !this.sampling;
    this.refreshCounts();
    this.pa.set([], []);
    this.tUI = 0;
    // the wall shows its temperature
    const t = Math.max(0, Math.min(1, (this.Tw - 300) / 900));
    (this.plate?.material as THREE.RawShaderMaterial | undefined)?.uniforms.uC.value
      .set('#8ea6c0')
      .lerp(new THREE.Color('#d9824a'), t);
  }
  private plotted = 0;
  private lastCount = -1;
  private refreshCounts() {
    const a = this.departure;
    if (!this.sampling || this.lastCount === a.count) return;
    this.lastCount = a.count;
    this.counter.textContent =
      a.count.toLocaleString('en-US') + ' / ' + a.limit.toLocaleString('en-US') + ' reflections';
    this.cells.forEach((cell, i) => (cell.textContent = a.bins[i].toLocaleString('en-US')));
  }
  private get model(): GsiModel {
    return { kind: this.kind, alpha: this.al, alphaN: this.an, sigmaT: this.st };
  }
  private event(): { v: number[]; w: number[] } {
    const s = Math.sqrt((KB * this.Tw) / this.gas.m),
      g = Math.sqrt((KB * this.Tg) / this.gas.m),
      a = (this.th * Math.PI) / 180,
      r = this.rng,
      v =
        this.src === 'beam'
          ? [-this.V * Math.cos(a), this.V * Math.sin(a), 0]
          : [-sampleFluxNormal(r, g), g * r.normal(), g * r.normal()],
      w = [v[0], v[1] - this.Uw, v[2]];
    reflect(this.model, r, w, s);
    w[1] += this.Uw;
    this.departure.add(w[0], w[1]);
    const k = 6 * this.h,
      S = this.sum;
    for (let i = 0; i < 3; i++) {
      this.ev[k + i] = v[i];
      this.ev[k + 3 + i] = w[i];
    }
    this.h = (this.h + 1) % CAP;
    this.n = Math.min(CAP, this.n + 1);
    S[0]++;
    S[1] -= v[0];
    S[2] += w[0];
    S[3] += v[1];
    S[4] += w[1];
    const E = (q: number[]) => q[0] ** 2 + (q[1] - this.Uw) ** 2 + q[2] ** 2;
    S[5] += E(v);
    S[6] += E(w);
    return { v, w };
  }

  frame(dt: number): void {
    const w = this.app.world,
      y0 = -2.3,
      scale = 3.1 / 1000,
      slow = this.src === 'beam' ? this.V : Math.sqrt((8 * KB * this.Tg) / Math.PI / this.gas.m),
      u = 5.2 / Math.max(400, slow); // scene units per (m/s) per second, so that a crossing stays comfortable to watch
    if (this.cycle && this.playing && (this.turn.t += dt) > 5) {
      this.turn = { k: this.turn.k + 1, t: 0 };
      const q = this.cycle;
      this.set(q[this.turn.k % q.length]);
    }
    if (this.playing) {
      if (this.sampling) {
        // Grow the batch gradually so early fluctuations remain visible.
        const a = this.departure;
        const batch = Math.min(a.limit - a.count, 5000, Math.ceil(dt * this.rate * (50 + a.count * 0.7)));
        for (let i = 0; i < batch; i++) this.event();
      } else {
        for (let i = 0; i < 110 && this.n < CAP; i++) this.event();
      }
      this.due += dt * 34 * this.rate;
      while (this.due > 1) {
        this.due--;
        const e = this.event(),
          t = Math.min(1.6, (H * 1.05) / (-e.v[0] * u)),
          spread = this.src === 'beam' ? 0.4 : 0.85 * this.hw;
        this.fly.push({
          ...e,
          t: -t,
          x: this.px + (this.rng.next() - 0.5) * 2 * spread,
          z: (this.rng.next() - 0.5) * 2 * Math.min(2, spread),
          tag: this.rng.next(),
        });
      }
      const d = dt * this.rate;
      for (const q of this.fly) q.t += d;
      this.fly = this.fly.filter(
        (q) =>
          q.t < 0 ||
          (q.w[0] * u * q.t < H &&
            Math.abs(q.x + q.w[1] * u * q.t - this.px) < this.hw + 1.6 &&
            Math.abs(q.z + q.w[2] * u * q.t) < 3.4 &&
            q.t < 5),
      );
      this.shift += d * this.Uw * u;
    }
    this.pen.begin();
    let n = 0;
    const cb = Math.sqrt((8 * KB * this.Tw) / Math.PI / this.gas.m);
    const wall = this.look !== 'right',
      map = this.look !== 'left',
      far = this.look === 'both' ? this.hw + 0.25 : this.src === 'beam' ? this.hw + 1.6 : this.hw + 0.3;
    for (const q of wall ? this.fly : []) {
      const v = q.t < 0 ? q.v : q.w,
        X = q.x + v[1] * u * q.t,
        Y = y0 + 0.09 + v[0] * u * q.t,
        Z = q.z + v[2] * u * q.t;
      if (Math.abs(X - this.px) > far || Y > y0 + H + 0.4 || Math.abs(Z) > 3.4) continue;
      w.put(n, X, Y, Z, 0.085);
      const sp = Math.hypot(v[0], v[1], v[2]) / cb;
      SPEED.put(sp, w.tc, 4 * n);
      w.tc[4 * n + 3] = 1;
      const c = w.tc.subarray(4 * n, 4 * n + 3);
      n++;
      if (q.t > 0) w.lines.add(q.x, y0 + 0.09, q.z, X, Y, Z, [c[0], c[1], c[2]], 0.12, 0.7, 1.5);
      else {
        const L = 0.09;
        w.lines.add(X - v[1] * u * L, Y - v[0] * u * L, Z - v[2] * u * L, X, Y, Z, [c[0], c[1], c[2]], 0, 0.7, 1.4);
      }
    }
    const m = map ? Math.min(this.n, 4500) : 0;
    for (let i = 0; i < m; i++) {
      const k = 6 * ((this.h - 1 - i + 2 * CAP) % CAP),
        e = this.ev;
      for (const o of this.src === 'gas' ? [0, 3] : [3]) {
        w.put(n, this.vx + e[k + o + 1] * scale, e[k + o] * scale, e[k + o + 2] * scale, 0.04);
        SPEED.put(Math.hypot(e[k + o], e[k + o + 1], e[k + o + 2]) / cb, w.tc, 4 * n);
        w.tc[4 * n + 3] = o === 0 ? 0.55 : 1;
        n++;
      }
    }
    if (this.src === 'beam' && map) {
      const a = (this.th * Math.PI) / 180,
        x = this.vx + this.V * Math.sin(a) * scale,
        y = this.V * Math.cos(a) * scale;
      w.put(n, x, -y, 0, 0.13);
      w.color(n++, hex(C.ink), 1);
      if (this.kind === 'specular' || (this.kind === 'maxwell' && this.al < 0.995)) {
        // all reflections of a mirror fall on one point
        w.put(n, x, y, 0, 0.13);
        SPEED.put(this.V / cb, w.tc, 4 * n);
        w.tc[4 * n++ + 3] = 1;
      }
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    if (this.said) this.pen.text('said', `<b>${this.said}</b>`, [this.look === 'both' ? 0 : this.vx, 4.95, 0], 'big');
    if (wall) this.drawWall(y0);
    if (map) this.drawMap(scale);
    this.pen.end();
    this.tUI += dt;
    if (this.sampling) this.refreshCounts();
    if (
      this.tUI > 0.2 ||
      (this.sampling && this.departure.count === this.departure.limit && this.plotted !== this.departure.count)
    ) {
      this.tUI = 0;
      this.ui();
    }
  }
  /** Left: the wall, the direction of the beam, and how many leave in which direction. */
  private drawWall(y0: number): void {
    const pen = this.pen,
      w = this.app.world,
      warm = hex(C.hot),
      nar = this.app.narrow,
      has = (m: Mark) => this.marks.includes(m);
    const hw = this.hw,
      nl = Math.round(hw * 2.1);
    for (let i = 0; i < nl; i++) {
      let f = i / nl + this.shift / (2 * hw);
      f -= Math.floor(f);
      const x = this.px - hw + 2 * hw * f;
      w.lines.add(x, y0 + 0.012, -2.8, x, y0 + 0.012, 2.8, INK, 0.4, 0.4, 1.3);
      w.lines.add(x, y0, 2.805, x, y0 - 0.3, 2.805, INK, 0.55, 0.55, 1.3);
    }
    if (this.look === 'both') pen.text('t1', '<b>In space</b>', [this.px, 4.35, 0], '');
    if (this.Uw) {
      const d = Math.sign(this.Uw);
      pen.arrow([this.px - 1.4 * d, y0 - 0.62, 2.9], [this.px + 1.6 * d, y0 - 0.62, 2.9], warm, 1, 3.6, 15);
      pen.text('uw', `the wall moves, <b>${int(Math.abs(this.Uw))} m/s</b>`, [this.px, y0 - 0.62, 2.9], 'num', {
        dy: 17,
      });
    } else pen.text('tw', `wall at <b>${int(this.Tw)} K</b>`, [this.px, y0 - 0.45, 2.9], 'num', { dy: 14 });
    if (this.src !== 'beam') return;
    const a = (this.th * Math.PI) / 180,
      O: P3 = [this.px, y0 + 0.02, 0],
      dir = (q: number, r: number): P3 => [this.px + r * Math.sin(q), y0 + 0.02 + r * Math.cos(q), 0];
    pen.dash(O, dir(0, 4.4), LINE, 0.8, 1.2);
    // the beam comes in from the left, along the direction -a as seen from the spot
    const rb = this.look === 'both' ? 4.1 : 5.6;
    pen.arrow(dir(-a, rb), dir(-a, rb - 1.5), INK, 1, 3, 14);
    pen.text('in', `arriving<br><b>${int(this.V)} m/s</b>`, dir(-a, rb), 'num', {
      dy: this.th > 55 ? -20 : -8,
      dx: nar ? 4 : -30,
      align: nar ? 'l' : 'c',
    });
    if (has('angles')) {
      const arc = (p: number, q: number, r: number): P3[] =>
        Array.from({ length: 21 }, (_, i) => dir(p + ((q - p) * i) / 20, r));
      pen.path(arc(-a, 0, 2.0), INK, 1, 2);
      pen.path(arc(0, a, 2.0), INK, 1, 2);
      pen.text('a1', `${Math.round(this.th)}°`, dir(-a / 2, 2.4), 'num');
      pen.text('a2', `${Math.round(this.th)}°`, dir(a / 2, 2.4), 'num');
      pen.arrow(dir(a, 4.1), dir(a, 5.6), INK, 1, 3, 14);
      pen.text('out', `leaving<br><b>${int(this.V)} m/s</b>`, dir(a, 5.6), 'num', { dy: -8, dx: nar ? -30 : 26 });
    }
    if (this.sampling) {
      const a = this.departure,
        density = a.density(),
        scale = Math.min(6.6, 5 / Math.max(0.5, ...density)),
        p: P3[] = [O];
      for (let i = 0; i < density.length; i++) {
        const q = (i + 0.5) * a.width - Math.PI / 2;
        const tip = dir(q, scale * density[i]);
        pen.path([O, tip], hex('#61c9f8'), 0.65, 1.3);
        p.push(tip);
      }
      p.push(O);
      if (a.count > 0) pen.path(p, INK, 1, 2.8);
      pen.path(
        Array.from({ length: 16 }, (_, i) => dir((i * Math.PI) / 60, 1.15)),
        hex('#61c9f8'),
        1,
        2,
      );
      pen.text('theta', '45°', dir(Math.PI / 8, 1.55), 'num');
      const c: P3[] = [];
      for (let i = 0; i <= 60; i++) {
        const q = (i / 60 - 0.5) * Math.PI;
        c.push(dir(q, 0.5 * scale * Math.cos(q)));
      }
      pen.path(c, hex(C.boltz), 0.95, 1.8);
      pen.text('lob', `measured<br><b>${a.count.toLocaleString('en-US')}</b>`, dir(0.72, 3.1), '', {
        align: 'l',
        dx: 8,
      });
      pen.text('cos', 'cosine law', dir(-1.12, 3.0), 'warm', { align: 'r', dx: -8, dy: 6 });
    }
  }
  /** Right: velocities, with the beam, the mirror point and the mean of those that leave. */
  private drawMap(f: number): void {
    const pen = this.pen,
      L = 3.5,
      has = (m: Mark) => this.marks.includes(m),
      S = this.sum,
      N = S[0],
      beam = this.src === 'beam',
      a = (this.th * Math.PI) / 180,
      vt = beam ? this.V * Math.sin(a) : 0,
      vn = beam ? this.V * Math.cos(a) : 0;
    if (this.look === 'both') pen.text('t2', '<b>Velocities</b>', [this.vx, 4.35, 0], '');
    // the plane between coming and going
    for (const [p, q] of [
      [
        [this.vx - L, 0, -3.2],
        [this.vx + L, 0, -3.2],
      ],
      [
        [this.vx + L, 0, -3.2],
        [this.vx + L, 0, 3.2],
      ],
      [
        [this.vx + L, 0, 3.2],
        [this.vx - L, 0, 3.2],
      ],
      [
        [this.vx - L, 0, 3.2],
        [this.vx - L, 0, -3.2],
      ],
    ] as [P3, P3][])
      pen.line(p, q, LINE, 0.4, 1.1, pen.lines);
    pen.arrow([this.vx - L, 0, 0], [this.vx + L, 0, 0], INK, 0.75, 1.5, 10, pen.lines);
    pen.arrow([this.vx, -3.1, 0], [this.vx, 3.4, 0], INK, 0.75, 1.5, 10, pen.lines);
    pen.text('up', 'away from the wall', [this.vx, 3.4, 0], 'ax', { dy: -11 });
    pen.text('dn', 'towards the wall', [this.vx, -3.1, 0], 'ax', { dy: 12 });
    pen.text('rt', 'along the<br>wall', [this.vx + L, 0, 0], 'ax', { dy: 24, align: 'r', dx: 8 });
    if (beam) {
      pen.text('ar', '<b>the beam arrives</b>', [this.vx + vt * f, -vn * f, 0], '', { dy: 18 });
      if (has('mirror')) {
        pen.ring([this.vx + vt * f, vn * f, 0], 0.2, INK, 1, 2.2);
        pen.text('mi', 'as from a mirror', [this.vx + vt * f, vn * f, 0], '', { dy: -20 });
      }
    }
    if (N < 30) return;
    if (has('wins') && beam) {
      // from the velocity of the wall to that of a mirror reflection
      const y = -4.1,
        x0 = this.vx - 3,
        x1 = this.vx + 3,
        share = (vt - S[4] / N) / (vt - this.Uw),
        m = x1 + (x0 - x1) * Math.max(-0.02, Math.min(1.02, share));
      pen.line([x0, y, 0], [x1, y, 0], LINE, 1, 2);
      for (const x of [x0, x1]) pen.line([x, y - 0.12, 0], [x, y + 0.12, 0], LINE, 1, 2);
      pen.arrow([m, y + 0.55, 0], [m, y + 0.06, 0], hex(C.hot), 1, 3, 13);
      pen.text('w0', 'like the wall', [x0, y, 0], share > 0.8 ? 'b' : 'dim', { dy: 15 });
      pen.text('w1', 'like a mirror', [x1, y, 0], share < 0.2 ? 'b' : 'dim', { dy: 15 });
      pen.text('wm', `<b>${Math.round(100 * Math.max(0, share))} %</b> of the way`, [m, y, 0], 'num', {
        dy: 33,
        align: share > 0.8 ? 'l' : share < 0.2 ? 'r' : 'c',
        dx: share > 0.8 ? -20 : share < 0.2 ? 20 : 0,
      });
    }
    if (has('shift')) {
      // mean motion along the wall of those that come and those that go
      const up = S[4] / N,
        dn = S[3] / N,
        w1 = hex(C.hot);
      pen.dash([this.vx + this.Uw * f, -0.4, 0], [this.vx + this.Uw * f, 3.0, 0], w1, 0.9, 1.6);
      pen.text('uwm', 'speed of the wall', [this.vx + this.Uw * f, 3.0, 0], 'warm', { align: 'l', dx: 6 });
      const X = this.vx - (this.look === 'both' ? 1.75 : 2.1);
      if (Math.abs(up) > 25) pen.arrow([this.vx, 1.2, 0], [this.vx + up * f, 1.2, 0], INK, 1, 4.5, 16);
      pen.text(
        'mu',
        Math.abs(up) > 25
          ? `<b>leaving:</b><br>${int(Math.abs(up))} m/s<br>to the ${up > 0 ? 'right' : 'left'}`
          : '<b>leaving:</b><br>no shift',
        [X, 2.2, 0],
        'num',
        { align: 'r' },
      );
      pen.text(
        'md',
        Math.abs(dn) > 25 ? `<b>arriving:</b><br>${int(dn)} m/s` : '<b>arriving:</b><br>no shift',
        [X, -1.9, 0],
        'num',
        { align: 'r' },
      );
    }
  }
  private ui(): void {
    const S = this.sum,
      N = S[0];
    if (!N) return;
    const m = this.gas.m,
      s = Math.sqrt((KB * this.Tw) / m),
      vm = Math.SQRT2 * s,
      Ew = (4 * KB * this.Tw) / m,
      pnw = Math.sqrt(Math.PI / 2) * s,
      R = this.R,
      out = (x: number) => (Math.abs(x) < 5e-4 ? '0.000' : x.toFixed(3)).replace('-', '−');
    const dE = S[5] / N - Ew,
      dt = S[3] / N - this.Uw,
      dn = S[1] / N - pnw;
    R.E.set(
      Math.abs(dE) > 0.03 * Ew ? out((S[5] - S[6]) / N / dE) : '–',
      Math.abs(dE) > 0.03 * Ew ? '' : 'the gas already has the energy of the wall',
    );
    R.t.set(
      Math.abs(dt) > 12 ? out((S[3] - S[4]) / N / dt) : '–',
      Math.abs(dt) > 12 ? '' : 'no tangential velocity relative to the wall',
    );
    R.n.set(
      Math.abs(dn) > 0.05 * pnw ? out((S[1] - S[2]) / N / dn) : '–',
      Math.abs(dn) > 0.05 * pnw ? '' : 'same normal momentum as the wall gives',
    );
    R.p.set(`${((100 * (S[1] + S[2])) / (2 * S[1])).toFixed(0)} %`);
    R.N.set(int(N));
    const nb = 48,
      vmax = Math.max(
        3.4 * s + Math.abs(this.Uw),
        this.src === 'beam' ? this.V * 1.15 : 3.4 * Math.sqrt((KB * this.Tg) / m),
      ),
      hist = (o: number, lo: number, hi: number) => {
        const y = new Float64Array(nb),
          d = (hi - lo) / nb;
        for (let i = 0; i < this.n; i++) {
          const b = Math.floor((this.ev[6 * i + o] - lo) / d);
          if (b >= 0 && b < nb) y[b]++;
        }
        return { x: Float64Array.from(y, (_, i) => lo + (i + 0.5) * d), y: y.map((q) => (1000 * q) / this.n / d) };
      };
    const T = hist(4, -vmax, vmax),
      Q = hist(3, 0, vmax),
      a = (this.th * Math.PI) / 180,
      vt = this.V * Math.sin(a),
      vn = this.V * Math.cos(a),
      X = Float64Array.from({ length: 141 }, (_, i) => -vmax + (i * 2 * vmax) / 140),
      Y = Float64Array.from({ length: 141 }, (_, i) => (i * vmax) / 140);
    const dif = (v: number) => (1000 * Math.exp(-((v - this.Uw) ** 2) / (vm * vm))) / (Math.sqrt(Math.PI) * vm),
      difn = (v: number) => ((1000 * 2 * v) / (vm * vm)) * Math.exp((-v * v) / (vm * vm));
    let ft: ((v: number) => number) | null = null,
      fn: ((v: number) => number) | null = null;
    const g = Math.sqrt((2 * KB * this.Tg) / m),
      gasT = (v: number) => (1000 * Math.exp((-v * v) / (g * g))) / (Math.sqrt(Math.PI) * g),
      gasN = (v: number) => ((1000 * 2 * v) / (g * g)) * Math.exp((-v * v) / (g * g)),
      k = this.kind;
    if (k === 'diffuse') {
      ft = dif;
      fn = difn;
    } else if (k === 'maxwell') {
      ft = (v) => this.al * dif(v) + (this.src === 'gas' ? (1 - this.al) * gasT(v) : 0);
      fn = (v) => this.al * difn(v) + (this.src === 'gas' ? (1 - this.al) * gasN(v) : 0);
    } else if (k === 'specular' && this.src === 'gas') {
      ft = gasT;
      fn = gasN;
    } else if (k === 'cll' && this.src === 'beam') {
      ft = (v) => (1000 / vm) * cllTangentPdf((vt - this.Uw) / vm, (v - this.Uw) / vm, this.st);
      fn = (v) => (1000 / vm) * cllNormalPdf(vn / vm, v / vm, this.an);
    }
    const mk = (
      H: { x: Float64Array; y: Float64Array },
      f: ((v: number) => number) | null,
      G: Float64Array,
    ): Series[] => [
      {
        id: 'h',
        name: 'Reflected molecules',
        mark: 'bars',
        color: 'rgba(238,244,250,.6)',
        x: H.x,
        y: H.y,
        source: 'live sampling',
      },
      ...(f
        ? [
            {
              id: 'f',
              name: 'Density of the model',
              mark: 'line' as const,
              color: C.boltz,
              x: G,
              y: G.map(f),
              source: 'analytical',
            },
          ]
        : []),
    ];
    const beam = this.src === 'beam';
    this.pt.set(mk(T, ft, X), beam ? [{ axis: 'x', at: vt, label: 'arriving' }] : []);
    this.pn.set(mk(Q, fn, Y), beam ? [{ axis: 'x', at: vn, label: 'arriving' }] : []);
    const aStats = this.departure;
    this.plotted = aStats.count;
    const x = Float64Array.from(aStats.bins, (_, i) => -90 + ((i + 0.5) * 180) / aStats.bins.length);
    if (aStats.count) {
      const S2: Series[] = [
        {
          id: 'h',
          name: 'Reflected molecules',
          mark: 'bars',
          color: 'rgba(238,244,250,.6)',
          x,
          y: aStats.density(),
          source: 'live sampling',
        },
      ];
      if (k === 'diffuse' && !this.Uw)
        S2.push({
          id: 'c',
          name: 'Cosine law',
          mark: 'line',
          color: C.boltz,
          x: Float64Array.from({ length: 61 }, (_, i) => -90 + i * 3),
          y: Float64Array.from({ length: 61 }, (_, i) => Math.cos(((-90 + i * 3) * Math.PI) / 180) / 2),
          source: 'analytical',
        });
      this.pa.set(S2, beam ? [{ axis: 'x', at: this.th, label: 'mirror angle' }] : []);
    }
  }
  parameters() {
    return {
      gas: this.gas.name,
      model: this.kind,
      alpha: this.al,
      alpha_n: this.an,
      sigma_t: this.st,
      T_wall_K: this.Tw,
      U_wall_m_s: this.Uw,
      source: this.src,
      beam_speed_m_s: this.V,
      beam_angle_deg: this.th,
      T_gas_K: this.Tg,
    };
  }
}

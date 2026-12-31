/** Chapter 3. The Maxwell–Boltzmann distribution: molecules in space, sorted by speed, or placed by velocity. */
import type * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { Pen, INK } from '../app/pen';
import { GasBox } from '../app/gasbox';
import { SPEED, C } from '../engine/colors';
import {
  choice,
  colorbar,
  group,
  only,
  readout,
  select,
  slider,
  toggle,
  buttons,
  button,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { fmt, int } from '../ui/dom';
import { KB, ATM } from '../physics/constants';
import { GASES, dHS, cMostProbable, cMean, cRms, type Gas } from '../physics/gases';
import { speedPdf } from '../physics/maxwell';
import { IsotropicBoltzmann } from '../physics/isotropic';
import { SHARED } from '../engine/cloud';

type Start = 'maxwell' | 'mono' | 'two' | 'beams';
type Arr = 'space' | 'hist' | 'velocity';
const NB = 44;

/** Chapter 3: the speed distribution, made of the molecules themselves. */
export class MaxwellChapter extends Chapter {
  readonly id = 'maxwell-boltzmann';
  readonly title = 'The Maxwell–Boltzmann distribution';
  readonly short = 'Speeds';
  readonly blurb =
    'Every molecule has its own speed. Collisions reshuffle them all the time, and yet the overall distribution settles into one law.';
  readonly story = { 1: '', 2: '', 3: '' };
  /** room that the arrangement needs: a turned cube, a histogram, or a round cloud with axes */
  frame3 = { w: 16.4, h: 15.6, dist: 19 };
  topics: Topic[] = [
    {
      id: 'sort',
      name: 'By speed',
      title: 'How fast are they?',
      steps: [
        {
          title: 'Every molecule has its own speed',
          say: 'A small box of nitrogen at room temperature. The colour tells how fast each molecule flies: [[#45bfe6|slow]], [[#f4f1e8|average]] or [[#ffb23e|fast]]. Hardly two of them have the same speed, and every collision changes it.',
          do: () => this.ask('space', 'maxwell', 60),
        },
        {
          title: 'Let them line up',
          say: 'The molecules leave the box and line up by speed, the slowest on the left, the fastest on the right. The scale below gives the speed. A high stack means that many molecules have this speed. Nothing is drawn here but the molecules themselves. Their stack is the **speed distribution**.',
          more: 'The width of a column is a range of speeds, $\\Delta c$. Its height is the number of molecules in this range.',
          do: () => this.ask('hist', 'maxwell', 60),
        },
        {
          title: 'Maxwell’s law',
          say: 'The [[#e2941c|amber]] curve is the law that Maxwell found in 1860. The stack follows it. Very few molecules are nearly at rest, few are very fast, most are in between. In every collision two molecules change to other columns, and yet the shape stays. The order is not in the single molecule but in their large number.',
          more: '$$F(c)=4\\pi c^2\\left(\\frac{m}{2\\pi kT}\\right)^{3/2}e^{-mc^2/2kT}$$ is the fraction of molecules with speed near $c$, per unit of speed.',
          do: () => {
            this.ask('hist', 'maxwell', 60);
            this.mark = 'law';
          },
        },
        {
          title: 'Three speeds',
          say: 'The top of the hill is the **most probable** speed, 417 metres per second. The **mean** is higher, 471, because the hill has a long tail on the right. The third one, 511, belongs to the mean **energy**: fast molecules count more in it.',
          more: '$c_{mp}=\\sqrt{2kT/m}$, $\\bar c=\\sqrt{8kT/\\pi m}$ and $c_{rms}=\\sqrt{3kT/m}$. The last one gives the mean kinetic energy, $\\tfrac12mc_{rms}^2=\\tfrac32kT$.',
          do: () => {
            this.ask('hist', 'maxwell', 60);
            this.mark = 'three';
          },
        },
      ],
    },
    {
      id: 'heat',
      name: 'Temperature, mass',
      title: 'What makes them faster?',
      steps: [
        {
          title: 'Heat the gas',
          say: 'The gas is now heated and cooled in turns. When it is hot, the hill is low and wide and reaches far to the right. When it is cold, the hill is high and narrow. **Temperature** is exactly this: the mean energy of the molecular motion. Move the slider yourself.',
          more: 'The mean kinetic energy is $\\tfrac32kT$. Four times the temperature means twice the speed.',
          deep: 'A change of temperature multiplies all velocities by the same factor. The gas is not heated through a wall here.',
          do: () => {
            this.ask('hist', 'maxwell', 60, 2.4);
            this.show = { kind: 'T', t: 2.4, k: 0 };
          },
        },
        {
          title: 'Light and heavy molecules',
          say: 'Now the temperature stays and the gas changes. At the same temperature the molecules of all gases have the same mean energy, so the heavy ones must be slower. Helium flies at 1250 metres per second, nitrogen at 470, xenon at 217.',
          more: 'From $\\tfrac12mc^2$ follows $c\\propto1/\\sqrt m$. This is why hydrogen and helium escape from the upper atmosphere of the Earth and nitrogen does not.',
          do: () => {
            this.ask('hist', 'maxwell', 60, 3.3);
            this.show = { kind: 'gas', t: 2.4, k: 0 };
          },
        },
      ],
    },
    {
      id: 'back',
      name: 'Equilibrium',
      title: 'Chance builds the law',
      steps: [
        {
          title: 'All with the same speed',
          say: 'Every molecule starts with exactly the same speed, so all of them stand in one column. Then they collide. After one collision each the order is gone. After four or five, Maxwell’s hill is back. Nobody has told the molecules to do this. Chance is enough.',
          more: 'The number of collisions per molecule is what counts, not the time. It is the same small number at every density.',
          deep: 'The [[#38a8d8|cyan]] curve is a deterministic solution of the Boltzmann equation for the same hard-sphere gas, solved while you watch. For an isotropic $f$, with $\\varepsilon=v^2/2$, the collision integral reduces to $$Q(\\varepsilon_1)=\\frac{8\\pi^2d^2}{v_1}\\iint\\min(v_1,v_2,v_3,v_4)\\,[f_3f_4-f_1f_2]\\,d\\varepsilon_3\\,d\\varepsilon_4$$ Molecular dynamics does not assume molecular chaos. That it follows this curve is a result. The tail fills last.',
          do: () => {
            this.ask('hist', 'mono', 40);
            this.loop = 7;
          },
        },
        {
          title: 'Half cold, half hot',
          say: 'Half of the molecules start slowly and half of them fast. After a few collisions per molecule there is only one hill, with a temperature in between. This is what happens when cold and hot gas are mixed.',
          do: () => {
            this.ask('hist', 'two', 40);
            this.loop = 7;
          },
        },
        {
          title: 'How far from equilibrium?',
          say: 'The lower plot shows a single number, Boltzmann’s **H**. It tells how far the gas is from Maxwell’s law. It falls quickly and then stays at its lowest value. It never climbs back, apart from small jumps by chance. The chapter on entropy asks why.',
          more: '$H=\\int f\\ln f\\,d\\mathbf v$. The Maxwellian has the smallest $H$ of all distributions with the same density, mean velocity and energy.',
          do: () => {
            this.ask('hist', 'mono', 40);
            this.loop = 7;
          },
        },
      ],
    },
    {
      id: 'velocity',
      name: 'Direction',
      title: 'A cloud of velocities',
      steps: [
        {
          title: 'Place them by velocity',
          say: 'Each molecule now stands where its **velocity** points to. On the right: it flies to the right. On top: it flies up. Far from the centre: it is fast. The box and the positions no longer matter. In equilibrium the cloud is round, because no direction is preferred.',
          more: 'This is velocity space, with the axes $v_x$, $v_y$, $v_z$. The density of points in it is the distribution function $f(\\mathbf v)$.',
          do: () => this.ask('velocity', 'maxwell', 60),
        },
        {
          title: 'Dense in the middle, and yet …',
          say: 'The cloud is densest at the centre, at speed zero. Why, then, is hardly any molecule at rest? Because there is so little room at the centre. The number of points with a given speed also depends on the size of the sphere on which they lie. On the [[#ffb23e|amber]] sphere the two effects balance: this is the most probable speed.',
          more: 'The sphere of radius $c$ has the surface $4\\pi c^2$, so the speed distribution is $F(c)=4\\pi c^2f(c)$.',
          do: () => this.ask('velocity', 'maxwell', 60),
        },
        {
          title: 'Two streams become one cloud',
          say: 'Half of the molecules fly to the right and half to the left: two separate clouds. Collisions throw molecules out of both. After a few collisions each, one round cloud is left. The chapter on the Boltzmann equation follows this step by step.',
          do: () => {
            this.ask('velocity', 'beams', 40);
            this.loop = 7;
          },
        },
      ],
    },
  ];
  /** what the scene points out: the amber law or the three speeds */
  private mark: '' | 'law' | 'three' = '';
  /** upper end of the speed axis in km/s while hills are compared, otherwise it follows the gas */
  private axis = 0;
  /** collisions per molecule after which a relaxation starts again */
  private loop = 0;
  /** changes temperature or gas by itself until the reader does it */
  private show: { kind: 'T' | 'gas'; t: number; k: number } | null = null;
  private pen!: Pen;
  /** seconds since the last start */
  private age = 0;
  private cS!: { el: HTMLElement; set: (v: string, silent?: boolean) => void };
  private ask(a: Arr, s: Start, rate: number, axis = 0): void {
    this.mark = '';
    this.loop = 0;
    this.show = null;
    this.axis = axis;
    this.playing = true;
    this.rate = rate;
    this.app.syncRate();
    if (this.g.id !== 'N2' || this.m !== 1 || this.T !== 293.15 || this.start !== s || s !== 'maxwell') {
      this.g = GASES.N2;
      this.m = 1;
      this.T = 293.15;
      this.cS?.set('N2', true);
      this.cM?.set(1, true);
      this.cT?.set(293.15, true);
      this.setStart(s);
    }
    this.setArr(a);
  }
  /** The next temperature or gas of a step that shows the difference by itself. */
  private demo(dt: number): void {
    const q = this.show;
    if (!q || (q.t -= dt) > 0) return;
    q.t = 3.6;
    q.k++;
    if (q.kind === 'T') {
      const T = [293.15, 900, 293.15, 140][q.k % 4],
        f = Math.sqrt(T / this.T);
      this.T = T;
      this.cT.set(T, true);
      this.scaleT(f);
    } else {
      this.g = GASES[['N2', 'He', 'N2', 'Xe'][q.k % 4]];
      this.cS.set(this.g.id, true);
      this.app.world.depart(1.2);
      this.reset();
    }
  }
  private gas!: GasBox;
  private g: Gas = GASES.N2;
  private T = 293.15;
  private p = ATM;
  private m = 1;
  private start: Start = 'maxwell';
  private arr: Arr = 'space';
  private rate = 60;
  private playing = true;
  private mag = 2.6;
  private w = 0;
  private pos!: Float32Array;
  private binOf!: Int16Array;
  private iso: IsotropicBoltzmann | null = null;
  private isoLag = 0;
  private tUI = 0;
  private R: Record<string, Readout> = {};
  private plot!: Plot;
  private pH!: Plot;
  private Hs: { t: number[]; h: number[]; b: number[] } = { t: [], h: [], b: [] };
  private col = { n: 6, dz: 0.2 };
  private cT!: Control;
  private cM!: Control;
  private cP!: Control;
  private arrC!: { set: (v: Arr, s?: boolean) => void };
  private stC!: { set: (v: Start, s?: boolean) => void };
  private avg = new Float64Array(NB);
  private avgN = 0;
  private smooth = false;
  private bar: HTMLElement | null = null;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      this.advance(2);
    },
    stepTitle: 'Advance 2 ps',
    rate: {
      min: 2,
      max: 400,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.gas ? `${fmt(this.gas.md.time, 3)} ps` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'Here is a small volume of nitrogen at room temperature. Slow molecules are blue, average ones white, fast ones amber.',
      do: () => this.app.openTopic('sort', 0),
    },
    {
      say: 'Let them sort themselves by speed. Each sphere is still one molecule. After a collision it moves to another column, and the shape stays.',
      do: () => this.app.openTopic('sort', 2),
    },
    {
      say: 'Now give every molecule exactly the same speed and let them collide. After about one collision each the order is gone. After four or five, Maxwell’s law has returned.',
      do: () => this.app.openTopic('back', 0),
    },
    {
      say: 'The same molecules placed by their velocity, not their position. In equilibrium they form a round cloud with no preferred direction, dense in the middle.',
      do: () => this.app.openTopic('velocity', 0),
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.min = 4;
    r.max = 45;
    this.pen = new Pen(this.app);
    this.w = this.arr === 'space' ? 0 : 1;
    this.build();
    const R = (this.R = {
      mp: readout('Most probable', 'm/s', { sym: 'c_{mp}' }),
      me: readout('Mean', 'm/s', { sym: '\\bar c' }),
      rm: readout('Root mean square', 'm/s', { sym: 'c_{rms}' }),
      ke: readout('Mean kinetic energy', '× 10⁻²¹ J', { sym: '\\tfrac32kT' }),
      nc: readout('Collisions per molecule'),
    });
    this.plot = new Plot({
      title: 'Speed distribution',
      x: { label: 'Speed (m/s)', min: 0 },
      y: { label: 'Probability per m/s', min: 0 },
      height: 188,
    });
    this.pH = new Plot({
      title: 'Boltzmann’s H on its way to equilibrium',
      x: { label: 'Collisions per molecule', min: 0 },
      y: { label: 'H per molecule, above its minimum' },
      height: 132,
    });
    this.plots.push(this.plot, this.pH);
    const arr = choice<Arr>({
      label: 'Arrange the molecules',
      options: [
        { id: 'space', label: 'In space' },
        { id: 'hist', label: 'By speed' },
        { id: 'velocity', label: 'By velocity' },
      ],
      value: this.arr,
      on: (v) => this.setArr(v),
    });
    this.arrC = arr;
    const st = select<Start>({
      label: 'Start from',
      options: [
        { id: 'maxwell', label: 'Equilibrium' },
        { id: 'mono', label: 'One speed for all' },
        { id: 'two', label: 'Half cold, half hot' },
        { id: 'beams', label: 'Two opposing streams' },
      ],
      value: this.start,
      on: (v) => this.setStart(v),
    });
    this.stC = st;
    this.cT = slider({
      label: 'Temperature',
      sym: 'T',
      min: 80,
      max: 1200,
      value: this.T,
      step: 1,
      format: (v) => `${int(v)} K (${int(v - 273.15)} °C)`,
      on: (v) => {
        const f = Math.sqrt(v / this.T);
        this.show = null;
        this.T = v;
        this.scaleT(f);
      },
    });
    this.cP = slider({
      label: 'Number density',
      sym: 'n',
      min: 0.1,
      max: 20,
      value: this.p / ATM,
      log: true,
      format: (v) => `${fmt((v * ATM) / (KB * 293.15), 2)} m⁻³`,
      live: false,
      on: (v) => {
        this.p = v * ATM;
        this.reset();
      },
      hint: 'Equal to the density of a gas at 20 °C and 0.1 to 20 atm.',
    });
    this.cM = slider({
      label: 'Molecular mass',
      sym: 'm',
      min: 0.2,
      max: 6,
      value: 1,
      log: true,
      format: (v) => `${fmt(this.g.m * v * 6.02214076e26, 3)} u${Math.abs(v - 1) < 0.01 ? '' : ' (imagined)'}`,
      live: false,
      on: (v) => {
        this.m = Math.abs(v - 1) < 0.03 ? 1 : v;
        this.reset();
      },
    });
    this.cS = select({
      label: 'Gas',
      options: ['H2', 'He', 'Ne', 'N2', 'O2', 'Ar', 'CO2', 'Kr', 'Xe'].map((q) => ({
        id: q,
        label: `${GASES[q].name} (${GASES[q].formula})`,
      })),
      value: this.g.id,
      on: (v) => {
        this.show = null;
        this.g = GASES[v];
        this.m = 1;
        this.cM.set(1, true);
        this.reset();
      },
    });
    panel.append(
      only('heat', group(null, this.cT.el, this.cS.el, this.cM.el)),
      group(
        null,
        this.plot.el,
        toggle({
          label: 'Average the histogram over time',
          value: false,
          on: (v) => {
            this.smooth = v;
            this.avg.fill(0);
            this.avgN = 0;
          },
        }).el,
      ),
      only('back', group(null, R.nc.el, this.pH.el, this.cP.el)),
      only('sort heat velocity', group('Characteristic speeds', R.mp.el, R.me.el, R.rm.el, R.ke.el)),
      group(null, arr.el, st.el, buttons(button('Start again', () => this.reset(), 'main'))),
      (this.bar = group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean speed' },
            { p: 1, t: '2.4 × mean' },
          ],
          'Speed of the molecule',
        ),
      )),
    );
    SHARED.uFog0.value = 12;
    this.ui();
  }
  onLevel(): void {
    this.ui();
  }
  private gasEff(): Gas {
    return this.m === 1 ? this.g : { ...this.g, m: this.g.m * this.m, muRef: this.g.muRef * Math.sqrt(this.m) };
  } // the same diameter, another mass
  private build(): void {
    const N = Math.round(this.app.stage.quality.molecules * 0.8),
      g = this.gasEff(),
      kT = KB * this.T * 1e21,
      n = this.p / (KB * 293.15),
      st = this.start;
    this.gas = new GasBox({
      comps: [{ gas: g, x: 1 }],
      T: this.T,
      n,
      N,
      seed: 1 + Math.floor(Math.random() * 1e6),
      velocities: (md) => {
        const s = Math.sqrt(kT / md.m[0]),
          v = [0, 0, 0];
        for (let i = 0; i < N; i++) {
          if (st === 'mono') {
            md.rng.direction(v);
            const c = Math.sqrt(3) * s;
            md.vx[i] = c * v[0];
            md.vy[i] = c * v[1];
            md.vz[i] = c * v[2];
          } else {
            const q = st === 'two' ? (i % 2 ? Math.sqrt(1.8) : Math.sqrt(0.2)) * s : st === 'beams' ? 0.45 * s : s;
            md.vx[i] = q * md.rng.normal();
            md.vy[i] = q * md.rng.normal();
            md.vz[i] = q * md.rng.normal();
            if (st === 'beams') md.vx[i] += (i % 2 ? 1 : -1) * Math.sqrt(3 * (1 - 0.45 ** 2)) * s;
          }
        }
        md.removeDrift();
        md.rescaleTo(kT);
      },
    });
    this.pos = new Float32Array(N * 3);
    this.binOf = new Int16Array(N).fill(-1);
    this.Hs = { t: [], h: [], b: [] };
    this.age = 0;
    if (this.axis && this.show?.kind !== 'gas') this.gas.cbar[0] = cMean(this.gasEff().m, 293.15) * 1e-3;
    if (this.axis > 3) this.gas.cbar[0] = cMean(GASES.N2.m, 293.15) * 1e-3;
    this.avg.fill(0);
    this.avgN = 0;
    this.col.n = N > 5000 ? 9 : N > 2500 ? 7 : 5;
    this.layoutHist(true);
    // the deterministic Boltzmann solution for isotropic starts; units nm, ps, kT/m = s^2
    if (st === 'mono' || st === 'two') {
      const s2 = kT / (g.m * 1e27),
        iso = (this.iso = new IsotropicBoltzmann({ N: 72, eMax: 12 * s2, d: this.gas.d[0] })),
        nn = n * 1e-27;
      if (st === 'mono') iso.setMono(Math.sqrt(3 * s2), nn);
      else {
        const M = (v: number, q: number) => Math.exp((-v * v) / (2 * q)) / Math.pow(2 * Math.PI * q, 1.5);
        iso.setFrom((v) => nn * 0.5 * (M(v, 0.2 * s2) + M(v, 1.8 * s2)), nn, 1.5 * s2);
      }
    } else this.iso = null;
    this.badge = {
      kind: 'molecule',
      text: `**Each sphere is one molecule.** The ${g.name.toLowerCase()} molecules in this ${fmt(this.gas.L[0], 3)} nm box are drawn at ${this.mag} times their true size.`,
    };
    this.app.setBadge(this.badge);
  }
  reset(): void {
    this.build();
    this.ui();
  }
  private setStart(s: Start): void {
    this.start = s;
    this.stC?.set(s, true);
    this.reset();
  }
  private setArr(a: Arr): void {
    this.arr = a;
    this.arrC?.set(a, true);
    if (this.pos) this.layoutHist(this.w < 0.02);
    const f = this.app.stage.rig,
      dist = this.frame3.dist;
    [this.frame3.w, this.frame3.h] =
      a === 'space' ? [16.4, 15.6] : a === 'hist' ? [14.4, this.app.narrow ? 13 : 11.8] : [13.2, 12.6];
    this.app.layout();
    if (a === 'hist') f.flyTo({ target: [0, -0.2, 0], yaw: 0.1, pitch: 0.13, dist }, 1.4);
    else if (a === 'velocity') f.flyTo({ target: [0, 0, 0], yaw: 0.45, pitch: 0.28, dist }, 1.4);
    else f.flyTo({ target: [0, 0, 0], yaw: 0.5, pitch: 0.24, dist }, 1.4);
  }
  exit(): void {
    this.pen.clear();
  }
  /** Changing the temperature rescales every velocity: the gas is heated uniformly, not simulated through a wall. */
  private scaleT(f: number): void {
    const md = this.gas.md;
    md.sync();
    for (let i = 0; i < md.n; i++) {
      md.vx[i] *= f;
      md.vy[i] *= f;
      md.vz[i] *= f;
    }
    this.gas.T = this.T;
    // while temperatures are compared the colours keep their meaning
    this.gas.cbar[0] = cMean(this.gasEff().m, this.axis ? 293.15 : this.T) * 1e-3;
    md.start();
    if (this.iso) this.iso = null;
    this.avg.fill(0);
    this.avgN = 0;
    this.ui();
  }

  private vmax(): number {
    if (this.axis) return this.axis;
    return 3.1 * cMostProbable(this.gasEff().m, this.T) * 1e-3;
  }
  private hx(b: number): number {
    return -6.6 + (13.2 * (b + 0.5)) / NB;
  }
  private layoutHist(jump: boolean): void {
    const md = this.gas.md,
      N = md.n,
      P = this.pos,
      vm = this.vmax(),
      count = new Int32Array(NB);
    const r = this.unit();
    if (this.arr === 'hist')
      for (let i = 0; i < N; i++) {
        const b = Math.min(NB - 1, Math.floor((this.gas.speed(i) / vm) * NB)),
          q = count[b]++,
          z = q % this.col.n,
          y = Math.floor(q / this.col.n);
        const X = this.hx(b),
          Y = -4.4 + (y + 0.5) * r,
          Z = (z - (this.col.n - 1) / 2) * r;
        if (jump) {
          P[3 * i] = X;
          P[3 * i + 1] = Y;
          P[3 * i + 2] = Z;
        } else {
          P[3 * i] += (X - P[3 * i]) * this.k;
          P[3 * i + 1] += (Y - P[3 * i + 1]) * this.k;
          P[3 * i + 2] += (Z - P[3 * i + 2]) * this.k;
        }
      }
    else {
      const f = 5.2 / vm;
      for (let i = 0; i < N; i++) {
        const X = md.vx[i] * f,
          Y = md.vy[i] * f,
          Z = md.vz[i] * f;
        if (jump) {
          P[3 * i] = X;
          P[3 * i + 1] = Y;
          P[3 * i + 2] = Z;
        } else {
          P[3 * i] += (X - P[3 * i]) * this.k;
          P[3 * i + 1] += (Y - P[3 * i + 1]) * this.k;
          P[3 * i + 2] += (Z - P[3 * i + 2]) * this.k;
        }
      }
    }
  }
  private k = 0.15;
  /** edge of one molecule in the stacked histogram, chosen so that the peak column fills the view */
  private unit(): number {
    const N = this.gas.md.n,
      // the highest column that has to fit: the peak of the law, or that of the coldest or heaviest gas to compare
      c = this.axis ? (this.axis > 3 ? 0.193 : 0.288) : this.vmax() / 3.1,
      peak = ((N * 0.8302) / c) * (this.vmax() / NB);
    return Math.min(0.29, (8.6 * this.col.n) / Math.max(40, peak));
  }

  private advance(dt: number): void {
    this.gas.advance(dt);
    if (this.iso) {
      this.isoLag += dt;
      const lim = 0.035 / (this.gas.rate(0) || 1);
      let g = 0;
      while (this.isoLag > lim && g++ < 6) {
        this.iso.step(lim);
        this.isoLag -= lim;
      }
      if (this.isoLag > 12 * lim) this.isoLag = 12 * lim;
    }
  }
  frame(dt: number): void {
    if (this.playing && this.app.world.travelling === false) {
      this.age += dt;
      // a prepared start is shown for a moment before the collisions begin
      if (this.start === 'maxwell' || this.age > 1.3) this.advance(this.rate * dt);
      this.demo(dt);
      if (this.loop && (2 * this.gas.md.collisions) / this.gas.N > this.loop) this.reset();
    }
    const g = this.gas,
      w = this.app.world,
      N = g.N;
    this.w += ((this.arr === 'space' ? 0 : 1) - this.w) * (1 - Math.exp(-dt / 0.42));
    if (this.w < 0.002 && this.arr === 'space') this.w = 0;
    if (this.w > 0.998 && this.arr !== 'space') this.w = 1;
    this.k = 1 - Math.exp(-dt / 0.16);
    g.write(w, 'speed', this.mag);
    this.pen.begin();
    if (this.w > 0) {
      if (this.arr !== 'space') this.layoutHist(false);
      const P = this.pos,
        q = this.w,
        r = this.arr === 'velocity' ? 0.06 : this.unit() * 0.5;
      for (let i = 0; i < N; i++) {
        const k = 4 * i;
        for (let j = 0; j < 3; j++) w.tp[k + j] += (P[3 * i + j] - w.tp[k + j]) * q;
        w.tp[k + 3] += (r - w.tp[k + 3]) * q;
      }
    }
    if (this.w < 1) this.gas.frameLines(w, 0.5 * (1 - this.w));
    if (this.w > 0.02 && this.arr === 'hist') this.histLines();
    if (this.w > 0.02 && this.arr === 'velocity') this.velLines();
    w.commit(dt, N);
    this.pen.end();
    this.tUI += dt;
    if (this.tUI > 0.1) {
      this.tUI = 0;
      this.ui();
    }
  }
  private histLines(): void {
    const pen = this.pen,
      a = this.w,
      vm = this.vmax(),
      g = this.gasEff(),
      s2 = (KB * this.T) / g.m,
      N = this.gas.N,
      r = this.unit(),
      z = (this.col.n * r) / 2 + 0.06,
      base = -4.42,
      Y = (pdf: number) => base + ((pdf * ((vm * 1000) / NB) * N) / this.col.n) * r,
      X = (c: number) => -6.6 + (13.2 * c) / vm,
      amb = [0.93, 0.62, 0.17],
      seen = a > 0.6;
    pen.arrow([-6.7, base, z], [6.95, base, z], INK, 0.75 * a, 1.5, 9, pen.lines);
    pen.arrow([-6.7, base, z], [-6.7, 3.9, z], INK, 0.75 * a, 1.5, 9, pen.lines);
    if (seen) {
      for (let v = 0; v <= vm * 1000 * 0.97; v += this.tick(vm * 1000)) {
        pen.line([X(v / 1000), base, z], [X(v / 1000), base - 0.14, z], INK, 0.7 * a, 1.2, pen.lines);
        pen.text(`t${v}`, int(v), [X(v / 1000), base, z], 'ax num', { dy: 15 });
      }
      pen.text('xl', '<b>speed in metres per second</b>', [0.2, base, z], '', { dy: 36 });
      pen.text('yl', this.app.narrow ? '<b>how many</b>' : '<b>how many molecules</b>', [-6.7, 3.9, z], '', {
        align: 'l',
        dx: 9,
      });
    }
    let p: [number, number, number] | null = null;
    for (let i = 0; i <= 90; i++) {
      const c = (vm * i) / 90,
        q: [number, number, number] = [X(c), Y(speedPdf(c * 1000, s2)), z];
      if (p) pen.line(p, q, amb, a, 3, pen.lines);
      p = q;
    }
    if (this.iso && this.app.level.value === 3) {
      p = null;
      const nn = this.iso.density();
      for (let i = 0; i < this.iso.N; i++) {
        const c = this.iso.v[i];
        if (c > vm) break;
        const q: [number, number, number] = [X(c), Math.min(6.5, Y(this.iso.speedPdf(i, nn) / 1000)), z + 0.03];
        if (p) pen.line(p, q, [0.27, 0.75, 0.9], a, 2.4, pen.lines);
        p = q;
      }
    }
    if (!seen) return;
    if (this.mark === 'law') {
      const c = 1.62 * cMostProbable(g.m, this.T) * 1e-3,
        q: [number, number, number] = [X(c), Y(speedPdf(c * 1000, s2)), z];
      pen.line([q[0] + 0.1, q[1] + 0.1, z], [q[0] + 1.0, q[1] + 1.1, z], INK, 0.8, 1.2);
      pen.text('law', 'Maxwell’s law', [q[0] + 1.05, q[1] + 1.2, z], 'warm b', { align: 'l' });
      if (!this.app.narrow) pen.text('few1', 'few are slow', [X(0.03), base + 1.2, z], 'dim', { align: 'l', dx: 8 });
      pen.text('few2', 'few are very fast', [X(vm * 0.98), base + 1.2, z], 'dim', { align: 'r' });
    }
    if (this.mark === 'three') {
      const T: [string, number][] = [
        ['most probable', cMostProbable(g.m, this.T)],
        ['mean', cMean(g.m, this.T)],
        ['mean energy', cRms(g.m, this.T)],
      ];
      T.forEach(([name, c], i) => {
        const x = X(c / 1000),
          y = Y(speedPdf(cMostProbable(g.m, this.T), s2)) + 2.0 - 0.62 * i;
        pen.line([x, base, z + 0.02], [x, y, z + 0.02], INK, 0.95, 1.8);
        pen.text(`c${i}`, `${name}: ${int(c)}`, [x, y, z], 'num', { align: 'l', dx: 7 });
      });
    }
    if (this.axis)
      pen.text(
        'what',
        this.axis > 3 ? `${this.g.name}, ${int(cMean(g.m, this.T))} m/s on average` : `${int(this.T)} K`,
        this.app.narrow
          ? [6.6, 3, z]
          : [X(Math.min(vm * 0.62, 1.5 * cMostProbable(g.m, this.T) * 1e-3 + 0.2)), 2.7, z],
        'big',
        { align: this.app.narrow ? 'r' : 'l' },
      );
    if (this.loop)
      pen.text(
        'nc',
        `${((2 * this.gas.md.collisions) / N).toFixed(1)} collisions per molecule`,
        [6.6, 3.9, z],
        'num b',
        { align: 'r' },
      );
  }
  private tick(v: number): number {
    const p = Math.pow(10, Math.floor(Math.log10(v / 4))),
      f = v / 4 / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : 5) * p;
  }
  private velLines(): void {
    const pen = this.pen,
      a = this.w,
      R = 5.4,
      f = 5.2 / this.vmax(),
      c = cMostProbable(this.gasEff().m, this.T) * 1e-3 * f;
    pen.arrow([-R, 0, 0], [R, 0, 0], INK, 0.7 * a, 1.5, 10, pen.lines);
    pen.arrow([0, -R, 0], [0, R, 0], INK, 0.7 * a, 1.5, 10, pen.lines);
    pen.arrow([0, 0, -R], [0, 0, R], INK, 0.7 * a, 1.5, 10, pen.lines);
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 64; i++) {
        const q = (s: number): [number, number, number] =>
          k === 0
            ? [c * Math.cos(s), c * Math.sin(s), 0]
            : k === 1
              ? [c * Math.cos(s), 0, c * Math.sin(s)]
              : [0, c * Math.cos(s), c * Math.sin(s)];
        pen.line(q((i / 64) * 6.2832), q(((i + 1) / 64) * 6.2832), [1, 0.7, 0.25], 0.85 * a, 1.8, pen.lines);
      }
    if (a < 0.6) return;
    pen.text('vx', 'flies right', [R, 0, 0], '', { dy: -13 });
    pen.text('vX', 'flies left', [-R, 0, 0], '', { dy: -13 });
    pen.text('vy', 'flies up', [0, R, 0], '', { dy: -13 });
    pen.text('vz', 'flies towards you', [0, 0, R], '', { dy: 15 });
    if (this.app.topic === 3 && this.app.step === 1) {
      pen.line([c * 0.74, c * 0.74, 0], [2.7, 3.6, 0], INK, 0.8, 1.2);
      pen.text('mp', 'most probable<br>speed', [2.7, 3.7, 0], 'warm b', { align: 'l', dx: 4 });
    }
    if (this.loop)
      pen.text(
        'nc',
        `${((2 * this.gas.md.collisions) / this.gas.N).toFixed(1)} collisions per molecule`,
        [0, -R, 0],
        'num b',
        {
          dy: 16,
        },
      );
  }
  private ui(): void {
    const g = this.gas,
      md = g.md,
      N = g.N,
      ge = this.gasEff(),
      vm = this.vmax() * 1000,
      dv = vm / NB,
      bins = new Float64Array(NB);
    let s1 = 0,
      s2 = 0;
    const cs: number[] = new Array(N);
    for (let i = 0; i < N; i++) {
      const c = g.speed(i) * 1000;
      cs[i] = c;
      s1 += c;
      s2 += c * c;
      const b = Math.floor(c / dv);
      if (b < NB) bins[b]++;
    }
    let pdf = bins.map((q) => q / N / dv);
    if (this.smooth) {
      this.avgN++;
      for (let i = 0; i < NB; i++) this.avg[i] += pdf[i];
      pdf = this.avg.map((q) => q / this.avgN);
    }
    const x = Float64Array.from({ length: NB }, (_, i) => (i + 0.5) * dv),
      kt = (KB * this.T) / ge.m,
      a = Float64Array.from({ length: 121 }, (_, i) => (vm * i) / 120),
      mp = cMostProbable(ge.m, this.T),
      me = cMean(ge.m, this.T),
      rm = cRms(ge.m, this.T);
    const S: Series[] = [
      {
        id: 'h',
        name: `${int(N)} molecules`,
        mark: 'bars',
        color: 'rgba(238,244,250,.7)',
        colors: Array.from(x, (q) => SPEED.css(q / me)),
        x,
        y: pdf,
        source: 'live molecular dynamics',
      },
      {
        id: 'm',
        name: 'Maxwell–Boltzmann',
        mark: 'line',
        color: C.boltz,
        x: a,
        y: a.map((q) => speedPdf(q, kt)),
        source: 'analytical',
      },
    ];
    if (this.iso && this.app.level.value === 3) {
      const nn = this.iso.density();
      S.push({
        id: 'b',
        name: 'Boltzmann equation',
        mark: 'line',
        color: C.dsmc,
        x: this.iso.v.map((q) => q * 1000),
        y: Float64Array.from({ length: this.iso.N }, (_, i) => this.iso!.speedPdf(i, nn) / 1000),
        source: 'live deterministic solver',
      });
    }
    this.plot.o.y.max = Math.max(1.25 * speedPdf(mp, kt), Math.min(3.2 * speedPdf(mp, kt), 1.06 * Math.max(...pdf)));
    this.plot.o.x.max = vm;
    this.plot.set(S, [
      { axis: 'x', at: mp, label: 'most probable' },
      { axis: 'x', at: me, label: 'mean' },
      { axis: 'x', at: rm, label: 'rms' },
    ]);
    const R = this.R,
      pk = bins.indexOf(Math.max(...bins));
    R.mp?.set(int(mp), `${int(x[pk])} m/s at the top of the histogram`);
    R.me.set(int(me), `${int(s1 / N)} m/s measured`);
    R.rm.set(int(rm), `${int(Math.sqrt(s2 / N))} m/s measured`);
    R.ke.set(
      fmt(1.5 * KB * this.T * 1e21),
      `${fmt(((0.5 * ge.m * s2) / N) * 1e21)} measured, the same for every gas at this temperature`,
    );
    const nc = (2 * md.collisions) / N;
    R.nc.set(fmt(nc, 3));
    // H from the speed histogram, isotropic f: H = sum p ln(p / shell volume), relative to the Maxwellian on the same bins
    if (this.start !== 'beams') {
      let H = 0,
        H0 = 0;
      for (let i = 0; i < NB; i++) {
        const v = 4 * Math.PI * x[i] * x[i] * dv,
          p = bins[i] / N,
          q = speedPdf(x[i], kt) * dv;
        if (p > 0) H += p * Math.log(p / v);
        if (q > 0) H0 += q * Math.log(q / v);
      }
      const h = this.Hs;
      if (!h.t.length || nc - h.t[h.t.length - 1] > 0.04) {
        h.t.push(nc);
        h.h.push(H - H0 - (NB / (2 * N)) * 0.8);
        h.b.push(NaN);
        if (h.t.length > 500) {
          h.t.splice(0, 100);
          h.h.splice(0, 100);
          h.b.splice(0, 100);
        }
      }
      this.pH.set(
        [{ id: 'H', name: 'H from the histogram', mark: 'line', color: C.md, x: h.t, y: h.h }],
        [{ axis: 'y', at: 0, label: 'equilibrium' }],
      );
    }
  }
  region(): Region | null {
    if (this.arr !== 'space') return null;
    const h = (this.gas.L[0] / 2) * this.gas.S;
    return { min: [-h, -h, -h], max: [h, h, h], n: [2, 2, 2], unit: { per: 1 / this.gas.S, name: 'nm' } };
  }
  parameters() {
    return {
      gas: this.g.name,
      mass_kg: this.gasEff().m,
      temperature_K: this.T,
      number_density_m3: this.gas.n,
      molecules: this.gas.N,
      start: this.start,
      diameter_m: dHS(this.gasEff(), this.T),
      time_ps: this.gas.md.time,
    };
  }
}
